import React, { useEffect, useState, useCallback } from 'react';
import { TrendingUp, Plus, Play, Trash2, RefreshCw } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function AutoScalingPage({ onNotify }) {
  const { settings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [groups, setGroups] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [stats, setStats] = useState(null);
  const [creating, setCreating] = useState(false);

  const osImages = settings?.config?.osImages || [];

  const [form, setForm] = useState({
    name: '',
    tenantId: '',
    cpuThresholdPct: 70,
    minVms: 1,
    maxVms: 4,
    cooldownSeconds: 120,
    namePrefix: 'autoscale-node',
    vcpu: 2,
    ramGb: 4,
    osImage: 'Ubuntu 24.04',
  });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [gRes, tRes, sRes] = await Promise.all([
        api.getAutoScalingGroups(),
        api.getTenants(),
        api.getHostStats(),
      ]);
      setGroups(gRes.groups || []);
      const tList = tRes.tenants || [];
      setTenants(tList);
      setStats(sRes.stats || null);
      if (tList.length > 0 && !form.tenantId) {
        setForm((p) => ({ ...p, tenantId: tList[0].tenantId }));
      }
    } catch (err) {
      onNotify?.(err.message || 'Failed to load auto-scaling groups.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify, form.tenantId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      await api.createAutoScalingGroup({
        name: form.name,
        tenantId: form.tenantId,
        cpuThresholdPct: Number(form.cpuThresholdPct),
        minVms: Number(form.minVms),
        maxVms: Number(form.maxVms),
        cooldownSeconds: Number(form.cooldownSeconds),
        template: {
          namePrefix: form.namePrefix,
          vcpu: Number(form.vcpu),
          ramGb: Number(form.ramGb),
          osImage: form.osImage,
        },
      });
      onNotify?.(`Auto Scaling Group "${form.name}" created.`, 'success');
      setForm((p) => ({ ...p, name: '' }));
      await loadData();
    } catch (err) {
      onNotify?.(err.message || 'Failed to create ASG.', 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleEvaluate = async (group) => {
    try {
      const res = await api.evaluateAutoScalingGroup(group.asgId);
      onNotify?.(res.reason, res.scaled ? 'success' : 'info');
      await loadData();
    } catch (err) {
      onNotify?.(err.message || 'Evaluation failed.', 'error');
    }
  };

  const handleDelete = async (group) => {
    try {
      await api.deleteAutoScalingGroup(group.asgId);
      onNotify?.(`Deleted ASG "${group.name}".`, 'success');
      await loadData();
    } catch (err) {
      onNotify?.(err.message || 'Delete failed.', 'error');
    }
  };

  if (loading) return <LoadingSpinner label="Loading Auto Scaling Groups..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Auto Scaling Groups</h1>
          <p className="mt-1 text-sm text-slate-400">
            Current cluster CPU utilization:{' '}
            <span className="font-mono font-bold text-sky-400">
              {stats?.cpuUtilizationPct ?? 0}%
            </span>{' '}
            · Cooldown protection prevents uncontrolled repeated VM creation.
          </p>
        </div>
        <button type="button" onClick={loadData} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* Create ASG Form */}
      <form onSubmit={handleCreate} className="panel space-y-4 p-6">
        <h2 className="text-base font-semibold text-white">Create Auto Scaling Group</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="mb-1 block text-xs text-slate-400">Group Name</label>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Lab Burst Pool"
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Tenant</label>
            <select
              required
              value={form.tenantId}
              onChange={(e) => setForm((p) => ({ ...p, tenantId: e.target.value }))}
              className="input-field"
            >
              {tenants.map((t) => (
                <option key={t.tenantId} value={t.tenantId}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">CPU Threshold (%)</label>
            <input
              type="number"
              min={10}
              max={99}
              value={form.cpuThresholdPct}
              onChange={(e) => setForm((p) => ({ ...p, cpuThresholdPct: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Cooldown (sec)</label>
            <input
              type="number"
              min={10}
              value={form.cooldownSeconds}
              onChange={(e) => setForm((p) => ({ ...p, cooldownSeconds: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">VM Name Prefix</label>
            <input
              type="text"
              required
              value={form.namePrefix}
              onChange={(e) => setForm((p) => ({ ...p, namePrefix: e.target.value }))}
              className="input-field"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">OS Image</label>
            <select
              value={form.osImage}
              onChange={(e) => setForm((p) => ({ ...p, osImage: e.target.value }))}
              className="input-field"
            >
              {osImages.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.id}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Template vCPU / RAM (GB)</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                max={24}
                value={form.vcpu}
                onChange={(e) => setForm((p) => ({ ...p, vcpu: e.target.value }))}
                className="input-field"
                title="vCPU"
              />
              <input
                type="number"
                min={1}
                max={32}
                value={form.ramGb}
                onChange={(e) => setForm((p) => ({ ...p, ramGb: e.target.value }))}
                className="input-field"
                title="RAM GB"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-slate-400">Max VMs</label>
            <input
              type="number"
              min={1}
              max={20}
              value={form.maxVms}
              onChange={(e) => setForm((p) => ({ ...p, maxVms: e.target.value }))}
              className="input-field"
            />
          </div>
        </div>
        <div className="flex justify-end">
          <button type="submit" disabled={creating || !form.tenantId} className="btn-primary">
            <Plus className="h-4 w-4" />
            {creating ? 'Creating...' : 'Create Scaling Group'}
          </button>
        </div>
      </form>

      {/* Active ASGs */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {groups.length === 0 ? (
          <div className="panel col-span-full px-6 py-12 text-center text-sm text-slate-400">
            <TrendingUp className="mx-auto mb-3 h-8 w-8 text-slate-600" />
            No Auto Scaling Groups configured yet.
          </div>
        ) : (
          groups.map((g) => (
            <div key={g.asgId} className="panel space-y-4 p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-white">{g.name}</h3>
                    <StatusBadge
                      status={g.enabled ? 'active' : 'powered_off'}
                      label={g.enabled ? 'Enabled' : 'Disabled'}
                    />
                  </div>
                  <p className="font-mono text-xs text-sky-400">{g.asgId}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(g)}
                  className="rounded-lg border border-rose-500/30 p-1.5 text-rose-300 hover:bg-rose-500/15"
                  title="Delete ASG"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg border border-slate-800 bg-[#081020] p-3">
                  <p className="text-slate-400">CPU Threshold</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">
                    {g.cpuThresholdPct}%
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#081020] p-3">
                  <p className="text-slate-400">VMs / Cap</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">
                    {g.activeVmCount ?? 0} / {g.maxVms}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#081020] p-3">
                  <p className="text-slate-400">Template</p>
                  <p className="mt-1 font-mono text-xs font-semibold text-slate-200">
                    {g.template.vcpu} vCPU · {g.template.ramGb} GB · {g.template.osImage}
                  </p>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#081020] p-3">
                  <p className="text-slate-400">Cooldown</p>
                  <p className="mt-1 font-mono text-sm font-bold text-white">
                    {g.cooldownSeconds}s
                  </p>
                </div>
              </div>

              {g.lastScaleReason && (
                <p className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">
                  Last check: {g.lastScaleReason}
                </p>
              )}

              <button
                type="button"
                onClick={() => handleEvaluate(g)}
                className="btn-secondary w-full"
              >
                <Play className="h-4 w-4 text-sky-400" />
                Evaluate Policy Now
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
