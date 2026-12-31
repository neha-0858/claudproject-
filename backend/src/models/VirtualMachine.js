import mongoose from 'mongoose';
import cloudConfig from '../config/cloudConfig.js';

const validOsIds = cloudConfig.osImages.map((img) => img.id);

const virtualMachineSchema = new mongoose.Schema(
  {
    vmId: {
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
      maxlength: cloudConfig.vmLimits.maxNameLength,
    },
    tenantId: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },
    ownerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    osImage: {
      type: String,
      required: true,
      enum: validOsIds,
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
    hostId: {
      type: String,
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(cloudConfig.vmStates),
      default: cloudConfig.vmStates.RUNNING,
      index: true,
    },
    placementPolicyUsed: {
      type: String,
      enum: cloudConfig.placement.availablePolicies,
      default: cloudConfig.placement.defaultPolicy,
    },
    privateIp: {
      type: String,
      default: null,
    },
    lastStartedAt: {
      type: Date,
      default: null,
    },
    lastStoppedAt: {
      type: Date,
      default: null,
    },
    terminatedAt: {
      type: Date,
      default: null,
    },
    autoScalingGroupId: {
      type: String,
      default: null,
      index: true,
    },
  },
  { timestamps: true }
);

virtualMachineSchema.index({ tenantId: 1, status: 1 });
virtualMachineSchema.index({ hostId: 1, status: 1 });

export default mongoose.model('VirtualMachine', virtualMachineSchema);
