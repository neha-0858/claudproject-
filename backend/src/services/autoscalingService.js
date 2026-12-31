import AutoScalingGroup from '../models/AutoScalingGroup.js';
import VirtualMachine from '../models/VirtualMachine.js';
import cloudConfig from '../config/cloudConfig.js';
import { getClusterStats } from './hostService.js';
import { createVm } from './vmService.js';
import { recordEvent, actorFromUser } from './eventService.js';

/**
 * Evaluates an Auto Scaling Group against current cluster CPU utilization.
 * Guards against runaway VM creation using:
 *   1. enabled flag
 *   2. maxVms cap
 *   3. cooldownSeconds elapsed since lastScaleEventAt
 *   4. Real placement/capacity validation via vmService.createVm
 */
export async function evaluateAutoScalingGroup(asgId, user = null) {
  const group = await AutoScalingGroup.findOne({ asgId });
  if (!group) {
    const err = new Error(`Auto Scaling Group "${asgId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const now = new Date();
  const clusterStats = await getClusterStats();
  const currentAvgCpuPct = clusterStats.cpuUtilizationPct;

  const currentVms = await VirtualMachine.countDocuments({
    autoScalingGroupId: group.asgId,
    status: { $ne: cloudConfig.vmStates.TERMINATED },
  });

  group.lastEvaluatedAt = now;

  if (!group.enabled) {
    group.lastScaleReason = 'Group is disabled.';
    await group.save();
    return {
      scaled: false,
      group,
      currentAvgCpuPct,
      currentVms,
      reason: group.lastScaleReason,
    };
  }

  if (currentAvgCpuPct < group.cpuThresholdPct) {
    group.lastScaleReason = `Cluster CPU (${currentAvgCpuPct}%) is below threshold (${group.cpuThresholdPct}%).`;
    await group.save();
    return {
      scaled: false,
      group,
      currentAvgCpuPct,
      currentVms,
      reason: group.lastScaleReason,
    };
  }

  if (currentVms >= group.maxVms) {
    group.lastScaleReason = `Group already at max capacity (${currentVms}/${group.maxVms} VMs).`;
    await group.save();
    return {
      scaled: false,
      group,
      currentAvgCpuPct,
      currentVms,
      reason: group.lastScaleReason,
    };
  }

  if (group.lastScaleEventAt) {
    const elapsedSec = (now - new Date(group.lastScaleEventAt)) / 1000;
    if (elapsedSec < group.cooldownSeconds) {
      const remaining = Math.ceil(group.cooldownSeconds - elapsedSec);
      group.lastScaleReason = `Cooldown active (${remaining}s remaining) to prevent runaway scaling.`;
      await group.save();
      return {
        scaled: false,
        group,
        currentAvgCpuPct,
        currentVms,
        reason: group.lastScaleReason,
      };
    }
  }

  const vmName = `${group.template.namePrefix}-${currentVms + 1}-${Date.now().toString(36).slice(-3)}`;

  try {
    const newVm = await createVm(
      {
        name: vmName,
        tenantId: group.tenantId,
        osImage: group.template.osImage,
        vcpu: group.template.vcpu,
        ramGb: group.template.ramGb,
        startImmediately: true,
        autoScalingGroupId: group.asgId,
      },
      user
    );

    group.lastScaleEventAt = now;
    group.totalScaledOut += 1;
    group.lastScaleReason = `Scaled out: CPU ${currentAvgCpuPct}% >= ${group.cpuThresholdPct}%. Created VM ${newVm.vmId} on ${newVm.hostId}.`;
    await group.save();

    await recordEvent({
      ...actorFromUser(user),
      tenantId: group.tenantId,
      vmId: newVm.vmId,
      hostId: newVm.hostId,
      eventType: 'AUTOSCALE_TRIGGERED',
      severity: 'success',
      description: `ASG "${group.name}" scaled out due to ${currentAvgCpuPct}% CPU (threshold ${group.cpuThresholdPct}%). Provisioned ${newVm.vmId}.`,
      metadata: { asgId: group.asgId, currentAvgCpuPct, threshold: group.cpuThresholdPct },
    });

    return {
      scaled: true,
      group,
      vm: newVm,
      currentAvgCpuPct,
      currentVms: currentVms + 1,
      reason: group.lastScaleReason,
    };
  } catch (err) {
    group.lastScaleReason = `Scale-out blocked: ${err.message}`;
    await group.save();
    return {
      scaled: false,
      group,
      currentAvgCpuPct,
      currentVms,
      reason: group.lastScaleReason,
    };
  }
}

export async function evaluateAllAutoScalingGroups() {
  const groups = await AutoScalingGroup.find({ enabled: true });
  const results = [];
  for (const g of groups) {
    results.push(await evaluateAutoScalingGroup(g.asgId, null));
  }
  return results;
}
