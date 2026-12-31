import VMEvent from '../models/VMEvent.js';
import VirtualMachine from '../models/VirtualMachine.js';
import BillingRecord from '../models/BillingRecord.js';
import Tenant from '../models/Tenant.js';
import cloudConfig from '../config/cloudConfig.js';
import { generateBillingId } from '../utils/ids.js';

const MS_PER_HOUR = 1000 * 60 * 60;

function roundCurrency(value) {
  return Number(value.toFixed(4));
}

function roundHours(value) {
  return Number(value.toFixed(6));
}

function toMonthKey(date) {
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/**
 * Computes Running intervals strictly from ordered VM lifecycle event timestamps.
 * Rules:
 *   - Only intervals starting at VM_STARTED and ending at VM_STOPPED / VM_TERMINATED
 *     (or `asOf` if still Running) are counted.
 *   - Creation time is NOT billed when a VM is Stopped or never started.
 *   - Live migrations (VM_MIGRATED) preserve Running state without interrupting billing.
 */
export function computeRunningIntervalsFromEvents(events, asOf = new Date()) {
  const sorted = [...events].sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  const intervals = [];
  let activeStart = null;

  for (const evt of sorted) {
    const ts = new Date(evt.timestamp);
    if (evt.eventType === 'VM_STARTED') {
      if (!activeStart) {
        activeStart = ts;
      }
    } else if (evt.eventType === 'VM_STOPPED' || evt.eventType === 'VM_TERMINATED') {
      if (activeStart) {
        const end = ts > activeStart ? ts : activeStart;
        intervals.push({
          start: activeStart,
          end,
          durationHours: (end - activeStart) / MS_PER_HOUR,
          closed: true,
          closeReason: evt.eventType,
        });
        activeStart = null;
      }
    }
  }

  // If VM is currently Running, accrue up to `asOf`
  if (activeStart) {
    const end = asOf > activeStart ? asOf : activeStart;
    intervals.push({
      start: activeStart,
      end,
      durationHours: (end - activeStart) / MS_PER_HOUR,
      closed: false,
      closeReason: null,
    });
  }

  return intervals;
}

/**
 * Calculates CPU, RAM, and total cost for a given running duration using central config rates.
 */
export function calculateCostForHours(vcpu, ramGb, runningHours) {
  const hours = Math.max(0, runningHours);
  const cpuRate = cloudConfig.billing.cpuPerVcpuHour;
  const ramRate = cloudConfig.billing.ramPerGbHour;

  const cpuCost = vcpu * hours * cpuRate;
  const ramCost = ramGb * hours * ramRate;
  const totalCost = cpuCost + ramCost;

  return {
    runningHours: roundHours(hours),
    cpuRate,
    ramRate,
    cpuCost: roundCurrency(cpuCost),
    ramCost: roundCurrency(ramCost),
    totalCost: roundCurrency(totalCost),
    currency: cloudConfig.billing.currency,
  };
}

/**
 * Closes the most recent open Running period by storing a BillingRecord in MongoDB.
 * Called automatically when a Running VM transitions to Stopped or Terminated.
 */
export async function closeBillingPeriodForVm(vm, stopTimestamp, reason) {
  const lastStartEvent = await VMEvent.findOne({
    vmId: vm.vmId,
    eventType: 'VM_STARTED',
  }).sort({ timestamp: -1 });

  const startTime = lastStartEvent ? new Date(lastStartEvent.timestamp) : vm.lastStartedAt || stopTimestamp;
  const endTime = stopTimestamp > startTime ? stopTimestamp : startTime;
  const runningHours = (endTime - startTime) / MS_PER_HOUR;
  const costs = calculateCostForHours(vm.vcpu, vm.ramGb, runningHours);

  const record = await BillingRecord.create({
    billingId: generateBillingId(),
    tenantId: vm.tenantId,
    vmId: vm.vmId,
    vmName: vm.name,
    vcpu: vm.vcpu,
    ramGb: vm.ramGb,
    periodStart: startTime,
    periodEnd: endTime,
    runningHours: costs.runningHours,
    cpuRate: costs.cpuRate,
    ramRate: costs.ramRate,
    cpuCost: costs.cpuCost,
    ramCost: costs.ramCost,
    totalCost: costs.totalCost,
    currency: costs.currency,
    monthKey: toMonthKey(endTime),
    reason,
  });

  return record;
}

/**
 * Computes exact VM-level bill from persistent VMEvent timestamps.
 */
export async function getVmBill(vm, asOf = new Date()) {
  const events = await VMEvent.find({
    vmId: vm.vmId,
    eventType: { $in: ['VM_STARTED', 'VM_STOPPED', 'VM_TERMINATED'] },
  }).sort({ timestamp: 1 });

  const intervals = computeRunningIntervalsFromEvents(events, asOf);
  const totalHours = intervals.reduce((sum, item) => sum + item.durationHours, 0);
  const costs = calculateCostForHours(vm.vcpu, vm.ramGb, totalHours);

  const monthlyBreakdown = {};
  for (const interval of intervals) {
    const month = toMonthKey(interval.end);
    if (!monthlyBreakdown[month]) {
      monthlyBreakdown[month] = { month, runningHours: 0, cpuCost: 0, ramCost: 0, totalCost: 0 };
    }
    const c = calculateCostForHours(vm.vcpu, vm.ramGb, interval.durationHours);
    monthlyBreakdown[month].runningHours = roundHours(monthlyBreakdown[month].runningHours + c.runningHours);
    monthlyBreakdown[month].cpuCost = roundCurrency(monthlyBreakdown[month].cpuCost + c.cpuCost);
    monthlyBreakdown[month].ramCost = roundCurrency(monthlyBreakdown[month].ramCost + c.ramCost);
    monthlyBreakdown[month].totalCost = roundCurrency(monthlyBreakdown[month].totalCost + c.totalCost);
  }

  return {
    vmId: vm.vmId,
    vmName: vm.name,
    tenantId: vm.tenantId,
    osImage: vm.osImage,
    vcpu: vm.vcpu,
    ramGb: vm.ramGb,
    status: vm.status,
    hostId: vm.hostId,
    ...costs,
    intervals: intervals.map((i) => ({
      start: i.start,
      end: i.end,
      runningHours: roundHours(i.durationHours),
      closed: i.closed,
      closeReason: i.closeReason,
    })),
    monthlyBreakdown: Object.values(monthlyBreakdown),
  };
}

/**
 * Computes complete tenant bill strictly from VM lifecycle Running periods.
 */
export async function getTenantBill(tenantId, asOf = new Date()) {
  const tenant = await Tenant.findOne({ tenantId });
  if (!tenant) {
    const err = new Error(`Tenant "${tenantId}" not found.`);
    err.statusCode = 404;
    throw err;
  }

  const vms = await VirtualMachine.find({ tenantId }).sort({ createdAt: -1 });
  const vmBills = await Promise.all(vms.map((vm) => getVmBill(vm, asOf)));

  const totalRunningHours = roundHours(vmBills.reduce((s, b) => s + b.runningHours, 0));
  const cpuCost = roundCurrency(vmBills.reduce((s, b) => s + b.cpuCost, 0));
  const ramCost = roundCurrency(vmBills.reduce((s, b) => s + b.ramCost, 0));
  const totalCost = roundCurrency(cpuCost + ramCost);

  // Aggregate monthly usage chart data across all VMs of this tenant
  const monthMap = {};
  for (const vb of vmBills) {
    for (const m of vb.monthlyBreakdown) {
      if (!monthMap[m.month]) {
        monthMap[m.month] = { month: m.month, runningHours: 0, cpuCost: 0, ramCost: 0, totalCost: 0 };
      }
      monthMap[m.month].runningHours = roundHours(monthMap[m.month].runningHours + m.runningHours);
      monthMap[m.month].cpuCost = roundCurrency(monthMap[m.month].cpuCost + m.cpuCost);
      monthMap[m.month].ramCost = roundCurrency(monthMap[m.month].ramCost + m.ramCost);
      monthMap[m.month].totalCost = roundCurrency(monthMap[m.month].totalCost + m.totalCost);
    }
  }

  const monthlySummary = Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month));

  return {
    tenantId: tenant.tenantId,
    tenantName: tenant.name,
    currency: cloudConfig.billing.currency,
    currencySymbol: cloudConfig.billing.currencySymbol,
    rates: {
      cpuPerVcpuHour: cloudConfig.billing.cpuPerVcpuHour,
      ramPerGbHour: cloudConfig.billing.ramPerGbHour,
    },
    formula: {
      cpu: `vCPU × Running Hours × ₹${cloudConfig.billing.cpuPerVcpuHour}`,
      ram: `RAM (GB) × Running Hours × ₹${cloudConfig.billing.ramPerGbHour}`,
      total: 'CPU Cost + RAM Cost',
    },
    calculatedAt: asOf,
    totalRunningHours,
    cpuCost,
    ramCost,
    totalCost,
    vmCount: vms.length,
    runningVmCount: vms.filter((v) => v.status === cloudConfig.vmStates.RUNNING).length,
    vms: vmBills,
    monthlySummary,
  };
}

/**
 * Computes global (admin) or tenant-scoped billing summary.
 */
export async function getBillingSummary(scopedTenantId = null) {
  const filter = scopedTenantId ? { tenantId: scopedTenantId } : {};
  const tenants = await Tenant.find(filter).sort({ name: 1 });
  const asOf = new Date();

  const tenantBills = await Promise.all(
    tenants.map((t) => getTenantBill(t.tenantId, asOf))
  );

  const totalRunningHours = roundHours(tenantBills.reduce((s, b) => s + b.totalRunningHours, 0));
  const totalCpuCost = roundCurrency(tenantBills.reduce((s, b) => s + b.cpuCost, 0));
  const totalRamCost = roundCurrency(tenantBills.reduce((s, b) => s + b.ramCost, 0));
  const totalBill = roundCurrency(totalCpuCost + totalRamCost);

  const monthMap = {};
  for (const tb of tenantBills) {
    for (const m of tb.monthlySummary) {
      if (!monthMap[m.month]) {
        monthMap[m.month] = { month: m.month, runningHours: 0, cpuCost: 0, ramCost: 0, totalCost: 0 };
      }
      monthMap[m.month].runningHours = roundHours(monthMap[m.month].runningHours + m.runningHours);
      monthMap[m.month].cpuCost = roundCurrency(monthMap[m.month].cpuCost + m.cpuCost);
      monthMap[m.month].ramCost = roundCurrency(monthMap[m.month].ramCost + m.ramCost);
      monthMap[m.month].totalCost = roundCurrency(monthMap[m.month].totalCost + m.totalCost);
    }
  }

  return {
    currency: cloudConfig.billing.currency,
    currencySymbol: cloudConfig.billing.currencySymbol,
    rates: {
      cpuPerVcpuHour: cloudConfig.billing.cpuPerVcpuHour,
      ramPerGbHour: cloudConfig.billing.ramPerGbHour,
    },
    calculatedAt: asOf,
    totalRunningHours,
    totalCpuCost,
    totalRamCost,
    totalBill,
    tenants: tenantBills,
    monthlySummary: Object.values(monthMap).sort((a, b) => a.month.localeCompare(b.month)),
  };
}
