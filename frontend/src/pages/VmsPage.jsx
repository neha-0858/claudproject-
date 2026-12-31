import React, { useEffect, useState, useCallback } from 'react';
import {
  Search,
  Play,
  Square,
  Trash2,
  ArrowLeftRight,
  PlusSquare,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import ConfirmModal from '../components/ConfirmModal';
import LoadingSpinner from '../components/LoadingSpinner';

export default function VmsPage({ onNavigate, onNotify }) {
  const { isAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [vms, setVms] = useState([]);
  const [hosts, setHosts] = useState([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [hostFilter, setHostFilter] = useState('');
  const [busyId, setBusyId] = useState(null);

  const [terminateTarget, setTerminateTarget] = useState(null);
  const [migrateTarget, setMigrateTarget] = useState(null);
  const [migrateHostId, setMigrateHostId] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [vmRes, hostRes] = await Promise.all([api.getVms(), api.getHosts()]);
      setVms(vmRes.vms || []);
      setHosts(hostRes.hosts || []);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load virtual machines.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleLifecycle = async (vm, action) => {
    setBusyId(vm.vmId);
    try {
      const res = await api.updateVm(vm.vmId, { action });
      if (action === 'start' && res.reassigned) {
        onNotify?.(
          `VM ${vm.name} restarted on ${res.hostId} (reassigned from ${res.previousHostId} due to capacity).`,
          'info'
        );
      } else {
        onNotify?.(`VM "${vm.name}" ${action} action completed.`, 'success');
      }
      await loadData();
    } catch (err) {
      onNotify?.(err.message || `Failed to ${action} VM.`, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const confirmTerminate = async () => {
    if (!terminateTarget) return;
    setBusyId(terminateTarget.vmId);
    try {
      await api.terminateVm(terminateTarget.vmId);
      onNotify?.(`VM "${terminateTarget.name}" permanently terminated.`, 'success');
      setTerminateTarget(null);
      await loadData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to terminate VM.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const openMigrateModal = (vm) => {
    setMigrateTarget(vm);
    const other = hosts.find((h) => h.hostId !== vm.hostId);
    setMigrateHostId(other?.hostId || '');
  };

  const confirmMigrate = async () => {
    if (!migrateTarget || !migrateHostId) return;
    setBusyId(migrateTarget.vmId);
    try {
      await api.migrateVm(migrateTarget.vmId, migrateHostId);
      onNotify?.(
        `Live migrated "${migrateTarget.name}" from ${migrateTarget.hostId} to ${migrateHostId}.`,
        'success'
      );
      setMigrateTarget(null);
      await loadData();
    } catch (err) {
      onNotify?.(err.message || 'Migration rejected.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const filtered = vms.filter((vm) => {
    if (statusFilter && vm.status !== statusFilter) return false;
    if (hostFilter && vm.hostId !== hostFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        vm.name.toLowerCase().includes(q) ||
        vm.vmId.toLowerCase().includes(q) ||
        vm.tenantId.toLowerCase().includes(q) ||
        vm.osImage.toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (loading) return <LoadingSpinner label="Fetching virtual machines..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Virtual Machines</h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage lifecycle states (Running, Stopped, Terminated) and host placement.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={loadData} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('create-vm')}
            className="btn-primary"
          >
            <PlusSquare className="h-4 w-4" />
            Create VM
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="panel flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            placeholder="Search by VM name, ID, OS, or tenant..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="input-field pl-9"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="input-field sm:w-44"
        >
          <option value="">All Statuses</option>
          <option value="Running">Running</option>
          <option value="Stopped">Stopped</option>
          <option value="Terminated">Terminated</option>
        </select>
        <select
          value={hostFilter}
          onChange={(e) => setHostFilter(e.target.value)}
          className="input-field sm:w-40"
        >
          <option value="">All Hosts</option>
          {hosts.map((h) => (
            <option key={h.hostId} value={h.hostId}>
              {h.hostId}
            </option>
          ))}
        </select>
      </div>

      {/* Table */}
      <div className="panel overflow-hidden">
        {filtered.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm text-slate-400">No virtual machines match the current filters.</p>
            <button
              type="button"
              onClick={() => onNavigate('create-vm')}
              className="btn-primary mt-4"
            >
              <PlusSquare className="h-4 w-4" />
              Provision New VM
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-800 bg-slate-900/60">
                <tr>
                  <th className="table-th">VM Name</th>
                  <th className="table-th">VM ID</th>
                  <th className="table-th">Tenant</th>
                  <th className="table-th">OS Image</th>
                  <th className="table-th">vCPU</th>
                  <th className="table-th">RAM</th>
                  <th className="table-th">Host</th>
                  <th className="table-th">Status</th>
                  <th className="table-th">Created</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((vm) => {
                  const busy = busyId === vm.vmId;
                  return (
                    <tr key={vm.vmId} className="hover:bg-slate-800/30">
                      <td className="table-td font-semibold text-white">{vm.name}</td>
                      <td className="table-td font-mono text-xs text-sky-400">{vm.vmId}</td>
                      <td className="table-td font-mono text-xs text-slate-300">{vm.tenantId}</td>
                      <td className="table-td text-xs text-slate-300">{vm.osImage}</td>
                      <td className="table-td font-mono text-xs">{vm.vcpu}</td>
                      <td className="table-td font-mono text-xs">{vm.ramGb} GB</td>
                      <td className="table-td font-mono text-xs text-slate-300">{vm.hostId}</td>
                      <td className="table-td">
                        <StatusBadge status={vm.status} />
                      </td>
                      <td className="table-td font-mono text-xs text-slate-400">
                        {new Date(vm.createdAt).toLocaleDateString()}
                      </td>
                      <td className="table-td">
                        <div className="flex items-center justify-end gap-1.5">
                          {vm.status === 'Stopped' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleLifecycle(vm, 'start')}
                              title="Start VM"
                              className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-1.5 text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-40"
                            >
                              <Play className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {vm.status === 'Running' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleLifecycle(vm, 'stop')}
                              title="Stop VM"
                              className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-1.5 text-amber-300 hover:bg-amber-500/20 disabled:opacity-40"
                            >
                              <Square className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {isAdmin && vm.status === 'Running' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openMigrateModal(vm)}
                              title="Live Migrate (Admin)"
                              className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-1.5 text-sky-300 hover:bg-sky-500/20 disabled:opacity-40"
                            >
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {vm.status !== 'Terminated' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setTerminateTarget(vm)}
                              title="Terminate VM"
                              className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Terminate Confirmation */}
      <ConfirmModal
        open={Boolean(terminateTarget)}
        title="Terminate Virtual Machine"
        message={`Permanently terminate "${terminateTarget?.name}" (${terminateTarget?.vmId})? Allocated CPU and RAM will be released immediately, and terminated VMs cannot be restarted.`}
        confirmLabel="Terminate VM"
        confirmVariant="danger"
        loading={Boolean(busyId)}
        onCancel={() => setTerminateTarget(null)}
        onConfirm={confirmTerminate}
      />

      {/* Quick Live Migration Modal */}
      {migrateTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="panel w-full max-w-md border-slate-700 p-6">
            <h3 className="text-base font-semibold text-white">Live Migrate VM</h3>
            <p className="mt-1 text-xs text-slate-400">
              Move <strong className="text-white">{migrateTarget.name}</strong> (
              {migrateTarget.vcpu} vCPU, {migrateTarget.ramGb} GB RAM) from{' '}
              <span className="font-mono text-sky-400">{migrateTarget.hostId}</span>.
            </p>
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-medium text-slate-300">
                Target Physical Host
              </label>
              <select
                value={migrateHostId}
                onChange={(e) => setMigrateHostId(e.target.value)}
                className="input-field"
              >
                {hosts
                  .filter((h) => h.hostId !== migrateTarget.hostId)
                  .map((h) => {
                    const freeCpu = Math.max(0, h.vcpuCapacity - h.usedVcpu);
                    const freeRam = Math.max(0, h.totalRamGb - h.usedRamGb);
                    const fits = freeCpu >= migrateTarget.vcpu && freeRam >= migrateTarget.ramGb;
                    return (
                      <option key={h.hostId} value={h.hostId}>
                        {h.hostId} — {freeCpu} vCPU / {freeRam} GB free {fits ? '✓' : '(Insufficient)'}
                      </option>
                    );
                  })}
              </select>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMigrateTarget(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={Boolean(busyId) || !migrateHostId}
                onClick={confirmMigrate}
                className="btn-primary"
              >
                Migrate Live
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
