import React, { useEffect, useState, useCallback } from 'react';
import { RefreshCw, ScrollText } from 'lucide-react';
import { api } from '../api/client';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

const EVENT_TYPES = [
  'VM_CREATED',
  'VM_STARTED',
  'VM_STOPPED',
  'VM_TERMINATED',
  'VM_MIGRATED',
  'HOST_ALLOCATED',
  'HOST_REASSIGNED',
  'VM_REQUEST_REJECTED',
  'PLACEMENT_POLICY_CHANGED',
  'HOST_CONSOLIDATION',
  'HOST_POWER_OFF',
  'HOST_POWER_ON',
  'AUTOSCALE_TRIGGERED',
  'TENANT_REGISTERED',
];

export default function EventsPage({ onNotify }) {
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState([]);
  const [eventType, setEventType] = useState('');
  const [vmFilter, setVmFilter] = useState('');

  const loadEvents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getEvents({
        eventType: eventType || undefined,
        vmId: vmFilter.trim() || undefined,
        limit: 150,
      });
      setEvents(res.events || []);
    } catch (err) {
      onNotify?.(err.message || 'Failed to load event logs.', 'error');
    } finally {
      setLoading(false);
    }
  }, [eventType, vmFilter, onNotify]);

  useEffect(() => {
    loadEvents();
  }, [loadEvents]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-white">Event Logs</h1>
          <p className="mt-1 text-sm text-slate-400">
            Persistent audit log of VM lifecycle events, placements, migrations, rejections, and
            policy changes.
          </p>
        </div>
        <button type="button" onClick={loadEvents} className="btn-secondary">
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      <div className="panel flex flex-col gap-3 p-4 sm:flex-row">
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value)}
          className="input-field sm:w-64"
        >
          <option value="">All Event Types</option>
          {EVENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <input
          type="text"
          placeholder="Filter by exact VM ID (e.g., vm-a1b2c3d4)"
          value={vmFilter}
          onChange={(e) => setVmFilter(e.target.value)}
          className="input-field flex-1"
        />
      </div>

      <div className="panel overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Querying event logs..." />
        ) : events.length === 0 ? (
          <div className="px-6 py-14 text-center text-sm text-slate-400">
            <ScrollText className="mx-auto mb-3 h-8 w-8 text-slate-600" />
            No matching events found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="border-b border-slate-800 bg-slate-900/60">
                <tr>
                  <th className="table-th">Event ID</th>
                  <th className="table-th">Timestamp</th>
                  <th className="table-th">Type</th>
                  <th className="table-th">Actor</th>
                  <th className="table-th">VM ID</th>
                  <th className="table-th">Host</th>
                  <th className="table-th">Description</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {events.map((evt) => (
                  <tr key={evt.eventId} className="hover:bg-slate-800/30">
                    <td className="table-td font-mono text-xs text-slate-500">{evt.eventId}</td>
                    <td className="table-td font-mono text-xs text-slate-400">
                      {new Date(evt.timestamp).toLocaleString()}
                    </td>
                    <td className="table-td">
                      <StatusBadge status={evt.severity} showDot={false} label={evt.eventType} />
                    </td>
                    <td className="table-td text-xs text-slate-300">
                      {evt.actorName}{' '}
                      <span className="text-slate-500">({evt.actorType})</span>
                    </td>
                    <td className="table-td font-mono text-xs text-sky-400">
                      {evt.vmId || '—'}
                    </td>
                    <td className="table-td font-mono text-xs text-slate-300">
                      {evt.hostId || '—'}
                    </td>
                    <td className="max-w-lg px-4 py-3 text-xs leading-relaxed text-slate-300">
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
