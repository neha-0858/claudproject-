import React, { useEffect, useState } from 'react';
import { Sparkles, Cpu, HardDrive, Monitor, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import LoadingSpinner from '../components/LoadingSpinner';

export default function CreateVmPage({ onNavigate, onNotify }) {
  const { isAdmin, tenant, settings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [tenants, setTenants] = useState([]);
  const [hosts, setHosts] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestion, setAiSuggestion] = useState(null);

  const osImages = settings?.config?.osImages || [];
  const limits = settings?.config?.vmLimits || { minVcpu: 1, maxVcpu: 24, minRamGb: 1, maxRamGb: 32 };
  const billingRates = settings?.config?.billing || { cpuPerVcpuHour: 3, ramPerGbHour: 0.5, currencySymbol: '₹' };

  const [form, setForm] = useState({
    name: '',
    tenantId: tenant?.tenantId || '',
    osImage: 'Ubuntu 24.04',
    vcpu: 2,
    ramGb: 4,
    startImmediately: true,
  });

  useEffect(() => {
    async function init() {
      try {
        const hRes = await api.getHosts();
        setHosts(hRes.hosts || []);

        if (isAdmin) {
          const tRes = await api.getTenants();
          const list = tRes.tenants || [];
          setTenants(list);
          if (list.length > 0 && !form.tenantId) {
            setForm((prev) => ({ ...prev, tenantId: list[0].tenantId }));
          }
        } else if (tenant?.tenantId) {
          setForm((prev) => ({ ...prev, tenantId: tenant.tenantId }));
        }
      } catch (err) {
        onNotify?.(err.message || 'Failed to load provisioning options.', 'error');
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [isAdmin, tenant?.tenantId]);

  const handleRecommend = async () => {
    if (!aiPrompt.trim()) {
      onNotify?.('Describe your workload first.', 'info');
      return;
    }
    setAiLoading(true);
    try {
      const res = await api.recommendVm(aiPrompt);
      const rec = res.recommendation;
      setAiSuggestion(rec);
      setForm((prev) => ({
        ...prev,
        osImage: rec.osImage,
        vcpu: rec.vcpu,
        ramGb: rec.ramGb,
      }));
      onNotify?.('Applied AI VM recommendation to form. Host capacity will still be validated.', 'success');
    } catch (err) {
      onNotify?.(err.message || 'Recommendation failed.', 'error');
    } finally {
      setAiLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError('');

    try {
      const res = await api.createVm({
        ...form,
        vcpu: Number(form.vcpu),
        ramGb: Number(form.ramGb),
      });
      onNotify?.(
        `VM "${res.vm.name}" (${res.vm.vmId}) placed on ${res.vm.hostId} via ${res.vm.placementPolicyUsed}.`,
        'success'
      );
      onNavigate('vms');
    } catch (err) {
      setSubmitError(err.message || 'Failed to provision VM.');
      onNotify?.(err.message || 'VM creation rejected.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingSpinner label="Preparing provisioning wizard..." />;

  const estHourlyCost =
    Number(form.vcpu) * billingRates.cpuPerVcpuHour +
    Number(form.ramGb) * billingRates.ramPerGbHour;

  const fittingHosts = hosts.filter(
    (h) =>
      h.status !== 'maintenance' &&
      h.vcpuCapacity - h.usedVcpu >= Number(form.vcpu) &&
      h.totalRamGb - h.usedRamGb >= Number(form.ramGb)
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">Create Virtual Machine</h1>
        <p className="mt-1 text-sm text-slate-400">
          Automatic host placement using active policy:{' '}
          <span className="font-semibold text-sky-400">{settings?.placementPolicy}</span>
        </p>
      </div>

      {/* AI VM Recommendation Assistant (Bonus Feature 4) */}
      <div className="panel border-sky-500/30 bg-gradient-to-r from-[#0d1f3a] to-[#0a162b] p-5">
        <div className="flex items-start gap-3">
          <div className="rounded-lg bg-sky-500/15 p-2 text-sky-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <h2 className="text-sm font-semibold text-white">AI VM Recommendation Assistant</h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Describe your lab or workload in plain English to get an OS, vCPU, and RAM suggestion.
            </p>
            <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder='e.g., "A Linux machine for a Python lab of 40 students"'
                className="input-field flex-1"
                id="input-ai-prompt"
              />
              <button
                type="button"
                id="btn-ai-recommend"
                onClick={handleRecommend}
                disabled={aiLoading}
                className="btn-primary shrink-0"
              >
                {aiLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                Recommend Spec
              </button>
            </div>
            {aiSuggestion && (
              <div className="mt-3 rounded-lg border border-sky-500/25 bg-[#081224] px-3.5 py-2.5 text-xs text-slate-300">
                <span className="font-semibold text-sky-300">
                  Suggested ({aiSuggestion.source}):
                </span>{' '}
                {aiSuggestion.osImage} · {aiSuggestion.vcpu} vCPU · {aiSuggestion.ramGb} GB RAM (~
                {billingRates.currencySymbol}
                {aiSuggestion.estimatedHourlyCostInr}/hr) — {aiSuggestion.explanation}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Form */}
        <form onSubmit={handleSubmit} className="panel p-6 lg:col-span-2 space-y-5">
          {submitError && (
            <div
              id="vm-create-error"
              className="flex items-start gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3.5 text-sm text-rose-200"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
              <div>
                <p className="font-semibold">Provisioning Rejected</p>
                <p className="mt-0.5 text-xs text-rose-200/90">{submitError}</p>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">VM Name</label>
              <input
                type="text"
                required
                id="input-vm-name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="e.g., python-lab-node-02"
                className="input-field"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium text-slate-300">Tenant</label>
              {isAdmin ? (
                <select
                  id="select-vm-tenant"
                  required
                  value={form.tenantId}
                  onChange={(e) => setForm((p) => ({ ...p, tenantId: e.target.value }))}
                  className="input-field"
                >
                  {tenants.length === 0 && <option value="">No tenants registered</option>}
                  {tenants.map((t) => (
                    <option key={t.tenantId} value={t.tenantId}>
                      {t.name} ({t.tenantId})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  disabled
                  value={tenant ? `${tenant.name} (${tenant.tenantId})` : ''}
                  className="input-field opacity-75"
                />
              )}
            </div>
          </div>

          {/* OS Image Picker */}
          <div>
            <label className="mb-2 block text-xs font-medium text-slate-300">
              Operating System Image
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {osImages.map((img) => {
                const selected = form.osImage === img.id;
                return (
                  <button
                    key={img.id}
                    type="button"
                    onClick={() => setForm((p) => ({ ...p, osImage: img.id }))}
                    className={`rounded-xl border p-3.5 text-left transition ${
                      selected
                        ? 'border-sky-500 bg-sky-500/15 ring-1 ring-sky-500/30'
                        : 'border-slate-800 bg-[#081020] hover:border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-semibold text-white">{img.id}</span>
                      <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium text-slate-300">
                        {img.family}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-400">{img.description}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Compute Sizing */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 font-medium text-slate-300">
                  <Cpu className="h-3.5 w-3.5 text-sky-400" />
                  Virtual CPUs (vCPU)
                </label>
                <span className="font-mono font-bold text-sky-300">{form.vcpu} vCPU</span>
              </div>
              <input
                type="range"
                min={limits.minVcpu}
                max={limits.maxVcpu}
                value={form.vcpu}
                onChange={(e) => setForm((p) => ({ ...p, vcpu: Number(e.target.value) }))}
                className="w-full accent-sky-500"
              />
              <input
                type="number"
                id="input-vm-vcpu"
                min={limits.minVcpu}
                max={limits.maxVcpu}
                value={form.vcpu}
                onChange={(e) => setForm((p) => ({ ...p, vcpu: Number(e.target.value) }))}
                className="input-field mt-2"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs">
                <label className="flex items-center gap-1.5 font-medium text-slate-300">
                  <HardDrive className="h-3.5 w-3.5 text-blue-400" />
                  Memory (RAM GB)
                </label>
                <span className="font-mono font-bold text-blue-300">{form.ramGb} GB</span>
              </div>
              <input
                type="range"
                min={limits.minRamGb}
                max={limits.maxRamGb}
                value={form.ramGb}
                onChange={(e) => setForm((p) => ({ ...p, ramGb: Number(e.target.value) }))}
                className="w-full accent-blue-500"
              />
              <input
                type="number"
                id="input-vm-ram"
                min={limits.minRamGb}
                max={limits.maxRamGb}
                value={form.ramGb}
                onChange={(e) => setForm((p) => ({ ...p, ramGb: Number(e.target.value) }))}
                className="input-field mt-2"
              />
            </div>
          </div>

          <label className="flex items-center gap-2.5 text-sm text-slate-300">
            <input
              type="checkbox"
              checked={form.startImmediately}
              onChange={(e) => setForm((p) => ({ ...p, startImmediately: e.target.checked }))}
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 accent-sky-500"
            />
            Start VM immediately after provisioning (reserves resources and begins billing)
          </label>

          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => onNavigate('vms')} className="btn-secondary">
              Cancel
            </button>
            <button
              type="submit"
              id="btn-submit-create-vm"
              disabled={submitting || !form.tenantId}
              className="btn-primary"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Allocating Host...
                </>
              ) : (
                <>
                  <Monitor className="h-4 w-4" />
                  Create Virtual Machine
                </>
              )}
            </button>
          </div>
        </form>

        {/* Live Summary & Capacity Check */}
        <div className="space-y-5">
          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-white">Estimated Billing Rate</h3>
            <p className="mt-3 font-mono text-3xl font-bold text-emerald-400">
              {billingRates.currencySymbol}
              {estHourlyCost.toFixed(2)}
              <span className="text-sm font-normal text-slate-400"> / hour</span>
            </p>
            <div className="mt-4 space-y-2 border-t border-slate-800 pt-3 text-xs text-slate-400">
              <div className="flex justify-between">
                <span>
                  CPU ({form.vcpu} × {billingRates.currencySymbol}
                  {billingRates.cpuPerVcpuHour})
                </span>
                <span className="font-mono text-slate-200">
                  {billingRates.currencySymbol}
                  {(Number(form.vcpu) * billingRates.cpuPerVcpuHour).toFixed(2)}/hr
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  RAM ({form.ramGb} GB × {billingRates.currencySymbol}
                  {billingRates.ramPerGbHour})
                </span>
                <span className="font-mono text-slate-200">
                  {billingRates.currencySymbol}
                  {(Number(form.ramGb) * billingRates.ramPerGbHour).toFixed(2)}/hr
                </span>
              </div>
              <div className="flex justify-between pt-1 text-slate-300">
                <span>Est. 24h Running</span>
                <span className="font-mono font-semibold text-white">
                  {billingRates.currencySymbol}
                  {(estHourlyCost * 24).toFixed(2)}
                </span>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-slate-500">
              Billed strictly for periods when the VM is Running.
            </p>
          </div>

          <div className="panel p-5">
            <h3 className="text-sm font-semibold text-white">Cluster Capacity Check</h3>
            <div className="mt-3 flex items-center gap-2 text-xs">
              {fittingHosts.length > 0 ? (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                  <span className="text-emerald-300">
                    {fittingHosts.length} of {hosts.length} host(s) can accommodate this VM.
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                  <span className="text-rose-300">
                    No single host currently has sufficient free capacity.
                  </span>
                </>
              )}
            </div>

            <div className="mt-3 space-y-2">
              {hosts.map((h) => {
                const freeCpu = Math.max(0, h.vcpuCapacity - h.usedVcpu);
                const freeRam = Math.max(0, h.totalRamGb - h.usedRamGb);
                const fits = freeCpu >= Number(form.vcpu) && freeRam >= Number(form.ramGb);
                return (
                  <div
                    key={h.hostId}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                      fits
                        ? 'border-emerald-500/25 bg-emerald-500/5 text-slate-200'
                        : 'border-slate-800 bg-slate-900/40 text-slate-500'
                    }`}
                  >
                    <span className="font-mono font-semibold">{h.hostId}</span>
                    <span className="font-mono">
                      {freeCpu} vCPU · {freeRam} GB free
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
