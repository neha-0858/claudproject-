import mongoose from 'mongoose';
import cloudConfig from '../config/cloudConfig.js';

const systemSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'global',
    },
    placementPolicy: {
      type: String,
      enum: cloudConfig.placement.availablePolicies,
      default: cloudConfig.placement.defaultPolicy,
    },
    updatedBy: {
      type: String,
      default: 'system',
    },
  },
  { timestamps: true }
);

export default mongoose.model('SystemSetting', systemSettingSchema);
