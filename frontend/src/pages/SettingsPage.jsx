import React, { useState } from 'react';
import { Settings, Sliders, CheckCircle2, Lock } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function SettingsPage({ onNotify }) {
  const { isAdmin, settings, refreshSettings } = useAuth();
  const [saving, setSaving] = useState(false);

  const activePolicy = settings?.placementPolicy || 'Best-Fit';
  const cfg = settings?.config;
  const policies = cfg?.placement?.availablePolicies || ['Best-Fit', 'First-Fit'];

  const handlePolicyChange = async (policy) => {
    if (!isAdmin || policy === activePolicy) return;
    setSaving(true);
    try {
      await api.updatePlacementPolicy(policy);
      await refreshSettings();
      onNotify?.(`Active placement policy switched to ${policy}.`, 'success');
    } catch (err) {
      onNotify?.(err.message || 'Failed to update placement policy.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-white">System Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage active VM placement policy and inspect central cloud configuration parameters.
        </p>
      </div>

      {/* Placement Policy Switcher */}
      <div className="panel p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-sky-500/15 p-2 text-sky-400">
              <Sliders className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">VM Placement Policy</h2>
              <p className="text-xs text-slate-400">
                Determines how new VMs and restarted VMs without host room are assigned to nodes.
              </p>
            </div>
          </div>
          {!isAdmin && (
            <span className="inline-flex items-center gap-1 rounded-full border border-slate-700 px-2.5 py-1 text-xs text-slate-400">
              <Lock className="h-3 w-3" /> Admin only
            </span>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          {policies.map((policy) => {
            const active = activePolicy === policy;
            return (
              <button
                key={policy}
                type="button"
                id={`policy-btn-${policy.toLowerCase()}`}
                disabled={!isAdmin || saving}
                onClick={() => handlePolicyChange(policy)}
                className={`rounded-xl border p-5 text-left transition ${
                  active
                    ? 'border-sky-500 bg-sky-500/15 ring-1 ring-sky-500/30'
                    : 'border-slate-800 bg-[#081020] hover:border-slate-700 disabled:hover:border-slate-800'
                } disabled:cursor-not-allowed`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-base font-bold text-white">{policy}</span>
                  {active && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-300">
                      <CheckCircle2 className="h-4 w-4" /> Active
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-400">
                  {policy === 'Best-Fit'
                    ? 'Selects the eligible host with the least remaining suitable capacity after placement, minimizing cluster fragmentation.'
                    : 'Selects the first host (host-1 → host-4) that satisfies both vCPU (1.5x overcommit) and physical RAM requirements.'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Central Config Readout */}
      {cfg && (
        <div className="panel p-6">
          <div className="mb-4 flex items-center gap-3">
            <div className="rounded-lg bg-blue-500/15 p-2 text-blue-400">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">
                Central System Parameters (Read-Only)
              </h2>
              <p className="text-xs text-slate-400">
                Loaded directly from <code className="text-sky-400">backend/src/config/cloudConfig.js</code>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ['Physical Hosts', cfg.cluster.physicalHosts],
              ['Physical CPU Cores / Host', `${cfg.cluster.cpuCoresPerHost} cores`],
              ['RAM / Host', `${cfg.cluster.ramGbPerHost} GB`],
              ['CPU Overcommit Ratio', `${cfg.cluster.cpuOvercommitRatio}x`],
              ['Virtual CPU Capacity / Host', `${cfg.cluster.vcpuCapacityPerHost} vCPU`],
              ['RAM Overcommit', cfg.cluster.allowRamOvercommit ? 'Allowed' : 'Not Allowed'],
              ['Default Placement Policy', cfg.placement.defaultPolicy],
              ['CPU Billing Rate', `${cfg.billing.currencySymbol}${cfg.billing.cpuPerVcpuHour} / vCPU-hour`],
              ['RAM Billing Rate', `${cfg.billing.currencySymbol}${cfg.billing.ramPerGbHour} / GB-hour`],
              ['Total Cluster vCPU', `${cfg.cluster.totalVcpuCapacity} vCPU`],
              ['Total Cluster RAM', `${cfg.cluster.totalRamGb} GB`],
              ['Supported OS Images', cfg.osImages.length],
            ].map(([label, val]) => (
              <div
                key={label}
                className="rounded-lg border border-slate-800 bg-[#081020] px-4 py-3"
              >
                <p className="text-xs text-slate-400">{label}</p>
                <p className="mt-1 font-mono text-sm font-semibold text-white">{val}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
