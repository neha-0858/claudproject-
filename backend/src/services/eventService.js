import VMEvent from '../models/VMEvent.js';
import { generateEventId } from '../utils/ids.js';

export async function recordEvent({
  actorType = 'system',
  actorId = 'system',
  actorName = 'System',
  tenantId = null,
  vmId = null,
  hostId = null,
  eventType,
  severity = 'info',
  description,
  metadata = {},
  timestamp = new Date(),
}) {
  const event = await VMEvent.create({
    eventId: generateEventId(),
    actorType,
    actorId,
    actorName,
    tenantId,
    vmId,
    hostId,
    eventType,
    severity,
    description,
    metadata,
    timestamp,
  });
  return event;
}

export function actorFromUser(user) {
  if (!user) {
    return {
      actorType: 'system',
      actorId: 'system',
      actorName: 'System',
    };
  }
  return {
    actorType: user.role === 'admin' ? 'admin' : 'tenant',
    actorId: user.id || String(user._id || user.email),
    actorName: user.name || user.email || user.role,
  };
}
