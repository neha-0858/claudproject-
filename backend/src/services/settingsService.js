import SystemSetting from '../models/SystemSetting.js';
import cloudConfig from '../config/cloudConfig.js';
import { recordEvent, actorFromUser } from './eventService.js';

export async function getSystemSettings() {
  let settings = await SystemSetting.findOne({ key: 'global' });
  if (!settings) {
    settings = await SystemSetting.create({
      key: 'global',
      placementPolicy: cloudConfig.placement.defaultPolicy,
      updatedBy: 'system',
    });
  }
  return settings;
}

export async function getActivePlacementPolicy() {
  const settings = await getSystemSettings();
  return settings.placementPolicy;
}

export async function setActivePlacementPolicy(newPolicy, user) {
  if (!cloudConfig.placement.availablePolicies.includes(newPolicy)) {
    const err = new Error(
      `Invalid placement policy "${newPolicy}". Allowed: ${cloudConfig.placement.availablePolicies.join(', ')}.`
    );
    err.statusCode = 400;
    throw err;
  }

  const current = await getSystemSettings();
  const previousPolicy = current.placementPolicy;

  current.placementPolicy = newPolicy;
  current.updatedBy = user?.email || user?.name || 'admin';
  await current.save();

  if (previousPolicy !== newPolicy) {
    await recordEvent({
      ...actorFromUser(user),
      eventType: 'PLACEMENT_POLICY_CHANGED',
      severity: 'info',
      description: `Placement policy changed from ${previousPolicy} to ${newPolicy}.`,
      metadata: { previousPolicy, newPolicy },
    });
  }

  return current;
}
