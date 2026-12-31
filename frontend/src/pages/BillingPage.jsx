import React, { useEffect, useState, useCallback } from 'react';
import { ReceiptIndianRupee, Clock, Cpu, HardDrive, RefreshCw } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function BillingPage({ onNotify }) {
  const { isAdmin, tenant, settings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState(null);
  const [records, setRecords] = useState([]);
  const [selectedTenantId, setSelectedTenantId] = useState('');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    try {
      const [sumRes, recRes] = await Promise.all([
        api.getBillingSummary(isAdmin ? selectedTenantId || undefined : tenant?.tenantId),
        api.getBillingRecords(isAdmin ? selectedTenantId || undefined : tenant?.tenantId),
      ]);
      setSummary(sumRes);
      setRecords(recRes.records || []);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load billing summary.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, selectedTenantId, tenant?.tenantId, onNotify]);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  if (loading) return <LoadingSpinner label="Calculating bills from VM lifecycle events..." />;

  const sym = summary?.currencySymbol || settings?.config?.billing?.currencySymbol || '₹';
  const cpuRate = summary?.rates?.cpuPerVcpuHour ?? settings?.config?.billing?.cpuPerVcpuHour ?? 3;
  const ramRate = summary?.rates?.ramPerGbHour ?? settings?.config?.billing?.ramPerGbHour ?? 0.5;

  const allVmBills = (summary?.tenants || []).flatMap((t) =>
    (t.vms || []).map((v) => ({ ...v, tenantName: t.tenantName }))
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Billing &amp; Metering</h1>
          <p className="mt-1 text-sm text-slate-400">
            Simulated usage-based billing computed strictly from VM <strong className="text-slate-200">Running</strong> event
            intervals (CPU: {sym}
            {cpuRate}/vCPU-hr · RAM: {sym}
            {ramRate}/GB-hr).
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          {isAdmin && (summary?.tenants?.length || 0) > 0 && (
            <select
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              className="input-field w-52"
            >
              <option value="">All Tenants</option>
              {(summary?.tenants || []).map((t) => (
                <option key={t.tenantId} value={t.tenantId}>
                  {t.tenantName}
                </option>
              ))}
            </select>
          )}
          <button type="button" onClick={loadBilling} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Recalculate
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Simulated Bill"
          value={`${sym}${(summary?.totalBill ?? 0).toFixed(2)}`}
          subtitle="CPU Cost + RAM Cost"
          icon={ReceiptIndianRupee}
          accent="emerald"
        />
        <StatCard
          title="CPU Cost"
          value={`${sym}${(summary?.totalCpuCost ?? 0).toFixed(2)}`}
          subtitle={`vCPU × Running Hrs × ${sym}${cpuRate}`}
          icon={Cpu}
          accent="sky"
        />
        <StatCard
          title="RAM Cost"
          value={`${sym}${(summary?.totalRamCost ?? 0).toFixed(2)}`}
          subtitle={`RAM (GB) × Running Hrs × ${sym}${ramRate}`}
          icon={HardDrive}
          accent="blue"
        />
        <StatCard
          title="Total Running Hours"
          value={`${(summary?.totalRunningHours ?? 0).toFixed(3)} h`}
          subtitle="Excludes Stopped & Terminated time"
          icon={Clock}
          accent="amber"
        />
      </div>

      {/* Monthly Cost Breakdown Chart */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="text-base font-semibold text-white">Monthly Usage &amp; Cost Breakdown</h2>
            <p className="text-xs text-slate-400">CPU vs RAM charges aggregated by month (INR)</p>
          </div>
        </div>
        <div className="h-64 p-5">
          {(summary?.monthlySummary || []).length === 0 ? (
            <p className="flex h-full items-center justify-center text-sm text-slate-400">
              No billable running intervals recorded yet.
            </p>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.monthlySummary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="month" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} tickFormatter={(v) => `${sym}${v}`} />
                <Tooltip
                  formatter={(v) => `${sym}${Number(v).toFixed(2)}`}
                  contentStyle={{
                    backgroundColor: '#0b1426',
                    border: '1px solid #334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="cpuCost" stackId="a" name="CPU Cost" fill="#38bdf8" />
                <Bar dataKey="ramCost" stackId="a" name="RAM Cost" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* VM-Wise Breakdown */}
      <div className="panel overflow-hidden">
        <div className="panel-header">
          <h2 className="text-base font-semibold text-white">VM-Wise Billing Breakdown</h2>
          <span className="text-xs text-slate-400">
            Calculated live from VMEvent timestamps
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="border-b border-slate-800 bg-slate-900/60">
              <tr>
                <th className="table-th">VM</th>
                <th className="table-th">Tenant</th>
                <th className="table-th">Spec</th>
                <th className="table-th">Status</th>
                <th className="table-th">Running Hours</th>
                <th className="table-th">CPU Cost</th>
                <th className="table-th">RAM Cost</th>
                <th className="table-th text-right">Total Bill</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {allVmBills.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-400">
                    No virtual machines found.
                  </td>
                </tr>
              ) : (
                allVmBills.map((v) => (
                  <tr key={v.vmId} className="hover:bg-slate-800/30">
                    <td className="table-td">
                      <p className="font-semibold text-white">{v.vmName}</p>
                      <p className="font-mono text-xs text-sky-400">{v.vmId}</p>
                    </td>
                    <td className="table-td text-xs text-slate-300">{v.tenantName}</td>
                    <td className="table-td font-mono text-xs">
                      {v.vcpu} vCPU / {v.ramGb} GB
                    </td>
                    <td className="table-td">
                      <StatusBadge status={v.status} />
                    </td>
                    <td className="table-td font-mono text-xs">{v.runningHours.toFixed(4)} h</td>
                    <td className="table-td font-mono text-xs">
                      {sym}
                      {v.cpuCost.toFixed(4)}
                    </td>
                    <td className="table-td font-mono text-xs">
                      {sym}
                      {v.ramCost.toFixed(4)}
                    </td>
                    <td className="table-td text-right font-mono text-xs font-semibold text-emerald-300">
                      {sym}
                      {v.totalCost.toFixed(4)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Closed Billing Records History */}
      {records.length > 0 && (
        <div className="panel overflow-hidden">
          <div className="panel-header">
            <h2 className="text-base font-semibold text-white">Closed Usage History</h2>
            <span className="text-xs text-slate-400">Persisted BillingRecord ledger</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-800 bg-slate-900/60">
                <tr>
                  <th className="table-th">Billing ID</th>
                  <th className="table-th">VM</th>
                  <th className="table-th">Start</th>
                  <th className="table-th">End</th>
                  <th className="table-th">Hours</th>
                  <th className="table-th">Reason</th>
                  <th className="table-th text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {records.map((r) => (
                  <tr key={r.billingId} className="hover:bg-slate-800/30">
                    <td className="table-td font-mono text-xs text-slate-400">{r.billingId}</td>
                    <td className="table-td font-mono text-xs text-sky-400">{r.vmId}</td>
                    <td className="table-td font-mono text-xs text-slate-300">
                      {new Date(r.periodStart).toLocaleString()}
                    </td>
                    <td className="table-td font-mono text-xs text-slate-300">
                      {new Date(r.periodEnd).toLocaleString()}
                    </td>
                    <td className="table-td font-mono text-xs">{r.runningHours.toFixed(4)} h</td>
                    <td className="table-td">
                      <StatusBadge status="info" showDot={false} label={r.reason} />
                    </td>
                    <td className="table-td text-right font-mono text-xs font-semibold text-emerald-300">
                      {sym}
                      {r.totalCost.toFixed(4)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
