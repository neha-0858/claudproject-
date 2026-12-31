import Host from '../models/Host.js';
import HostMetric from '../models/HostMetric.js';

/**
 * Records a point-in-time utilization snapshot for all physical hosts.
 */
export async function captureHostMetricsSnapshot(recordedAt = new Date()) {
  const hosts = await Host.find().sort({ hostId: 1 });
  const docs = hosts.map((h) => ({
    hostId: h.hostId,
    usedVcpu: h.usedVcpu,
    vcpuCapacity: h.vcpuCapacity,
    cpuUtilizationPct: h.vcpuCapacity > 0 ? Number(((h.usedVcpu / h.vcpuCapacity) * 100).toFixed(1)) : 0,
    usedRamGb: h.usedRamGb,
    totalRamGb: h.totalRamGb,
    ramUtilizationPct: h.totalRamGb > 0 ? Number(((h.usedRamGb / h.totalRamGb) * 100).toFixed(1)) : 0,
    runningVmCount: h.runningVmCount,
    status: h.status,
    recordedAt,
  }));

  if (docs.length > 0) {
    await HostMetric.insertMany(docs);
  }
  return docs;
}

/**
 * Returns grouped time-series heatmap snapshots per host.
 */
export async function getHostHeatmapData(limitSnapshotsPerHost = 12) {
  const hosts = await Host.find().sort({ hostId: 1 });
  const hostIds = hosts.map((h) => h.hostId);

  const raw = await HostMetric.find({ hostId: { $in: hostIds } })
    .sort({ recordedAt: -1 })
    .limit(hostIds.length * limitSnapshotsPerHost);

  // Group snapshots by rounded timestamp buckets so all hosts align in columns
  const bucketMap = new Map();
  for (const sample of raw) {
    const bucketKey = new Date(sample.recordedAt).toISOString().slice(0, 16); // YYYY-MM-DDTHH:MM
    if (!bucketMap.has(bucketKey)) {
      bucketMap.set(bucketKey, { timestamp: sample.recordedAt, key: bucketKey, values: {} });
    }
    bucketMap.get(bucketKey).values[sample.hostId] = {
      cpuPct: sample.cpuUtilizationPct,
      ramPct: sample.ramUtilizationPct,
      usedVcpu: sample.usedVcpu,
      usedRamGb: sample.usedRamGb,
      status: sample.status,
    };
  }

  const columns = Array.from(bucketMap.values())
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp))
    .slice(-limitSnapshotsPerHost);

  return {
    hosts: hostIds,
    columns,
    totalSamples: raw.length,
  };
}
