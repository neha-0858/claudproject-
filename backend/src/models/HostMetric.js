import mongoose from 'mongoose';

const hostMetricSchema = new mongoose.Schema(
  {
    hostId: {
      type: String,
      required: true,
      index: true,
    },
    usedVcpu: {
      type: Number,
      required: true,
    },
    vcpuCapacity: {
      type: Number,
      required: true,
    },
    cpuUtilizationPct: {
      type: Number,
      required: true,
    },
    usedRamGb: {
      type: Number,
      required: true,
    },
    totalRamGb: {
      type: Number,
      required: true,
    },
    ramUtilizationPct: {
      type: Number,
      required: true,
    },
    runningVmCount: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: ['active', 'powered_off', 'maintenance'],
      default: 'active',
    },
    recordedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

hostMetricSchema.index({ hostId: 1, recordedAt: -1 });

export default mongoose.model('HostMetric', hostMetricSchema);
