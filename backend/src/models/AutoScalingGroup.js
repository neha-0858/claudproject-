import mongoose from 'mongoose';
import cloudConfig from '../config/cloudConfig.js';

const validOsIds = cloudConfig.osImages.map((img) => img.id);

const autoScalingGroupSchema = new mongoose.Schema(
  {
    asgId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 80,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
    },
    enabled: {
      type: Boolean,
      default: true,
    },
    cpuThresholdPct: {
      type: Number,
      required: true,
      min: 10,
      max: 99,
      default: 70,
    },
    minVms: {
      type: Number,
      default: 1,
      min: 0,
      max: 20,
    },
    maxVms: {
      type: Number,
      default: 5,
      min: 1,
      max: 20,
    },
    cooldownSeconds: {
      type: Number,
      default: 120,
      min: 10,
      max: 86400,
    },
    template: {
      namePrefix: {
        type: String,
        required: true,
        trim: true,
        maxlength: 32,
      },
      vcpu: {
        type: Number,
        required: true,
        min: cloudConfig.vmLimits.minVcpu,
        max: cloudConfig.vmLimits.maxVcpu,
      },
      ramGb: {
        type: Number,
        required: true,
        min: cloudConfig.vmLimits.minRamGb,
        max: cloudConfig.vmLimits.maxRamGb,
      },
      osImage: {
        type: String,
        required: true,
        enum: validOsIds,
      },
    },
    lastEvaluatedAt: {
      type: Date,
      default: null,
    },
    lastScaleEventAt: {
      type: Date,
      default: null,
    },
    lastScaleReason: {
      type: String,
      default: null,
    },
    totalScaledOut: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

export default mongoose.model('AutoScalingGroup', autoScalingGroupSchema);
