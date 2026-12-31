import Host from '../models/Host.js';
import cloudConfig from '../config/cloudConfig.js';
import { rankCandidateHosts, buildInsufficientCapacityReason } from './placementService.js';
import { recordEvent, actorFromUser } from './eventService.js';

/**
 * Ensures the exact number of configured physical hosts exist in MongoDB.
 * Safe and idempotent across restarts and redeployments.
 */
export async function ensureHostsInitialized() {
  const { hostIds, cpuCoresPerHost, cpuOvercommitRatio, vcpuCapacityPerHost, ramGbPerHost, allowRamOvercommit } =
    cloudConfig.cluster;

  for (let i = 0; i < hostIds.length; i += 1) {
    const hostId = hostIds[i];
    await Host.findOneAndUpdate(
      { hostId },
      {
        $setOnInsert: {
          hostId,
          name: `Compute Node ${String(i + 1).padStart(2, '0')}`,
          rack: i < 2 ? 'Rack-A' : 'Rack-B',
          physicalCores: cpuCoresPerHost,
          cpuOvercommitRatio,
          vcpuCapacity: vcpuCapacityPerHost,
          totalRamGb: ramGbPerHost,
          allowRamOvercommit,
          usedVcpu: 0,
          usedRamGb: 0,
          runningVmCount: 0,
          status: 'active',
        },
      },
      { upsert: true, new: true }
    );
  }
}

export async function getAllHosts() {
  return Host.find().sort({ hostId: 1 });
}

/**
 * Atomically reserves vCPU and RAM on a specific host.
 *
 * Concurrency guarantee:
 *   Uses a single-document conditional findOneAndUpdate with $expr checks.
 *   MongoDB guarantees atomicity on single-document updates even on standalone
 *   deployments and Atlas M0 free tier, eliminating race conditions / double
 *   allocation during simultaneous VM creation requests.
 */
export async function atomicReserveOnHost(hostId, vcpu, ramGb, { allowWakeStandby = true } = {}) {
  const allowedStatuses = allowWakeStandby ? ['active', 'powered_off'] : ['active'];

  const updatedHost = await Host.findOneAndUpdate(
    {
      hostId,
      status: { $in: allowedStatuses },
      $expr: {
        $and: [
          { $gte: [{ $subtract: ['$vcpuCapacity', '$usedVcpu'] }, vcpu] },
          { $gte: [{ $subtract: ['$totalRamGb', '$usedRamGb'] }, ramGb] },
        ],
      },
    },
    {
      $inc: {
        usedVcpu: vcpu,
        usedRamGb: ramGb,
        runningVmCount: 1,
      },
      $set: {
        status: 'active',
        lastPowerChangeAt: new Date(),
      },
    },
    { new: true }
  );

  return updatedHost;
}

/**
 * Atomically selects and reserves capacity using the active placement policy.
 * Retries subsequent ranked hosts if another concurrent request won the race.
 */
export async function reserveCapacityWithPolicy(vcpu, ramGb, policy, { excludeHostIds = [], user = null } = {}) {
  const maxAttempts = 5;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const allHosts = await getAllHosts();
    const eligiblePool = allHosts.filter((h) => !excludeHostIds.includes(h.hostId));
    const ranked = rankCandidateHosts(eligiblePool, vcpu, ramGb, policy);

    if (ranked.length === 0) {
      return {
        host: null,
        reason: buildInsufficientCapacityReason(eligiblePool, vcpu, ramGb),
      };
    }

    for (const candidate of ranked) {
      const wasStandby = candidate.status === 'powered_off';
      const reserved = await atomicReserveOnHost(candidate.hostId, vcpu, ramGb, {
        allowWakeStandby: true,
      });

      if (reserved) {
        if (wasStandby) {
          await recordEvent({
            ...actorFromUser(user),
            hostId: reserved.hostId,
            eventType: 'HOST_POWER_ON',
            severity: 'info',
            description: `Standby host ${reserved.hostId} automatically powered on to satisfy workload demand.`,
          });
        }
        return { host: reserved, reason: null, wokeFromStandby: wasStandby };
      }
    }
  }

  const finalHosts = await getAllHosts();
  return {
    host: null,
    reason: buildInsufficientCapacityReason(
      finalHosts.filter((h) => !excludeHostIds.includes(h.hostId)),
      vcpu,
      ramGb
    ),
  };
}

/**
 * Atomically releases vCPU and RAM from a host, clamping counters safely at >= 0.
 */
export async function atomicReleaseFromHost(hostId, vcpu, ramGb) {
  const updated = await Host.findOneAndUpdate(
    { hostId },
    [
      {
        $set: {
          usedVcpu: { $max: [0, { $subtract: ['$usedVcpu', vcpu] }] },
          usedRamGb: { $max: [0, { $subtract: ['$usedRamGb', ramGb] }] },
          runningVmCount: { $max: [0, { $subtract: ['$runningVmCount', 1] }] },
        },
      },
    ],
    { new: true }
  );
  return updated;
}

/**
 * Computes cluster-wide CPU, RAM, and host status aggregates.
 */
export async function getClusterStats() {
  const hosts = await getAllHosts();

  const totalHosts = hosts.length;
  const activeHosts = hosts.filter((h) => h.status === 'active').length;
  const poweredOffHosts = hosts.filter((h) => h.status === 'powered_off').length;

  const totalPhysicalCores = hosts.reduce((sum, h) => sum + h.physicalCores, 0);
  const totalVcpuCapacity = hosts.reduce((sum, h) => sum + h.vcpuCapacity, 0);
  const usedVcpu = hosts.reduce((sum, h) => sum + h.usedVcpu, 0);
  const freeVcpu = Math.max(0, totalVcpuCapacity - usedVcpu);

  const totalRamGb = hosts.reduce((sum, h) => sum + h.totalRamGb, 0);
  const usedRamGb = hosts.reduce((sum, h) => sum + h.usedRamGb, 0);
  const freeRamGb = Math.max(0, totalRamGb - usedRamGb);

  const runningVmCount = hosts.reduce((sum, h) => sum + h.runningVmCount, 0);

  return {
    totalHosts,
    activeHosts,
    poweredOffHosts,
    totalPhysicalCores,
    cpuOvercommitRatio: cloudConfig.cluster.cpuOvercommitRatio,
    totalVcpuCapacity,
    usedVcpu,
    freeVcpu,
    cpuUtilizationPct:
      totalVcpuCapacity > 0 ? Number(((usedVcpu / totalVcpuCapacity) * 100).toFixed(1)) : 0,
    totalRamGb,
    usedRamGb,
    freeRamGb,
    ramUtilizationPct:
      totalRamGb > 0 ? Number(((usedRamGb / totalRamGb) * 100).toFixed(1)) : 0,
    runningVmCount,
    allowRamOvercommit: cloudConfig.cluster.allowRamOvercommit,
  };
}
