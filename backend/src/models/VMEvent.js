import mongoose from 'mongoose';

const vmEventSchema = new mongoose.Schema(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    actorType: {
      type: String,
      enum: ['admin', 'tenant', 'system'],
      default: 'system',
    },
    actorId: {
      type: String,
      default: 'system',
    },
    actorName: {
      type: String,
      default: 'System',
    },
    tenantId: {
      type: String,
      default: null,
      index: true,
    },
    vmId: {
      type: String,
      default: null,
      index: true,
    },
    hostId: {
      type: String,
      default: null,
      index: true,
    },
    eventType: {
      type: String,
      required: true,
      enum: [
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
      ],
      index: true,
    },
    severity: {
      type: String,
      enum: ['info', 'warning', 'error', 'success'],
      default: 'info',
    },
    description: {
      type: String,
      required: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

vmEventSchema.index({ vmId: 1, timestamp: 1 });
vmEventSchema.index({ tenantId: 1, timestamp: -1 });

export default mongoose.model('VMEvent', vmEventSchema);
