import mongoose from 'mongoose';
import cloudConfig from '../config/cloudConfig.js';

const billingRecordSchema = new mongoose.Schema(
  {
    billingId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    vmId: {
      type: String,
      required: true,
      index: true,
    },
    vmName: {
      type: String,
      required: true,
    },
    vcpu: {
      type: Number,
      required: true,
    },
    ramGb: {
      type: Number,
      required: true,
    },
    periodStart: {
      type: Date,
      required: true,
    },
    periodEnd: {
      type: Date,
      required: true,
    },
    runningHours: {
      type: Number,
      required: true,
      min: 0,
    },
    cpuRate: {
      type: Number,
      default: cloudConfig.billing.cpuPerVcpuHour,
    },
    ramRate: {
      type: Number,
      default: cloudConfig.billing.ramPerGbHour,
    },
    cpuCost: {
      type: Number,
      required: true,
      min: 0,
    },
    ramCost: {
      type: Number,
      required: true,
      min: 0,
    },
    totalCost: {
      type: Number,
      required: true,
      min: 0,
    },
    currency: {
      type: String,
      default: cloudConfig.billing.currency,
    },
    monthKey: {
      type: String, // e.g., "2026-12"
      required: true,
      index: true,
    },
    reason: {
      type: String,
      enum: ['VM_STOPPED', 'VM_TERMINATED'],
      required: true,
    },
  },
  { timestamps: true }
);

billingRecordSchema.index({ tenantId: 1, monthKey: 1 });

export default mongoose.model('BillingRecord', billingRecordSchema);
