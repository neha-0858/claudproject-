import React, { useEffect, useState, useCallback } from 'react';
import {
  Server,
  Monitor,
  Play,
  Square,
  Users,
  Cpu,
  HardDrive,
  ReceiptIndianRupee,
  RefreshCw,
  PlusSquare,
  ArrowRight,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import StatCard from '../components/StatCard';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function DashboardPage({ onNavigate, onNotify }) {
  const { isAdmin, settings } = useAuth();
  const [loading, setLoading] = useState(true);
  const [hosts, setHosts] = useState([]);
  const [stats, setStats] = useState(null);
  const [vms, setVms] = useState([]);
  const [tenantsCount, setTenantsCount] = useState(0);
  const [billing, setBilling] = useState(null);
  const [events, setEvents] = useState([]);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const promises = [
        api.getHosts(),
        api.getHostStats(),
        api.getVms(),
        api.getBillingSummary(),
        api.getEvents({ limit: 8 }),
      ];
      if (isAdmin) promises.push(api.getTenants());

      const results = await Promise.all(promises);
      setHosts(results[0].hosts || []);
      setStats(results[1].stats || null);
      setVms(results[2].vms || []);
      setBilling(results[3] || null);
      setEvents(results[4].events || []);
      setTenantsCount(isAdmin ? results[5]?.count || 0 : 1);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load dashboard metrics.', 'error');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onNotify]);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  if (loading) return <LoadingSpinner label="Loading cluster telemetry..." />;

  const runningVms = vms.filter((v) => v.status === 'Running').length;
  const stoppedVms = vms.filter((v) => v.status === 'Stopped').length;
  const terminatedVms = vms.filter((v) => v.status === 'Terminated').length;

  const hostChartData = hosts.map((h) => ({
    host: h.hostId,
    cpuPct: h.cpuUtilizationPct ?? Number(((h.usedVcpu / h.vcpuCapacity) * 100).toFixed(1)),
    ramPct: h.ramUtilizationPct ?? Number(((h.usedRamGb / h.totalRamGb) * 100).toFixed(1)),
  }));

  const vmStateData = [
    { name: 'Running', value: runningVms, color: '#10b981' },
    { name: 'Stopped', value: stoppedVms, color: '#f59e0b' },
    { name: 'Terminated', value: terminatedVms, color: '#f43f5e' },
  ].filter((d) => d.value > 0);

  const currencySymbol = settings?.config?.billing?.currencySymbol || '₹';

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">
            Infrastructure Overview
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Real-time cluster telemetry across {stats?.totalHosts ?? 0} physical hosts · Active
            policy:{' '}
            <span className="font-semibold text-sky-400">{settings?.placementPolicy}</span>
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button type="button" onClick={fetchDashboard} className="btn-secondary">
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => onNavigate('create-vm')}
            className="btn-primary"
            id="btn-dash-create-vm"
          >
            <PlusSquare className="h-4 w-4" />
            Provision VM
          </button>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Physical Hosts"
          value={stats?.totalHosts ?? 0}
          subtitle={`${stats?.activeHosts ?? 0} active · ${stats?.poweredOffHosts ?? 0} powered off`}
          icon={Server}
          accent="sky"
        />
        <StatCard
          title="Total VMs"
          value={vms.length}
          subtitle={`${runningVms} running · ${stoppedVms} stopped`}
          icon={Monitor}
          accent="blue"
        />
        <StatCard
          title="Running VMs"
          value={runningVms}
          subtitle={`${stoppedVms} stopped · ${terminatedVms} terminated`}
          icon={Play}
          accent="emerald"
        />
        <StatCard
          title="Stopped VMs"
          value={stoppedVms}
          subtitle="Resources released, host retained"
          icon={Square}
          accent="amber"
        />
        <StatCard
          title={isAdmin ? 'Total Tenants' : 'Workspace Scope'}
          value={isAdmin ? tenantsCount : 'Isolated'}
          subtitle={isAdmin ? 'Active college labs & groups' : 'Your tenant resources only'}
          icon={Users}
          accent="slate"
        />
        <StatCard
          title="CPU Utilization"
          value={`${stats?.cpuUtilizationPct ?? 0}%`}
          subtitle={`${stats?.usedVcpu ?? 0} / ${stats?.totalVcpuCapacity ?? 0} vCPU (${stats?.cpuOvercommitRatio ?? 1.5}x OC)`}
          icon={Cpu}
          accent="sky"
        />
        <StatCard
          title="RAM Utilization"
          value={`${stats?.ramUtilizationPct ?? 0}%`}
          subtitle={`${stats?.usedRamGb ?? 0} / ${stats?.totalRamGb ?? 0} GB (No overcommit)`}
          icon={HardDrive}
          accent="blue"
        />
        <StatCard
          title="Estimated Billing"
          value={`${currencySymbol}${(billing?.totalBill ?? 0).toFixed(2)}`}
          subtitle={`${(billing?.totalRunningHours ?? 0).toFixed(2)} total running hrs`}
          icon={ReceiptIndianRupee}
          accent="emerald"
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="panel xl:col-span-2">
          <div className="panel-header">
            <div>
              <h2 className="text-base font-semibold text-white">
                Host CPU &amp; RAM Utilization (%)
              </h2>
              <p className="text-xs text-slate-400">
                Current allocation across physical compute nodes
              </p>
            </div>
          </div>
          <div className="h-72 p-5">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={hostChartData} barGap={6}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="host" stroke="#94a3b8" fontSize={12} />
                <YAxis stroke="#94a3b8" fontSize={12} domain={[0, 100]} unit="%" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0b1426',
                    border: '1px solid #334155',
                    borderRadius: '0.5rem',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="cpuPct" name="CPU %" fill="#38bdf8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="ramPct" name="RAM %" fill="#3b82f6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="text-base font-semibold text-white">VM Lifecycle Distribution</h2>
              <p className="text-xs text-slate-400">Breakdown by operational state</p>
            </div>
          </div>
          <div className="flex h-72 flex-col items-center justify-center p-5">
            {vmStateData.length === 0 ? (
              <div className="text-center text-sm text-slate-400">
                No virtual machines yet.
                <button
                  type="button"
                  onClick={() => onNavigate('create-vm')}
                  className="mt-2 block text-sky-400 hover:underline"
                >
                  Create your first VM
                </button>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={vmStateData}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="48%"
                    innerRadius={56}
                    outerRadius={86}
                    paddingAngle={4}
                  >
                    {vmStateData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0b1426',
                      border: '1px solid #334155',
                      borderRadius: '0.5rem',
                      fontSize: '12px',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Recent Events */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="text-base font-semibold text-white">Recent Infrastructure Events</h2>
            <p className="text-xs text-slate-400">Persistent audit stream from MongoDB</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('events')}
            className="inline-flex items-center gap-1 text-xs font-medium text-sky-400 hover:text-sky-300"
          >
            View all logs
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        {events.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-slate-400">No events recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-900/50">
                <tr>
                  <th className="table-th">Time</th>
                  <th className="table-th">Event</th>
                  <th className="table-th">Actor</th>
                  <th className="table-th">VM</th>
                  <th className="table-th">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {events.map((evt) => (
                  <tr key={evt.eventId} className="hover:bg-slate-800/30">
                    <td className="table-td font-mono text-xs text-slate-400">
                      {new Date(evt.timestamp).toLocaleString()}
                    </td>
                    <td className="table-td">
                      <StatusBadge status={evt.severity} showDot={false} label={evt.eventType} />
                    </td>
                    <td className="table-td text-xs text-slate-300">{evt.actorName}</td>
                    <td className="table-td font-mono text-xs text-sky-400">
                      {evt.vmId || '—'}
                    </td>
                    <td className="max-w-md truncate px-4 py-3 text-xs text-slate-300">
                      {evt.description}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
