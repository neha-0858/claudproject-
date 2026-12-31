import mongoose from 'mongoose';
import cloudConfig from '../config/cloudConfig.js';

const hostSchema = new mongoose.Schema(
  {
    hostId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    rack: {
      type: String,
      default: 'Rack-A',
    },
    physicalCores: {
      type: Number,
      required: true,
      default: cloudConfig.cluster.cpuCoresPerHost,
    },
    cpuOvercommitRatio: {
      type: Number,
      required: true,
      default: cloudConfig.cluster.cpuOvercommitRatio,
    },
    vcpuCapacity: {
      type: Number,
      required: true,
      default: cloudConfig.cluster.vcpuCapacityPerHost,
    },
    totalRamGb: {
      type: Number,
      required: true,
      default: cloudConfig.cluster.ramGbPerHost,
    },
    allowRamOvercommit: {
      type: Boolean,
      default: cloudConfig.cluster.allowRamOvercommit,
    },
    usedVcpu: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    usedRamGb: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    runningVmCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['active', 'powered_off', 'maintenance'],
      default: 'active',
      index: true,
    },
    lastPowerChangeAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

hostSchema.virtual('freeVcpu').get(function freeVcpu() {
  return Math.max(0, this.vcpuCapacity - this.usedVcpu);
});

hostSchema.virtual('freeRamGb').get(function freeRamGb() {
  return Math.max(0, this.totalRamGb - this.usedRamGb);
});

hostSchema.virtual('cpuUtilizationPct').get(function cpuUtilizationPct() {
  if (!this.vcpuCapacity) return 0;
  return Number(((this.usedVcpu / this.vcpuCapacity) * 100).toFixed(1));
});

hostSchema.virtual('ramUtilizationPct').get(function ramUtilizationPct() {
  if (!this.totalRamGb) return 0;
  return Number(((this.usedRamGb / this.totalRamGb) * 100).toFixed(1));
});

hostSchema.set('toJSON', { virtuals: true });
hostSchema.set('toObject', { virtuals: true });

export default mongoose.model('Host', hostSchema);
