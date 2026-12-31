import React, { useEffect, useState, useCallback } from 'react';
import { Users, RefreshCw, Activity } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function TenantsPage({ onNotify }) {
  const { settings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [tenants, setTenants] = useState([]);
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [activity, setActivity] = useState([]);
  const [loadingActivity, setLoadingActivity] = useState(false);

  const currencySymbol = settings?.config?.billing?.currencySymbol || '₹';

  const loadTenants = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getTenants();
      setTenants(res.tenants || []);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load tenants.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onNotify]);

  useEffect(() => {
    loadTenants();
  }, [loadTenants]);

  const viewActivity = async (tenant) => {
    setSelectedTenant(tenant);
    setLoadingActivity(true);
    try {
      const res = await api.getTenantActivity(tenant.tenantId);
      setActivity(res.events || []);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load tenant activity.', 'error');
    } finally {
      setLoadingActivity(false);
    }
  };

  if (loading) return <LoadingSpinner label="Loading tenant workspaces..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Tenant Management</h1>
          <p className="mt-1 text-sm text-slate-400">
            Monitor all isolated tenants, compute consumption, billing totals, and audit activity.
          </p>
        </div>
        <button type="button" onClick={loadTenants} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      <div className="panel overflow-hidden">
        {tenants.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-400">
            <Users className="mx-auto mb-3 h-8 w-8 text-slate-600" />
            No tenants registered yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-800 bg-slate-900/60">
                <tr>
                  <th className="table-th">Tenant</th>
                  <th className="table-th">Tenant ID</th>
                  <th className="table-th">Department</th>
                  <th className="table-th">VMs (Run/Tot)</th>
                  <th className="table-th">Live vCPU</th>
                  <th className="table-th">Live RAM</th>
                  <th className="table-th">Running Hrs</th>
                  <th className="table-th">Total Bill</th>
                  <th className="table-th text-right">Activity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {tenants.map((t) => (
                  <tr key={t.tenantId} className="hover:bg-slate-800/30">
                    <td className="table-td">
                      <p className="font-semibold text-white">{t.name}</p>
                      <p className="text-xs text-slate-400">{t.contactEmail}</p>
                    </td>
                    <td className="table-td font-mono text-xs text-sky-400">{t.tenantId}</td>
                    <td className="table-td text-xs text-slate-300">{t.department}</td>
                    <td className="table-td font-mono text-xs">
                      <span className="text-emerald-400">{t.runningVmCount}</span> / {t.vmCount}
                    </td>
                    <td className="table-td font-mono text-xs">{t.usedVcpu} vCPU</td>
                    <td className="table-td font-mono text-xs">{t.usedRamGb} GB</td>
                    <td className="table-td font-mono text-xs">
                      {Number(t.totalRunningHours || 0).toFixed(2)} h
                    </td>
                    <td className="table-td font-mono text-xs font-semibold text-emerald-300">
                      {currencySymbol}
                      {Number(t.totalBill || 0).toFixed(2)}
                    </td>
                    <td className="table-td text-right">
                      <button
                        type="button"
                        onClick={() => viewActivity(t)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/60 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700"
                      >
                        <Activity className="h-3.5 w-3.5 text-sky-400" />
                        Logs
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Selected Tenant Activity Drawer Panel */}
      {selectedTenant && (
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="text-base font-semibold text-white">
                Activity Log — {selectedTenant.name}
              </h2>
              <p className="font-mono text-xs text-slate-400">{selectedTenant.tenantId}</p>
            </div>
            <button
              type="button"
              onClick={() => setSelectedTenant(null)}
              className="text-xs text-slate-400 hover:text-white"
            >
              Close
            </button>
          </div>
          {loadingActivity ? (
            <LoadingSpinner label="Loading tenant activity..." />
          ) : activity.length === 0 ? (
            <p className="px-5 py-8 text-center text-sm text-slate-400">
              No events recorded for this tenant.
            </p>
          ) : (
            <div className="divide-y divide-slate-800/70">
              {activity.map((evt) => (
                <div
                  key={evt.eventId}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-xs"
                >
                  <div className="flex items-center gap-3">
                    <StatusBadge status={evt.severity} showDot={false} label={evt.eventType} />
                    <span className="text-slate-200">{evt.description}</span>
                  </div>
                  <span className="font-mono text-slate-500">
                    {new Date(evt.timestamp).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
