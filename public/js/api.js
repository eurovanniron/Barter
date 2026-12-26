// Typed Fetch API client with cookie authentication and clean error handling

export class ApiError extends Error {
  constructor(status, message, details = null) {
    super(message || 'Request failed');
    this.status = status;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const init = {
    method: options.method || 'GET',
    credentials: 'same-origin',
    headers,
  };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(options.body);
  }

  const res = await fetch(path, init);
  let data = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    data = await res.json();
  }

  if (!res.ok) {
    throw new ApiError(res.status, data?.error || data?.message || `Error ${res.status}`, data?.details);
  }
  return data;
}

export const api = {
  // Public
  stats: () => request('/api/stats'),
  pulse: () => request('/api/pulse'),

  // Auth
  me: () => request('/api/auth/me'),
  register: (payload) => request('/api/auth/register', { method: 'POST', body: payload }),
  login: (payload) => request('/api/auth/login', { method: 'POST', body: payload }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),
  logoutAll: () => request('/api/auth/logout-all', { method: 'POST' }),
  changePassword: (payload) => request('/api/auth/password', { method: 'PUT', body: payload }),
  deleteAccount: (payload) => request('/api/auth/account', { method: 'DELETE', body: payload }),

  // Users & Matches
  matches: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/users/matches${suffix}`);
  },
  userProfile: (id) => request(`/api/users/${id}`),
  updateProfile: (payload) => request('/api/users/me', { method: 'PUT', body: payload }),

  // Barters
  listBarters: (status = '') => request(status ? `/api/barters?status=${encodeURIComponent(status)}` : '/api/barters'),
  createBarter: (payload) => request('/api/barters', { method: 'POST', body: payload }),
  updateBarter: (id, payload) => request(`/api/barters/${id}`, { method: 'PATCH', body: payload }),

  // Reviews
  createReview: (payload) => request('/api/reviews', { method: 'POST', body: payload }),

  // Teams
  listTeams: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/teams${suffix}`);
  },
  createTeam: (payload) => request('/api/teams', { method: 'POST', body: payload }),
  applyTeam: (teamId, payload) => request(`/api/teams/${teamId}/apply`, { method: 'POST', body: payload }),
  reviewApplication: (teamId, appId, decision) =>
    request(`/api/teams/${teamId}/applications/${appId}`, { method: 'PATCH', body: { decision } }),
  leaveTeam: (teamId) => request(`/api/teams/${teamId}/leave`, { method: 'POST' }),
  updateTeamStatus: (teamId, status) => request(`/api/teams/${teamId}`, { method: 'PATCH', body: { status } }),
  deleteTeam: (teamId) => request(`/api/teams/${teamId}`, { method: 'DELETE' }),

  // Competitions
  listCompetitions: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request(`/api/competitions${suffix}`);
  },
  createCompetition: (payload) => request('/api/competitions', { method: 'POST', body: payload }),
  toggleBookmark: (compId) => request(`/api/competitions/${compId}/bookmark`, { method: 'POST' }),
  deleteCompetition: (compId) => request(`/api/competitions/${compId}`, { method: 'DELETE' }),

  // Chat
  listConversations: () => request('/api/chat/conversations'),
  startConversation: (peerId) => request('/api/chat/conversations', { method: 'POST', body: { peerId } }),
  getMessages: (convId) => request(`/api/chat/conversations/${convId}/messages`),
  sendMessage: (convId, text) => request(`/api/chat/conversations/${convId}/messages`, { method: 'POST', body: { text } }),

  // Notifications
  listNotifications: () => request('/api/notifications'),
  markNotificationRead: (id) => request(`/api/notifications/${id}/read`, { method: 'POST' }),
  markAllNotificationsRead: () => request('/api/notifications/read-all', { method: 'POST' }),

  // Analytics Tracking (keepalive fire-and-forget friendly)
  trackView: (payload) =>
    fetch('/api/track/view', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {}),
  trackDownload: (payload) =>
    fetch('/api/track/download', {
      method: 'POST',
      credentials: 'same-origin',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }).catch(() => {}),

  // Public Client Reviews
  listSiteReviews: (limit = 50) => request(`/api/site-reviews?limit=${encodeURIComponent(limit)}`),
  createSiteReview: (payload) => request('/api/site-reviews', { method: 'POST', body: payload }),

  // Admin Panel
  adminStatus: () => request('/api/admin/auth/status'),
  adminSetup: (payload) => request('/api/admin/auth/setup', { method: 'POST', body: payload }),
  adminLogin: (payload) => request('/api/admin/auth/login', { method: 'POST', body: payload }),
  adminLogout: () => request('/api/admin/auth/logout', { method: 'POST' }),
  adminChangePassword: (payload) => request('/api/admin/auth/password', { method: 'PUT', body: payload }),
  adminUpdateBaseline: (payload) => request('/api/admin/baseline', { method: 'PUT', body: payload }),
  adminOverview: (days = 14) => request(`/api/admin/overview?days=${encodeURIComponent(days)}`),
  adminViews: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
    });
    return request(`/api/admin/views${qs.toString() ? `?${qs.toString()}` : ''}`);
  },
  adminDownloads: (limit = 100) => request(`/api/admin/downloads?limit=${encodeURIComponent(limit)}`),
  adminUsers: (q = '') => request(q ? `/api/admin/users?q=${encodeURIComponent(q)}` : '/api/admin/users'),
  adminIps: (q = '') => request(q ? `/api/admin/ips?q=${encodeURIComponent(q)}` : '/api/admin/ips'),
  adminIpDetail: (ip) => request(`/api/admin/ips/${encodeURIComponent(ip)}`),
  adminReviews: (filter = 'all') => request(`/api/admin/reviews?filter=${encodeURIComponent(filter)}`),
  adminReplyReview: (id, payload) => request(`/api/admin/reviews/${id}/reply`, { method: 'POST', body: payload }),
  adminReviewStatus: (id, status) => request(`/api/admin/reviews/${id}/status`, { method: 'PATCH', body: { status } }),
  adminDeleteReview: (id) => request(`/api/admin/reviews/${id}`, { method: 'DELETE' }),
};
