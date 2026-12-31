import React, { useEffect, useState, useCallback } from 'react';
import { ArrowLeftRight, Server, Monitor, CheckCircle2, AlertCircle, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import ProgressBar from '../components/ProgressBar';
import LoadingSpinner from '../components/LoadingSpinner';

export default function MigrationPage({ onNotify }) {
  const [loading, setLoading] = useState(true);
  const [vms, setVms] = useState([]);
  const [hosts, setHosts] = useState([]);
  const [selectedVmId, setSelectedVmId] = useState('');
  const [targetHostId, setTargetHostId] = useState('');
  const [migrating, setMigrating] = useState(false);
  const [error, setError] = useState('');
  const [lastMigration, setLastMigration] = useState(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [vmRes, hRes] = await Promise.all([
        api.getVms({ status: 'Running' }),
        api.getHosts(),
      ]);
      const running = vmRes.vms || [];
      setVms(running);
      setHosts(hRes.hosts || []);
      if (running.length > 0 && !running.some((v) => v.vmId === selectedVmId)) {
        setSelectedVmId(running[0].vmId);
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to load migration console.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify, selectedVmId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const selectedVm = vms.find((v) => v.vmId === selectedVmId) || null;
  const candidateHosts = hosts.filter((h) => h.hostId !== selectedVm?.hostId);
  const targetHost = hosts.find((h) => h.hostId === targetHostId) || null;

  useEffect(() => {
    if (selectedVm && (!targetHostId || targetHostId === selectedVm.hostId)) {
      const firstOther = hosts.find((h) => h.hostId !== selectedVm.hostId);
      setTargetHostId(firstOther?.hostId || '');
    }
  }, [selectedVm, hosts, targetHostId]);

  const canFit =
    selectedVm &&
    targetHost &&
    targetHost.status !== 'maintenance' &&
    targetHost.vcpuCapacity - targetHost.usedVcpu >= selectedVm.vcpu &&
    targetHost.totalRamGb - targetHost.usedRamGb >= selectedVm.ramGb;

  const handleMigrate = async (e) => {
    e.preventDefault();
    if (!selectedVm || !targetHostId) return;
    setMigrating(true);
    setError('');
    setLastMigration(null);

    try {
      const res = await api.migrateVm(selectedVm.vmId, targetHostId);
      setLastMigration({
        vmName: res.vm.name,
        vmId: res.vm.vmId,
        from: res.sourceHostId,
        to: res.targetHostId,
      });
      onNotify?.(
        `Migrated ${res.vm.name} from ${res.sourceHostId} to ${res.targetHostId} with zero downtime.`,
        'success'
      );
      await loadData();
    } catch (err) {
      setError(err.message || 'Live migration rejected.');
      onNotify?.(err.message || 'Migration rejected.', 'error');
    } finally {
      setMigrating(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading live migration console..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Live Migration</h1>
          <p className="mt-1 text-sm text-slate-400">
            Atomically relocate running VMs between physical hosts while preserving state and
            continuous billing.
          </p>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {lastMigration && (
        <div className="panel flex items-center gap-3 border-emerald-500/40 bg-emerald-950/20 p-4 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <span>
            Successfully live migrated <strong>{lastMigration.vmName}</strong> ({lastMigration.vmId}
            ) from <span className="font-mono">{lastMigration.from}</span> →{' '}
            <span className="font-mono">{lastMigration.to}</span>. Running state preserved.
          </span>
        </div>
      )}

      {error && (
        <div className="panel flex items-center gap-3 border-rose-500/40 bg-rose-950/20 p-4 text-sm text-rose-200">
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <form onSubmit={handleMigrate} className="panel space-y-5 p-6 lg:col-span-2">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              1. Select Running Virtual Machine
            </label>
            {vms.length === 0 ? (
              <p className="rounded-lg border border-slate-800 bg-[#081020] p-4 text-sm text-slate-400">
                No running VMs available to migrate.
              </p>
            ) : (
              <select
                value={selectedVmId}
                onChange={(e) => {
                  setSelectedVmId(e.target.value);
                  setError('');
                }}
                className="input-field"
              >
                {vms.map((vm) => (
                  <option key={vm.vmId} value={vm.vmId}>
                    {vm.name} ({vm.vmId}) — {vm.vcpu} vCPU / {vm.ramGb} GB on {vm.hostId}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-300">
              2. Select Target Physical Host
            </label>
            <select
              value={targetHostId}
              onChange={(e) => {
                setTargetHostId(e.target.value);
                setError('');
              }}
              disabled={!selectedVm}
              className="input-field"
            >
              {candidateHosts.map((h) => {
                const freeCpu = Math.max(0, h.vcpuCapacity - h.usedVcpu);
                const freeRam = Math.max(0, h.totalRamGb - h.usedRamGb);
                return (
                  <option key={h.hostId} value={h.hostId}>
                    {h.hostId} ({h.status}) — {freeCpu} vCPU / {freeRam} GB free
                  </option>
                );
              })}
            </select>
          </div>

          {/* Migration Visual Diagram */}
          {selectedVm && targetHost && (
            <div className="grid grid-cols-1 items-center gap-4 rounded-xl border border-slate-800 bg-[#081020] p-5 sm:grid-cols-3">
              <div className="rounded-lg border border-slate-700 bg-[#0d1930] p-3.5 text-center">
                <Server className="mx-auto h-5 w-5 text-slate-400" />
                <p className="mt-1.5 font-mono text-sm font-bold text-white">
                  {selectedVm.hostId}
                </p>
                <p className="text-[11px] text-slate-400">Source Host</p>
              </div>
              <div className="flex flex-col items-center justify-center gap-1">
                <Monitor className="h-5 w-5 text-sky-400" />
                <ArrowLeftRight className="h-5 w-5 text-sky-400" />
                <p className="text-[11px] font-medium text-sky-300">
                  {selectedVm.vcpu} vCPU · {selectedVm.ramGb} GB
                </p>
              </div>
              <div
                className={`rounded-lg border p-3.5 text-center ${
                  canFit
                    ? 'border-emerald-500/40 bg-emerald-950/20'
                    : 'border-rose-500/40 bg-rose-950/20'
                }`}
              >
                <Server
                  className={`mx-auto h-5 w-5 ${canFit ? 'text-emerald-400' : 'text-rose-400'}`}
                />
                <p className="mt-1.5 font-mono text-sm font-bold text-white">
                  {targetHost.hostId}
                </p>
                <p className={`text-[11px] ${canFit ? 'text-emerald-300' : 'text-rose-300'}`}>
                  {canFit ? 'Sufficient Capacity' : 'Insufficient Capacity'}
                </p>
              </div>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!selectedVm || !targetHost || migrating}
              className="btn-primary"
              id="btn-execute-migration"
            >
              <ArrowLeftRight className="h-4 w-4" />
              {migrating ? 'Migrating VM...' : 'Execute Live Migration'}
            </button>
          </div>
        </form>

        {/* Host Headroom Reference */}
        <div className="panel space-y-4 p-5">
          <h3 className="text-sm font-semibold text-white">Host Headroom Snapshot</h3>
          {hosts.map((h) => {
            const cpuPct = h.vcpuCapacity > 0 ? (h.usedVcpu / h.vcpuCapacity) * 100 : 0;
            const ramPct = h.totalRamGb > 0 ? (h.usedRamGb / h.totalRamGb) * 100 : 0;
            return (
              <div key={h.hostId} className="rounded-lg border border-slate-800 bg-[#081020] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-mono text-xs font-bold text-white">{h.hostId}</span>
                  <StatusBadge status={h.status} />
                </div>
                <div className="space-y-2">
                  <ProgressBar
                    value={cpuPct}
                    height="h-1.5"
                    label="CPU"
                    sublabel={`${h.vcpuCapacity - h.usedVcpu} free`}
                  />
                  <ProgressBar
                    value={ramPct}
                    height="h-1.5"
                    label="RAM"
                    sublabel={`${h.totalRamGb - h.usedRamGb} GB free`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
