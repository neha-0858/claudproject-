import cloudConfig from '../config/cloudConfig.js';

/**
 * Checks whether a single physical host can accommodate (vcpu, ramGb)
 * without violating the CPU overcommit cap (1.5x -> 24 vCPU) or
 * the strict no-RAM-overcommit rule (32 GB physical RAM).
 */
export function hostCanFit(host, vcpu, ramGb) {
  const freeVcpu = host.vcpuCapacity - host.usedVcpu;
  const freeRamGb = host.totalRamGb - host.usedRamGb;
  return freeVcpu >= vcpu && freeRamGb >= ramGb;
}

/**
 * Orders candidate hosts according to the active placement algorithm.
 *
 * Best-Fit:
 *   Choose the host with the LEAST remaining suitable capacity after placing
 *   the VM, minimizing resource fragmentation across both RAM and vCPU.
 *   Score = 0.5 * (remainingRam / totalRam) + 0.5 * (remainingVcpu / vcpuCapacity)
 *   Tie-breakers: lower remainingRam, lower remainingVcpu, then hostId ascending.
 *
 * First-Fit:
 *   Order hosts deterministically by hostId ascending (host-1, host-2, ...).
 *   The first eligible host that fits is chosen.
 */
export function rankCandidateHosts(hosts, vcpu, ramGb, policy = cloudConfig.placement.defaultPolicy) {
  const eligible = hosts.filter(
    (h) => h.status !== 'maintenance' && hostCanFit(h, vcpu, ramGb)
  );

  // Prefer already active hosts before waking a powered_off host (saves power).
  const activeCandidates = eligible.filter((h) => h.status === 'active');
  const standbyCandidates = eligible.filter((h) => h.status === 'powered_off');

  const sortByPolicy = (list) => {
    const copy = [...list];
    if (policy === 'First-Fit') {
      return copy.sort((a, b) => a.hostId.localeCompare(b.hostId, undefined, { numeric: true }));
    }

    // Best-Fit (default)
    return copy.sort((a, b) => {
      const remRamA = a.totalRamGb - a.usedRamGb - ramGb;
      const remVcpuA = a.vcpuCapacity - a.usedVcpu - vcpu;
      const scoreA =
        0.5 * (remRamA / a.totalRamGb) + 0.5 * (remVcpuA / a.vcpuCapacity);

      const remRamB = b.totalRamGb - b.usedRamGb - ramGb;
      const remVcpuB = b.vcpuCapacity - b.usedVcpu - vcpu;
      const scoreB =
        0.5 * (remRamB / b.totalRamGb) + 0.5 * (remVcpuB / b.vcpuCapacity);

      if (Math.abs(scoreA - scoreB) > 1e-9) return scoreA - scoreB;
      if (remRamA !== remRamB) return remRamA - remRamB;
      if (remVcpuA !== remVcpuB) return remVcpuA - remVcpuB;
      return a.hostId.localeCompare(b.hostId, undefined, { numeric: true });
    });
  };

  return [...sortByPolicy(activeCandidates), ...sortByPolicy(standbyCandidates)];
}

export function selectHost(hosts, vcpu, ramGb, policy = cloudConfig.placement.defaultPolicy) {
  const ranked = rankCandidateHosts(hosts, vcpu, ramGb, policy);
  return ranked.length > 0 ? ranked[0] : null;
}

/**
 * Generates an exact, human-readable rejection reason matching the hackathon spec.
 * Example: "No host has 12 GB free RAM."
 */
export function buildInsufficientCapacityReason(hosts, vcpu, ramGb, targetHostId = null) {
  const scope = targetHostId
    ? hosts.filter((h) => h.hostId === targetHostId)
    : hosts.filter((h) => h.status !== 'maintenance');

  if (scope.length === 0) {
    return targetHostId
      ? `Target host ${targetHostId} is unavailable or in maintenance.`
      : 'No active or standby physical hosts are available in the cluster.';
  }

  const anyHasRam = scope.some((h) => h.totalRamGb - h.usedRamGb >= ramGb);
  const anyHasCpu = scope.some((h) => h.vcpuCapacity - h.usedVcpu >= vcpu);

  if (targetHostId) {
    const h = scope[0];
    const freeRam = Math.max(0, h.totalRamGb - h.usedRamGb);
    const freeVcpu = Math.max(0, h.vcpuCapacity - h.usedVcpu);
    if (!anyHasRam && !anyHasCpu) {
      return `Host ${targetHostId} has insufficient capacity (${freeVcpu} free vCPU, ${freeRam} GB free RAM; requested ${vcpu} vCPU, ${ramGb} GB RAM).`;
    }
    if (!anyHasRam) {
      return `Host ${targetHostId} does not have ${ramGb} GB free RAM (only ${freeRam} GB free).`;
    }
    return `Host ${targetHostId} does not have ${vcpu} free vCPU (only ${freeVcpu} free vCPU).`;
  }

  if (!anyHasRam && !anyHasCpu) {
    return `No host has ${vcpu} free vCPU and ${ramGb} GB free RAM.`;
  }
  if (!anyHasRam) {
    return `No host has ${ramGb} GB free RAM.`;
  }
  if (!anyHasCpu) {
    return `No host has ${vcpu} free vCPU.`;
  }
  return `No single host has both ${vcpu} free vCPU and ${ramGb} GB free RAM simultaneously.`;
}
