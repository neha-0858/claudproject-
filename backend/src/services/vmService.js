import VirtualMachine from '../models/VirtualMachine.js';
import Tenant from '../models/Tenant.js';
import Host from '../models/Host.js';
import cloudConfig from '../config/cloudConfig.js';
import { generateVmId } from '../utils/ids.js';
import {
  getAllHosts,
  atomicReserveOnHost,
  atomicReleaseFromHost,
  reserveCapacityWithPolicy,
} from './hostService.js';
import { buildInsufficientCapacityReason } from './placementService.js';
import { getActivePlacementPolicy } from './settingsService.js';
import { recordEvent, actorFromUser } from './eventService.js';
import { closeBillingPeriodForVm } from './billingService.js';

const { RUNNING, STOPPED, TERMINATED } = cloudConfig.vmStates;

function generateSimulatedIp(hostId) {
  const hostNum = Number(String(hostId).replace(/[^0-9]/g, '')) || 1;
  const octet = Math.floor(Math.random() * 230) + 10;
  return `10.20.${hostNum}.${octet}`;
}

export function validateVmSpec({ name, osImage, vcpu, ramGb }) {
  const errors = [];
  const trimmedName = String(name || '').trim();
  if (!trimmedName) {
    errors.push('VM name is required.');
  } else if (trimmedName.length > cloudConfig.vmLimits.maxNameLength) {
    errors.push(`VM name must be ${cloudConfig.vmLimits.maxNameLength} characters or fewer.`);
  }

  const validOs = cloudConfig.osImages.map((img) => img.id);
  if (!validOs.includes(osImage)) {
    errors.push(`Invalid OS image "${osImage}". Allowed: ${validOs.join(', ')}.`);
  }

  const parsedVcpu = Number(vcpu);
  if (!Number.isInteger(parsedVcpu) || parsedVcpu < cloudConfig.vmLimits.minVcpu || parsedVcpu > cloudConfig.vmLimits.maxVcpu) {
    errors.push(
      `vCPU must be an integer between ${cloudConfig.vmLimits.minVcpu} and ${cloudConfig.vmLimits.maxVcpu}.`
    );
  }

  const parsedRam = Number(ramGb);
  if (!Number.isInteger(parsedRam) || parsedRam < cloudConfig.vmLimits.minRamGb || parsedRam > cloudConfig.vmLimits.maxRamGb) {
    errors.push(
      `RAM must be an integer between ${cloudConfig.vmLimits.minRamGb} GB and ${cloudConfig.vmLimits.maxRamGb} GB.`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    sanitized: {
      name: trimmedName,
      osImage,
      vcpu: parsedVcpu,
      ramGb: parsedRam,
    },
  };
}

/**
 * Provisions a new simulated VM using the active placement policy (Best-Fit / First-Fit).
 * Atomically reserves CPU and RAM on the chosen host before saving the VM document.
 */
export async function createVm({ name, tenantId, osImage, vcpu, ramGb, startImmediately = true, autoScalingGroupId = null }, user = null) {
  const { valid, errors, sanitized } = validateVmSpec({ name, osImage, vcpu, ramGb });
  if (!valid) {
    const err = new Error(errors.join(' '));
    err.statusCode = 400;
    err.details = errors;
    throw err;
  }

  const tenant = await Tenant.findOne({ tenantId });
  if (!tenant) {
    const err = new Error(`Tenant "${tenantId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const policy = await getActivePlacementPolicy();
  const actor = actorFromUser(user);

  const allocation = await reserveCapacityWithPolicy(sanitized.vcpu, sanitized.ramGb, policy, { user });

  if (!allocation.host) {
    await recordEvent({
      ...actor,
      tenantId,
      eventType: 'VM_REQUEST_REJECTED',
      severity: 'error',
      description: `Rejected VM "${sanitized.name}" (${sanitized.vcpu} vCPU, ${sanitized.ramGb} GB RAM, ${sanitized.osImage}): ${allocation.reason}`,
      metadata: {
        name: sanitized.name,
        vcpu: sanitized.vcpu,
        ramGb: sanitized.ramGb,
        osImage: sanitized.osImage,
        policy,
        reason: allocation.reason,
      },
    });
    const err = new Error(allocation.reason);
    err.statusCode = 409;
    err.code = 'INSUFFICIENT_CAPACITY';
    throw err;
  }

  const chosenHost = allocation.host;
  const now = new Date();
  let vm;

  try {
    vm = await VirtualMachine.create({
      vmId: generateVmId(),
      name: sanitized.name,
      tenantId,
      ownerUserId: user?.id || user?._id || null,
      osImage: sanitized.osImage,
      vcpu: sanitized.vcpu,
      ramGb: sanitized.ramGb,
      hostId: chosenHost.hostId,
      status: startImmediately ? RUNNING : STOPPED,
      placementPolicyUsed: policy,
      privateIp: generateSimulatedIp(chosenHost.hostId),
      lastStartedAt: startImmediately ? now : null,
      lastStoppedAt: startImmediately ? null : now,
      autoScalingGroupId,
    });

    // If requested to start as Stopped, immediately release reservation while keeping hostId
    if (!startImmediately) {
      await atomicReleaseFromHost(chosenHost.hostId, sanitized.vcpu, sanitized.ramGb);
    }
  } catch (createErr) {
    // Compensate atomic host reservation on persistence failure
    await atomicReleaseFromHost(chosenHost.hostId, sanitized.vcpu, sanitized.ramGb);
    throw createErr;
  }

  await recordEvent({
    ...actor,
    tenantId,
    vmId: vm.vmId,
    hostId: chosenHost.hostId,
    eventType: 'VM_CREATED',
    severity: 'success',
    description: `Created VM "${vm.name}" (${vm.vmId}) with ${vm.vcpu} vCPU, ${vm.ramGb} GB RAM (${vm.osImage}) on ${chosenHost.hostId} using ${policy}.`,
    metadata: { vcpu: vm.vcpu, ramGb: vm.ramGb, osImage: vm.osImage, policy, hostId: chosenHost.hostId },
    timestamp: now,
  });

  await recordEvent({
    ...actor,
    tenantId,
    vmId: vm.vmId,
    hostId: chosenHost.hostId,
    eventType: 'HOST_ALLOCATED',
    severity: 'info',
    description: `Allocated host ${chosenHost.hostId} for VM ${vm.vmId} via ${policy} placement.`,
    metadata: { hostId: chosenHost.hostId, policy },
    timestamp: now,
  });

  if (startImmediately) {
    await recordEvent({
      ...actor,
      tenantId,
      vmId: vm.vmId,
      hostId: chosenHost.hostId,
      eventType: 'VM_STARTED',
      severity: 'success',
      description: `VM "${vm.name}" (${vm.vmId}) started on ${chosenHost.hostId}. Billing metering active.`,
      metadata: { vcpu: vm.vcpu, ramGb: vm.ramGb, hostId: chosenHost.hostId },
      timestamp: now,
    });
  }

  return vm;
}

/**
 * Starts a Stopped VM.
 * 1. Tries its currently assigned host first.
 * 2. If assigned host lacks capacity, automatically tries another suitable host using active policy.
 * 3. Rejects if terminated or if no host has capacity.
 */
export async function startVm(vm, user = null) {
  const actor = actorFromUser(user);

  if (vm.status === TERMINATED) {
    const err = new Error(`VM ${vm.vmId} is Terminated and cannot be restarted.`);
    err.statusCode = 409;
    err.code = 'VM_TERMINATED';
    throw err;
  }

  if (vm.status === RUNNING) {
    const err = new Error(`VM ${vm.vmId} is already Running.`);
    err.statusCode = 409;
    err.code = 'ALREADY_RUNNING';
    throw err;
  }

  const previousHostId = vm.hostId;
  const previousHostDoc = await Host.findOne({ hostId: previousHostId });
  const wasStandby = previousHostDoc?.status === 'powered_off';

  let allocatedHost = await atomicReserveOnHost(previousHostId, vm.vcpu, vm.ramGb, {
    allowWakeStandby: true,
  });
  let reassigned = false;

  if (allocatedHost && wasStandby) {
    await recordEvent({
      ...actor,
      hostId: allocatedHost.hostId,
      eventType: 'HOST_POWER_ON',
      severity: 'info',
      description: `Standby host ${allocatedHost.hostId} powered on to restart VM ${vm.vmId}.`,
    });
  }

  if (!allocatedHost) {
    // Fallback: find another suitable host using the active placement policy
    const policy = await getActivePlacementPolicy();
    const fallback = await reserveCapacityWithPolicy(vm.vcpu, vm.ramGb, policy, {
      excludeHostIds: [previousHostId],
      user,
    });

    if (!fallback.host) {
      const allHosts = await getAllHosts();
      const reason = buildInsufficientCapacityReason(allHosts, vm.vcpu, vm.ramGb);
      await recordEvent({
        ...actor,
        tenantId: vm.tenantId,
        vmId: vm.vmId,
        hostId: previousHostId,
        eventType: 'VM_REQUEST_REJECTED',
        severity: 'error',
        description: `Failed to restart VM "${vm.name}" (${vm.vmId}): ${reason}`,
        metadata: { action: 'start', vcpu: vm.vcpu, ramGb: vm.ramGb, reason },
      });
      const err = new Error(reason);
      err.statusCode = 409;
      err.code = 'INSUFFICIENT_CAPACITY';
      throw err;
    }

    allocatedHost = fallback.host;
    reassigned = true;
    vm.placementPolicyUsed = policy;
  }

  const now = new Date();
  vm.hostId = allocatedHost.hostId;
  vm.status = RUNNING;
  vm.lastStartedAt = now;
  await vm.save();

  if (reassigned) {
    await recordEvent({
      ...actor,
      tenantId: vm.tenantId,
      vmId: vm.vmId,
      hostId: allocatedHost.hostId,
      eventType: 'HOST_REASSIGNED',
      severity: 'warning',
      description: `Assigned host ${previousHostId} lacked capacity; VM "${vm.name}" (${vm.vmId}) reassigned to ${allocatedHost.hostId} on restart.`,
      metadata: { fromHostId: previousHostId, toHostId: allocatedHost.hostId },
      timestamp: now,
    });
  }

  await recordEvent({
    ...actor,
    tenantId: vm.tenantId,
    vmId: vm.vmId,
    hostId: allocatedHost.hostId,
    eventType: 'VM_STARTED',
    severity: 'success',
    description: `VM "${vm.name}" (${vm.vmId}) started on ${allocatedHost.hostId}.`,
    metadata: { vcpu: vm.vcpu, ramGb: vm.ramGb, hostId: allocatedHost.hostId, reassigned },
    timestamp: now,
  });

  return { vm, reassigned, previousHostId, hostId: allocatedHost.hostId };
}

/**
 * Stops a Running VM: releases CPU & RAM on host, keeps hostId, closes billing interval.
 */
export async function stopVm(vm, user = null) {
  const actor = actorFromUser(user);

  if (vm.status === TERMINATED) {
    const err = new Error(`VM ${vm.vmId} is Terminated and cannot be stopped.`);
    err.statusCode = 409;
    throw err;
  }

  if (vm.status === STOPPED) {
    const err = new Error(`VM ${vm.vmId} is already Stopped.`);
    err.statusCode = 409;
    throw err;
  }

  const now = new Date();
  await atomicReleaseFromHost(vm.hostId, vm.vcpu, vm.ramGb);

  vm.status = STOPPED;
  vm.lastStoppedAt = now;
  await vm.save();

  await closeBillingPeriodForVm(vm, now, 'VM_STOPPED');

  await recordEvent({
    ...actor,
    tenantId: vm.tenantId,
    vmId: vm.vmId,
    hostId: vm.hostId,
    eventType: 'VM_STOPPED',
    severity: 'warning',
    description: `VM "${vm.name}" (${vm.vmId}) stopped. Released ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM on ${vm.hostId} (host assignment retained).`,
    metadata: { vcpu: vm.vcpu, ramGb: vm.ramGb, hostId: vm.hostId },
    timestamp: now,
  });

  return vm;
}

/**
 * Terminates a VM permanently. Releases resources if Running and closes billing period.
 */
export async function terminateVm(vm, user = null) {
  const actor = actorFromUser(user);

  if (vm.status === TERMINATED) {
    const err = new Error(`VM ${vm.vmId} is already Terminated.`);
    err.statusCode = 409;
    throw err;
  }

  const wasRunning = vm.status === RUNNING;
  const now = new Date();

  if (wasRunning) {
    await atomicReleaseFromHost(vm.hostId, vm.vcpu, vm.ramGb);
    await closeBillingPeriodForVm(vm, now, 'VM_TERMINATED');
  }

  vm.status = TERMINATED;
  vm.terminatedAt = now;
  vm.lastStoppedAt = wasRunning ? now : vm.lastStoppedAt;
  await vm.save();

  await recordEvent({
    ...actor,
    tenantId: vm.tenantId,
    vmId: vm.vmId,
    hostId: vm.hostId,
    eventType: 'VM_TERMINATED',
    severity: 'error',
    description: `VM "${vm.name}" (${vm.vmId}) permanently terminated.${wasRunning ? ` Released ${vm.vcpu} vCPU and ${vm.ramGb} GB RAM from ${vm.hostId}.` : ''}`,
    metadata: { wasRunning, vcpu: vm.vcpu, ramGb: vm.ramGb, hostId: vm.hostId },
    timestamp: now,
  });

  return vm;
}

/**
 * Performs live migration of a Running VM to a specified target host.
 * Atomically reserves target FIRST, then updates VM hostId, then releases source host.
 * Preserves VM Running state and does not interrupt billing.
 */
export async function migrateVm(vm, targetHostId, user = null, { reason = 'Manual admin live migration' } = {}) {
  const actor = actorFromUser(user);

  if (vm.status !== RUNNING) {
    const err = new Error(`Only Running VMs can be live migrated. VM ${vm.vmId} is currently ${vm.status}.`);
    err.statusCode = 409;
    throw err;
  }

  if (!targetHostId) {
    const err = new Error('Target host ID is required for migration.');
    err.statusCode = 400;
    throw err;
  }

  const sourceHostId = vm.hostId;
  if (sourceHostId === targetHostId) {
    const err = new Error(`VM ${vm.vmId} is already running on ${targetHostId}.`);
    err.statusCode = 400;
    throw err;
  }

  const targetHostDoc = await Host.findOne({ hostId: targetHostId });
  if (!targetHostDoc) {
    const err = new Error(`Target host "${targetHostId}" does not exist.`);
    err.statusCode = 404;
    throw err;
  }

  if (targetHostDoc.status === 'maintenance') {
    const err = new Error(`Target host ${targetHostId} is in maintenance mode.`);
    err.statusCode = 409;
    throw err;
  }

  const wasStandby = targetHostDoc.status === 'powered_off';

  // Step 1: Atomically reserve capacity on target host BEFORE touching source host
  const reservedTarget = await atomicReserveOnHost(targetHostId, vm.vcpu, vm.ramGb, {
    allowWakeStandby: true,
  });

  if (!reservedTarget) {
    const allHosts = await getAllHosts();
    const rejectMsg = buildInsufficientCapacityReason(allHosts, vm.vcpu, vm.ramGb, targetHostId);
    await recordEvent({
      ...actor,
      tenantId: vm.tenantId,
      vmId: vm.vmId,
      hostId: targetHostId,
      eventType: 'VM_REQUEST_REJECTED',
      severity: 'error',
      description: `Live migration of VM "${vm.name}" (${vm.vmId}) from ${sourceHostId} to ${targetHostId} rejected: ${rejectMsg}`,
      metadata: { action: 'migrate', sourceHostId, targetHostId, reason: rejectMsg },
    });
    const err = new Error(rejectMsg);
    err.statusCode = 409;
    err.code = 'INSUFFICIENT_CAPACITY';
    throw err;
  }

  if (wasStandby) {
    await recordEvent({
      ...actor,
      hostId: targetHostId,
      eventType: 'HOST_POWER_ON',
      severity: 'info',
      description: `Standby host ${targetHostId} powered on as migration target for VM ${vm.vmId}.`,
    });
  }

  // Step 2: Update VM record; compensate target reservation on failure
  try {
    vm.hostId = targetHostId;
    await vm.save();
  } catch (saveErr) {
    await atomicReleaseFromHost(targetHostId, vm.vcpu, vm.ramGb);
    throw saveErr;
  }

  // Step 3: Release resources on source host
  await atomicReleaseFromHost(sourceHostId, vm.vcpu, vm.ramGb);

  await recordEvent({
    ...actor,
    tenantId: vm.tenantId,
    vmId: vm.vmId,
    hostId: targetHostId,
    eventType: 'VM_MIGRATED',
    severity: 'info',
    description: `Live migrated VM "${vm.name}" (${vm.vmId}) from ${sourceHostId} to ${targetHostId} (${reason}). Running state preserved.`,
    metadata: { sourceHostId, targetHostId, vcpu: vm.vcpu, ramGb: vm.ramGb, reason },
  });

  return {
    vm,
    sourceHostId,
    targetHostId,
  };
}
