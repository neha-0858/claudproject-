import crypto from 'crypto';

function shortHex(length = 8) {
  return crypto.randomBytes(Math.ceil(length / 2)).toString('hex').slice(0, length);
}

export function generateVmId() {
  return `vm-${shortHex(8)}`;
}

export function generateEventId() {
  return `evt-${Date.now().toString(36)}-${shortHex(4)}`;
}

export function generateTenantId() {
  return `ten-${shortHex(6)}`;
}

export function generateAsgId() {
  return `asg-${shortHex(6)}`;
}

export function generateBillingId() {
  return `bill-${Date.now().toString(36)}-${shortHex(4)}`;
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
}
