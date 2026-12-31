import React, { useEffect, useState, useCallback } from 'react';
import {
  Server,
  Cpu,
  HardDrive,
  RefreshCw,
  Zap,
  Power,
  Camera,
  Activity,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ProgressBar from '../components/ProgressBar';
import LoadingSpinner from '../components/LoadingSpinner';

function heatColor(pct, status) {
  if (status === 'powered_off') return 'bg-slate-800/60 text-slate-500 border-slate-700/50';
  if (pct >= 85) return 'bg-rose-500/75 text-white border-rose-400/50';
  if (pct >= 65) return 'bg-amber-500/65 text-slate-950 border-amber-400/50';
  if (pct >= 40) return 'bg-sky-500/60 text-white border-sky-400/50';
  if (pct > 0) return 'bg-cyan-700/55 text-cyan-100 border-cyan-500/40';
  return 'bg-[#0c1a30] text-slate-500 border-slate-800';
}

export default function HostsPage({ onNotify }) {
  const { isAdmin, refreshSettings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [hosts, setHosts] = useState([]);
  const [heatmap, setHeatmap] = useState({ hosts: [], columns: [] });
  const [heatmapMetric, setHeatmapMetric] = useState('cpuPct');
  const [consolidating, setConsolidating] = useState(false);
  const [consolidationResult, setConsolidationResult] = useState(null);
  const [snapshotting, setSnapshotting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [hRes, mRes] = await Promise.all([api.getHosts(), api.getHostMetrics(12)]);
      setHosts(hRes.hosts || []);
      setHeatmap(mRes || { hosts: [], columns: [] });
    } catch (err) {
      onNotify?.(err.message || 'Failed to load hosts.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleConsolidate = async () => {
    setConsolidating(true);
    try {
      const res = await api.consolidateHosts();
      setConsolidationResult(res);
      onNotify?.(
        `Consolidated ${res.migrations.length} VM(s), powered off ${res.poweredOffHosts.length} host(s).`,
        'success'
      );
      await loadData();
      await refreshSettings();
    } catch (err) {
      onNotify?.(err.message || 'Consolidation failed.', 'error');
    } finally {
      setConsolidating(false);
    }
  };

  const handleCaptureSnapshot = async () => {
    setSnapshotting(true);
    try {
      await api.captureSnapshot();
      onNotify?.('Captured live host utilization snapshot.', 'success');
      const mRes = await api.getHostMetrics(12);
      setHeatmap(mRes);
    } catch (err) {
      onNotify?.(err.message || 'Failed to capture snapshot.', 'error');
    } finally {
      setSnapshotting(false);
    }
  };

  const handlePowerToggle = async (host) => {
    const action = host.status === 'powered_off' ? 'on' : 'off';
    try {
      await api.setHostPower(host.hostId, action);
      onNotify?.(`Host ${host.hostId} powered ${action}.`, 'success');
      await loadData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to change host power state.', 'error');
    }
  };

  if (loading) return <LoadingSpinner label="Inspecting physical compute cluster..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Physical Hosts</h1>
          <p className="mt-1 text-sm text-slate-400">
            Four-node cluster capacity, live allocations, workload consolidation, and heatmap
            telemetry.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={loadData} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={handleCaptureSnapshot}
                disabled={snapshotting}
                className="btn-secondary"
              >
                <Camera className="h-4 w-4" />
                {snapshotting ? 'Capturing...' : 'Record Snapshot'}
              </button>
              <button
                type="button"
                id="btn-consolidate-hosts"
                onClick={handleConsolidate}
                disabled={consolidating}
                className="btn-primary"
              >
                <Zap className="h-4 w-4" />
                {consolidating ? 'Consolidating...' : 'Consolidate Hosts'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Consolidation Result Banner */}
      {consolidationResult && (
        <div className="panel border-emerald-500/40 bg-emerald-950/20 p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h3 className="text-sm font-semibold text-emerald-300">
                Workload Consolidation Summary
              </h3>
              <p className="mt-1 text-xs text-slate-300">
                Moved <strong>{consolidationResult.migrations.length}</strong> running VM(s) ·
                Powered off <strong>{consolidationResult.poweredOffHosts.length}</strong> empty
                host(s)
                {consolidationResult.poweredOffHosts.length > 0 &&
                  ` (${consolidationResult.poweredOffHosts.join(', ')})`}
                .
              </p>
              <p className="mt-2 text-xs text-emerald-200">
                Estimated Simulated Power: {consolidationResult.energyEstimate.beforeWatts} W →{' '}
                {consolidationResult.energyEstimate.afterWatts} W (saves ~
                <strong>{consolidationResult.energyEstimate.savedWatts} W</strong> /{' '}
                {consolidationResult.energyEstimate.savedPct}%, ~
                {consolidationResult.energyEstimate.estimatedDailyKwhSaved} kWh/day).
              </p>
              <p className="mt-1 text-[11px] italic text-slate-400">
                {consolidationResult.energyEstimate.disclaimer}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setConsolidationResult(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 4 Host Cards */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {hosts.map((host) => {
          const freeVcpu = Math.max(0, host.vcpuCapacity - host.usedVcpu);
          const freeRam = Math.max(0, host.totalRamGb - host.usedRamGb);
          const cpuPct =
            host.cpuUtilizationPct ?? Number(((host.usedVcpu / host.vcpuCapacity) * 100).toFixed(1));
          const ramPct =
            host.ramUtilizationPct ?? Number(((host.usedRamGb / host.totalRamGb) * 100).toFixed(1));

          return (
            <div key={host.hostId} className="panel p-5">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-11 w-11 items-center justify-center rounded-xl border ${
                      host.status === 'active'
                        ? 'border-sky-500/30 bg-sky-500/10 text-sky-400'
                        : 'border-slate-700 bg-slate-800/60 text-slate-400'
                    }`}
                  >
                    <Server className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="font-mono text-base font-bold text-white">{host.hostId}</h2>
                      <StatusBadge status={host.status} />
                    </div>
                    <p className="text-xs text-slate-400">
                      {host.name} · {host.rack}
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handlePowerToggle(host)}
                    disabled={host.status === 'active' && host.runningVmCount > 0}
                    title={
                      host.status === 'active' && host.runningVmCount > 0
                        ? 'Cannot power off host with running VMs'
                        : host.status === 'powered_off'
                          ? 'Power on host'
                          : 'Power off empty host'
                    }
                    className="rounded-lg border border-slate-700 p-2 text-slate-300 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Power className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="mt-5 space-y-4">
                <ProgressBar
                  value={cpuPct}
                  label={`CPU (${host.physicalCores} physical cores → ${host.vcpuCapacity} vCPU @ ${host.cpuOvercommitRatio}x)`}
                  sublabel={`${host.usedVcpu} used / ${freeVcpu} free (${cpuPct}%)`}
                />
                <ProgressBar
                  value={ramPct}
                  label={`RAM (${host.totalRamGb} GB physical · no overcommit)`}
                  sublabel={`${host.usedRamGb} GB used / ${freeRam} GB free (${ramPct}%)`}
                />
              </div>

              <div className="mt-5 grid grid-cols-3 gap-3 border-t border-slate-800/80 pt-4 text-xs">
                <div className="flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-sky-400" />
                  <div>
                    <p className="text-slate-400">Free vCPU</p>
                    <p className="font-mono font-semibold text-white">{freeVcpu} vCPU</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <HardDrive className="h-4 w-4 text-blue-400" />
                  <div>
                    <p className="text-slate-400">Free RAM</p>
                    <p className="font-mono font-semibold text-white">{freeRam} GB</p>
                  </div>
                </div>
                <div>
                  <p className="text-slate-400">Running VMs</p>
                  <p className="font-mono font-semibold text-emerald-400">{host.runningVmCount}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Host Utilization Heatmap (Bonus Feature 3) */}
      <div className="panel">
        <div className="panel-header">
          <div className="flex items-center gap-2.5">
            <Activity className="h-5 w-5 text-sky-400" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Host Utilization Heatmap (Time Series)
              </h2>
              <p className="text-xs text-slate-400">
                Persisted monitoring snapshots stored in MongoDB HostMetric collection
              </p>
            </div>
          </div>
          <div className="flex rounded-lg border border-slate-700 bg-[#081020] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setHeatmapMetric('cpuPct')}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                heatmapMetric === 'cpuPct'
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              CPU %
            </button>
            <button
              type="button"
              onClick={() => setHeatmapMetric('ramPct')}
              className={`rounded-md px-3 py-1.5 font-medium transition ${
                heatmapMetric === 'ramPct'
                  ? 'bg-sky-500/25 text-sky-300'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              RAM %
            </button>
          </div>
        </div>

        <div className="overflow-x-auto p-5">
          {heatmap.columns.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-400">
              No metric snapshots recorded yet. Click &ldquo;Record Snapshot&rdquo; to populate.
            </p>
          ) : (
            <table className="w-full border-separate border-spacing-1.5">
              <thead>
                <tr>
                  <th className="px-2 py-1 text-left text-xs font-semibold text-slate-400">Host</th>
                  {heatmap.columns.map((col) => (
                    <th
                      key={col.key}
                      className="px-1 py-1 text-center font-mono text-[10px] font-medium text-slate-500"
                    >
                      {new Date(col.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {heatmap.hosts.map((hostId) => (
                  <tr key={hostId}>
                    <td className="whitespace-nowrap px-2 py-1 font-mono text-xs font-semibold text-slate-200">
                      {hostId}
                    </td>
                    {heatmap.columns.map((col) => {
                      const cell = col.values[hostId];
                      const val = cell ? cell[heatmapMetric] : 0;
                      return (
                        <td
                          key={`${hostId}-${col.key}`}
                          title={
                            cell
                              ? `${hostId} @ ${new Date(col.timestamp).toLocaleString()} — CPU: ${cell.cpuPct}%, RAM: ${cell.ramPct}% (${cell.status})`
                              : 'No sample'
                          }
                          className={`min-w-[52px] rounded-md border px-2 py-2.5 text-center font-mono text-[11px] font-semibold transition ${heatColor(
                            val,
                            cell?.status
                          )}`}
                        >
                          {cell?.status === 'powered_off' ? 'OFF' : `${Math.round(val)}%`}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <div className="mt-4 flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
            <span>Legend:</span>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded bg-[#0c1a30] ring-1 ring-slate-700" /> 0%
            </span>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded bg-cyan-700/70" /> 1–39%
            </span>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded bg-sky-500/70" /> 40–64%
            </span>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded bg-amber-500/75" /> 65–84%
            </span>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded bg-rose-500/80" /> 85–100%
            </span>
            <span className="flex items-center gap-1">
              <span className="h-3 w-3 rounded bg-slate-800" /> Powered Off
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
