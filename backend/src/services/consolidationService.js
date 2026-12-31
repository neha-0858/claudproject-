import Host from '../models/Host.js';
import VirtualMachine from '../models/VirtualMachine.js';
import cloudConfig from '../config/cloudConfig.js';
import { migrateVm } from './vmService.js';
import { hostCanFit } from './placementService.js';
import { recordEvent, actorFromUser } from './eventService.js';

function estimateHostWatts(host) {
  if (host.status === 'powered_off') return 0;
  const cpuRatio = host.vcpuCapacity > 0 ? host.usedVcpu / host.vcpuCapacity : 0;
  const { idleWattsPerHost, maxWattsPerHost } = cloudConfig.simulatedEnergy;
  return idleWattsPerHost + cpuRatio * (maxWattsPerHost - idleWattsPerHost);
}

/**
 * Consolidates Running VMs onto fewer physical hosts while strictly obeying
 * CPU overcommit (1.5x) and RAM non-overcommit rules.
 * Empty active hosts are marked as powered_off, and simulated energy savings
 * are calculated using the central linear power model.
 */
export async function consolidateCluster(user = null) {
  const actor = actorFromUser(user);
  const beforeHosts = await Host.find().sort({ hostId: 1 });
  const beforeWatts = beforeHosts.reduce((sum, h) => sum + estimateHostWatts(h), 0);

  const migrations = [];
  const poweredOffHosts = [];

  // Process active hosts from least utilized to most utilized as potential drain sources
  const activeHosts = beforeHosts
    .filter((h) => h.status === 'active')
    .sort((a, b) => {
      if (a.usedRamGb !== b.usedRamGb) return a.usedRamGb - b.usedRamGb;
      if (a.usedVcpu !== b.usedVcpu) return a.usedVcpu - b.usedVcpu;
      return b.hostId.localeCompare(a.hostId, undefined, { numeric: true });
    });

  // Track which hosts we intend to keep as destination candidates
  const drainedHostIds = new Set();

  for (const sourceHost of activeHosts) {
    // Only try to drain hosts that still have VMs
    const sourceVms = await VirtualMachine.find({
      hostId: sourceHost.hostId,
      status: cloudConfig.vmStates.RUNNING,
    }).sort({ ramGb: -1, vcpu: -1 });

    if (sourceVms.length === 0) {
      drainedHostIds.add(sourceHost.hostId);
      continue;
    }

    // Snapshot candidate hosts to verify if ALL VMs on sourceHost can relocate cleanly
    const currentHosts = await Host.find({
      status: 'active',
      hostId: { $ne: sourceHost.hostId, $nin: Array.from(drainedHostIds) },
    }).sort({ usedRamGb: -1, usedVcpu: -1, hostId: 1 });

    if (currentHosts.length === 0) continue;

    // Simulate placement plan (First-Fit Decreasing onto busier hosts) before executing
    const simState = currentHosts.map((h) => ({
      hostId: h.hostId,
      vcpuCapacity: h.vcpuCapacity,
      totalRamGb: h.totalRamGb,
      usedVcpu: h.usedVcpu,
      usedRamGb: h.usedRamGb,
    }));

    const plannedMoves = [];
    let allFit = true;

    for (const vm of sourceVms) {
      // Pick destination host with least remaining RAM after fit (tight packing)
      const fitting = simState
        .filter((h) => hostCanFit(h, vm.vcpu, vm.ramGb))
        .sort((a, b) => {
          const remA = a.totalRamGb - a.usedRamGb - vm.ramGb;
          const remB = b.totalRamGb - b.usedRamGb - vm.ramGb;
          return remA - remB;
        });

      if (fitting.length === 0) {
        allFit = false;
        break;
      }

      const chosen = fitting[0];
      chosen.usedVcpu += vm.vcpu;
      chosen.usedRamGb += vm.ramGb;
      plannedMoves.push({ vm, targetHostId: chosen.hostId });
    }

    // Only drain the source host if EVERY running VM on it can be safely relocated
    if (allFit && plannedMoves.length > 0) {
      let hostFullyDrained = true;
      for (const move of plannedMoves) {
        try {
          const res = await migrateVm(move.vm, move.targetHostId, user, {
            reason: 'Workload consolidation',
          });
          migrations.push({
            vmId: res.vm.vmId,
            vmName: res.vm.name,
            fromHostId: res.sourceHostId,
            toHostId: res.targetHostId,
            vcpu: res.vm.vcpu,
            ramGb: res.vm.ramGb,
          });
        } catch {
          hostFullyDrained = false;
          break;
        }
      }

      if (hostFullyDrained) {
        drainedHostIds.add(sourceHost.hostId);
      }
    }
  }

  // Mark any active host with 0 running VMs as powered_off (keep at least 1 host active)
  const refreshedHosts = await Host.find().sort({ hostId: 1 });
  const activeCount = refreshedHosts.filter((h) => h.status === 'active').length;
  let keptActive = 0;

  for (const h of refreshedHosts) {
    if (h.status === 'active' && h.runningVmCount === 0 && h.usedVcpu === 0 && h.usedRamGb === 0) {
      if (activeCount - poweredOffHosts.length > 1 || keptActive > 0) {
        h.status = 'powered_off';
        h.lastPowerChangeAt = new Date();
        await h.save();
        poweredOffHosts.push(h.hostId);
        await recordEvent({
          ...actor,
          hostId: h.hostId,
          eventType: 'HOST_POWER_OFF',
          severity: 'info',
          description: `Empty host ${h.hostId} marked as powered off after consolidation.`,
        });
      } else {
        keptActive += 1;
      }
    } else if (h.status === 'active') {
      keptActive += 1;
    }
  }

  const afterHosts = await Host.find().sort({ hostId: 1 });
  const afterWatts = afterHosts.reduce((sum, h) => sum + estimateHostWatts(h), 0);
  const savedWatts = Math.max(0, Number((beforeWatts - afterWatts).toFixed(1)));
  const savedPct = beforeWatts > 0 ? Number(((savedWatts / beforeWatts) * 100).toFixed(1)) : 0;
  const savedKwhPerDay = Number(((savedWatts * 24) / 1000).toFixed(2));

  await recordEvent({
    ...actor,
    eventType: 'HOST_CONSOLIDATION',
    severity: 'success',
    description: `Cluster consolidation completed: moved ${migrations.length} VM(s), powered off ${poweredOffHosts.length} empty host(s), estimated savings ${savedWatts} W (${savedPct}%).`,
    metadata: {
      movedCount: migrations.length,
      poweredOffHosts,
      savedWatts,
      savedPct,
    },
  });

  return {
    migrations,
    poweredOffHosts,
    energyEstimate: {
      beforeWatts: Number(beforeWatts.toFixed(1)),
      afterWatts: Number(afterWatts.toFixed(1)),
      savedWatts,
      savedPct,
      estimatedDailyKwhSaved: savedKwhPerDay,
      disclaimer: cloudConfig.simulatedEnergy.disclaimer,
    },
    hosts: afterHosts,
  };
}
