const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

const TOKEN_KEY = 'nimbuslab_jwt';

export function getStoredToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || localStorage.getItem(TOKEN_KEY) || null;
  } catch {
    return null;
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export class ApiError extends Error {
  constructor(message, status, code = null, details = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiRequest(path, { method = 'GET', body = undefined, headers = {} } = {}) {
  const token = getStoredToken();
  const reqHeaders = {
    'Content-Type': 'application/json',
    ...headers,
  };

  if (token) {
    reqHeaders.Authorization = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    method,
    headers: reqHeaders,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Unexpected non-JSON response from server.' };
  }

  if (!response.ok) {
    const err = new ApiError(
      data?.error || `Request failed with status ${response.status}`,
      response.status,
      data?.code || null,
      data?.details || null
    );
    throw err;
  }

  return data;
}

export const api = {
  health: () => apiRequest('/health'),

  // Auth
  login: (payload) => apiRequest('/api/auth/login', { method: 'POST', body: payload }),
  register: (payload) => apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  me: () => apiRequest('/api/auth/me'),

  // Settings & System Config
  getSettings: () => apiRequest('/api/settings'),
  updatePlacementPolicy: (placementPolicy) =>
    apiRequest('/api/settings/policy', { method: 'PATCH', body: { placementPolicy } }),

  // Hosts & Metrics
  getHosts: () => apiRequest('/api/hosts'),
  getHostStats: () => apiRequest('/api/hosts/stats'),
  getHostMetrics: (limit = 12) => apiRequest(`/api/hosts/metrics?limit=${limit}`),
  captureSnapshot: () => apiRequest('/api/hosts/metrics/snapshot', { method: 'POST' }),
  consolidateHosts: () => apiRequest('/api/hosts/consolidate', { method: 'POST' }),
  setHostPower: (hostId, action) =>
    apiRequest(`/api/hosts/${encodeURIComponent(hostId)}/power`, { method: 'POST', body: { action } }),

  // VMs
  getVms: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest(`/api/vms${suffix}`);
  },
  getVm: (vmId) => apiRequest(`/api/vms/${encodeURIComponent(vmId)}`),
  createVm: (payload) => apiRequest('/api/vms', { method: 'POST', body: payload }),
  updateVm: (vmId, payload) =>
    apiRequest(`/api/vms/${encodeURIComponent(vmId)}`, { method: 'PATCH', body: payload }),
  migrateVm: (vmId, targetHostId) =>
    apiRequest(`/api/vms/${encodeURIComponent(vmId)}/migrate`, {
      method: 'POST',
      body: { targetHostId },
    }),
  terminateVm: (vmId) => apiRequest(`/api/vms/${encodeURIComponent(vmId)}`, { method: 'DELETE' }),

  // Tenants
  getTenants: () => apiRequest('/api/tenants'),
  getTenantBill: (tenantId) => apiRequest(`/api/tenants/${encodeURIComponent(tenantId)}/bill`),
  getTenantActivity: (tenantId) => apiRequest(`/api/tenants/${encodeURIComponent(tenantId)}/activity`),

  // Billing
  getBillingSummary: (tenantId) =>
    apiRequest(tenantId ? `/api/billing/summary?tenantId=${encodeURIComponent(tenantId)}` : '/api/billing/summary'),
  getBillingRecords: (tenantId) =>
    apiRequest(tenantId ? `/api/billing/records?tenantId=${encodeURIComponent(tenantId)}` : '/api/billing/records'),

  // Events
  getEvents: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v) qs.set(k, v);
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest(`/api/events${suffix}`);
  },

  // Auto Scaling (admin)
  getAutoScalingGroups: () => apiRequest('/api/autoscaling'),
  createAutoScalingGroup: (payload) =>
    apiRequest('/api/autoscaling', { method: 'POST', body: payload }),
  updateAutoScalingGroup: (asgId, payload) =>
    apiRequest(`/api/autoscaling/${encodeURIComponent(asgId)}`, { method: 'PATCH', body: payload }),
  deleteAutoScalingGroup: (asgId) =>
    apiRequest(`/api/autoscaling/${encodeURIComponent(asgId)}`, { method: 'DELETE' }),
  evaluateAutoScalingGroup: (asgId) =>
    apiRequest(`/api/autoscaling/${encodeURIComponent(asgId)}/evaluate`, { method: 'POST' }),

  // AI VM Recommendation
  recommendVm: (prompt) => apiRequest('/api/ai/recommend', { method: 'POST', body: { prompt } }),
};
