import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc,
  renderStars,
  showToast,
  timeAgo,
  openModal,
  openConfirmModal,
} from '../ui.js';
import { wirePasswordToggles } from './auth.js';

function formatDateTime(str) {
  if (!str) return '—';
  const normalized = str.includes('T') ? str : str.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return str;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function shortDay(dateStr) {
  if (!dateStr) return '';
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return dateStr.slice(5);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    const s = String(val ?? '').replace(/"/g, '""');
    return /[",\r\n]/.test(s) ? `"${s}"` : s;
  };
  const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\r\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function formatLocation(country, city) {
  return [city, country].filter(Boolean).join(', ') || '—';
}

function eventLabel(ev) {
  switch (ev) {
    case 'install': return 'App Installed';
    case 'prompt_accepted': return 'Install Accepted';
    case 'standalone_launch': return 'App Launched';
    case 'manual_confirm': return 'Manual Install';
    case 'modal_open': return 'Download Click';
    default: return ev || 'Event';
  }
}

async function openIpInspectorModal(ip) {
  if (!ip) return;
  openModal({
    title: `IP Activity: ${ip}`,
    size: 'lg',
    bodyHtml: '<div class="loader-wrap"><div class="spinner"></div></div>',
  });

  try {
    const data = await api.adminIpDetail(ip);
    openModal({
      title: `IP Inspector — ${data.ipAddress}`,
      size: 'lg',
      bodyHtml: `
        <div class="kpi-grid" style="margin-bottom:16px">
          <div class="card kpi-card" style="padding:12px">
            <div><div class="kpi-val">${data.views.length}</div><div class="kpi-lbl">Page Views</div></div>
          </div>
          <div class="card kpi-card" style="padding:12px">
            <div><div class="kpi-val">${data.downloads.length}</div><div class="kpi-lbl">App Events</div></div>
          </div>
          <div class="card kpi-card" style="padding:12px">
            <div><div class="kpi-val">${data.users.length}</div><div class="kpi-lbl">Linked Profiles</div></div>
          </div>
          <div class="card kpi-card" style="padding:12px">
            <div><div class="kpi-val">${data.reviews.length}</div><div class="kpi-lbl">Reviews</div></div>
          </div>
        </div>

        ${
          data.users.length
            ? `<div style="margin-bottom:16px">
                 <div class="peer-skill-row-label" style="margin-bottom:6px">Linked Accounts</div>
                 <div class="stack-md">
                   ${data.users
                     .map(
                       (u) => `
                     <div class="card" style="padding:10px 12px;background:var(--bg-surface-2);display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px">
                       <div>
                         <strong>${esc(u.fullName)}</strong>
                         <span style="font-size:0.8rem;color:var(--text-muted)">(${esc(u.email)})</span>
                         ${u.university ? `<div style="font-size:0.76rem;color:var(--text-secondary)">${esc(u.university)}</div>` : ''}
                       </div>
                       <div style="font-size:0.74rem;color:var(--text-muted);text-align:right">
                         <div>Joined: ${esc(formatDateTime(u.createdAt))}</div>
                         <div>Last seen: ${esc(timeAgo(u.lastSeenAt))}</div>
                       </div>
                     </div>`
                     )
                     .join('')}
                 </div>
               </div>`
            : ''
        }

        ${
          data.downloads.length
            ? `<div style="margin-bottom:16px">
                 <div class="peer-skill-row-label" style="margin-bottom:6px">App Download / Install Events (${data.downloads.length})</div>
                 <div class="admin-table-wrap">
                   <table class="admin-table">
                     <thead><tr><th>Time</th><th>Event</th><th>Platform</th><th>Source</th><th>Device</th></tr></thead>
                     <tbody>
                       ${data.downloads
                         .map(
                           (d) => `
                         <tr>
                           <td>${esc(formatDateTime(d.createdAt))}</td>
                           <td><span class="chip ${d.eventType === 'modal_open' ? 'chip-amber' : 'chip-teach'}">${esc(eventLabel(d.eventType))}</span></td>
                           <td>${esc(d.platform)}</td>
                           <td>${esc(d.source || '—')}</td>
                           <td>${esc([d.os, d.browser].filter(Boolean).join(' / ') || '—')}</td>
                         </tr>`
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>
               </div>`
            : ''
        }

        ${
          data.reviews.length
            ? `<div style="margin-bottom:16px">
                 <div class="peer-skill-row-label" style="margin-bottom:6px">Client Reviews (${data.reviews.length})</div>
                 <div class="stack-md">
                   ${data.reviews
                     .map(
                       (r) => `
                     <div class="review-card">
                       <div style="display:flex;justify-content:space-between;gap:8px;margin-bottom:4px">
                         <strong>${esc(r.reviewerName)}</strong>
                         <span>${renderStars(r.rating)}</span>
                       </div>
                       <p style="margin:0;font-size:0.84rem;color:var(--text-secondary)">${esc(r.comment)}</p>
                     </div>`
                     )
                     .join('')}
                 </div>
               </div>`
            : ''
        }

        <div>
          <div class="peer-skill-row-label" style="margin-bottom:6px">Recent Page Views (${data.views.length})</div>
          ${
            data.views.length
              ? `<div class="admin-table-wrap">
                   <table class="admin-table">
                     <thead><tr><th>Time</th><th>Path</th><th>Device</th><th>Location</th><th>User</th></tr></thead>
                     <tbody>
                       ${data.views
                         .slice(0, 40)
                         .map(
                           (v) => `
                         <tr>
                           <td>${esc(formatDateTime(v.createdAt))}</td>
                           <td><code>${esc(v.path)}</code></td>
                           <td>${esc([v.deviceType, v.os, v.browser].filter(Boolean).join(' · '))}</td>
                           <td>${esc(formatLocation(v.country, v.city))}</td>
                           <td>${esc(v.userName || 'Guest')}</td>
                         </tr>`
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
              : '<p class="form-hint">No page views recorded for this IP yet.</p>'
          }
        </div>
      `,
    });
  } catch (err) {
    showToast(err.message || 'Could not load IP details.', 'error');
  }
}

export async function renderAdmin(container, ctx) {
  container.innerHTML = `<div class="container page-shell"><div class="loader-wrap"><div class="spinner"></div></div></div>`;

  let status;
  try {
    status = await api.adminStatus();
  } catch (err) {
    container.innerHTML = `<div class="container page-shell"><div class="empty-state"><h3>Admin panel unavailable</h3><p>${esc(err.message)}</p></div></div>`;
    return;
  }

  if (status.needsSetup) {
    renderAdminSetup(container, ctx, status.defaultEmail);
    return;
  }

  if (!status.authenticated) {
    renderAdminLogin(container, ctx, status.defaultEmail);
    return;
  }

  renderAdminWorkspace(container, ctx, status.admin);
}

function renderAdminSetup(container, ctx, defaultEmail) {
  container.innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="auth-head">
          <div class="brand-mark" style="margin:0 auto 10px;width:46px;height:46px;font-size:1.3rem">${icon('shield')}</div>
          <h1>Setup Barter Admin</h1>
          <p>First-time setup: create your private Admin credentials to access analytics, IP tracking, and client review replies.</p>
        </div>

        <form id="adminSetupForm">
          <div class="form-group">
            <label class="form-label" for="setupAdminEmail">Admin Email</label>
            <input id="setupAdminEmail" type="email" class="form-input" value="${esc(defaultEmail || 'admin@barter.app')}" required />
          </div>

          <div class="form-group">
            <label class="form-label" for="setupAdminPass">Admin Password</label>
            <div class="password-wrap">
              <input id="setupAdminPass" type="password" class="form-input" placeholder="Min 8 characters" minlength="8" maxlength="128" required />
              <button type="button" class="password-toggle" data-toggle-pass="setupAdminPass" aria-label="Show password">${icon('eye')}</button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="setupAdminPass2">Confirm Password</label>
            <div class="password-wrap">
              <input id="setupAdminPass2" type="password" class="form-input" placeholder="Re-enter password" minlength="8" maxlength="128" required />
              <button type="button" class="password-toggle" data-toggle-pass="setupAdminPass2" aria-label="Show password">${icon('eye')}</button>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" id="setupAdminBtn">
            ${icon('lock')} Create Admin Panel Access
          </button>
        </form>
      </div>
    </div>
  `;

  wirePasswordToggles(container);

  container.querySelector('#adminSetupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = container.querySelector('#setupAdminEmail').value.trim();
    const password = container.querySelector('#setupAdminPass').value;
    const confirm = container.querySelector('#setupAdminPass2').value;
    if (password !== confirm) {
      showToast('Passwords do not match.', 'error');
      return;
    }
    const btn = container.querySelector('#setupAdminBtn');
    btn.disabled = true;
    try {
      await api.adminSetup({ email, password });
      showToast('Admin Panel configured!', 'success');
      await renderAdmin(container, ctx);
    } catch (err) {
      showToast(err.message || 'Setup failed.', 'error');
      btn.disabled = false;
    }
  });
}

function renderAdminLogin(container, ctx, defaultEmail) {
  container.innerHTML = `
    <div class="auth-page">
      <div class="auth-card">
        <div class="auth-head">
          <div class="brand-mark" style="margin:0 auto 10px;width:46px;height:46px;font-size:1.3rem">${icon('shield')}</div>
          <h1>Admin Panel Sign In</h1>
          <p>Sign in with your Barter Admin credentials to view analytics, IPs, and reply to client reviews.</p>
        </div>

        <form id="adminLoginForm">
          <div class="form-group">
            <label class="form-label" for="admEmail">Admin Email</label>
            <input id="admEmail" type="email" class="form-input" value="${esc(defaultEmail || '')}" placeholder="admin@barter.app" autocomplete="username" required />
          </div>

          <div class="form-group">
            <label class="form-label" for="admPass">Password</label>
            <div class="password-wrap">
              <input id="admPass" type="password" class="form-input" autocomplete="current-password" required />
              <button type="button" class="password-toggle" data-toggle-pass="admPass" aria-label="Show password">${icon('eye')}</button>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" id="admLoginBtn">
            ${icon('lock')} Enter Admin Panel
          </button>
        </form>

        <div class="auth-foot">
          <a href="/" data-link>← Back to Barter Website</a>
        </div>
      </div>
    </div>
  `;

  wirePasswordToggles(container);

  container.querySelector('#adminLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#admLoginBtn');
    btn.disabled = true;
    try {
      await api.adminLogin({
        email: container.querySelector('#admEmail').value.trim(),
        password: container.querySelector('#admPass').value,
      });
      showToast('Welcome to Barter Admin Panel!', 'success');
      await renderAdmin(container, ctx);
    } catch (err) {
      showToast(err.message || 'Invalid credentials.', 'error');
      btn.disabled = false;
    }
  });
}

function renderAdminWorkspace(container, ctx, adminInfo) {
  const uiState = {
    tab: 'overview',
    overviewDays: 14,
    viewsDays: 'all',
    viewsQuery: '',
    usersQuery: '',
    ipsQuery: '',
    reviewFilter: 'all',
    unansweredCount: 0,
  };

  container.innerHTML = `
    <div class="container page-shell admin-shell">
      <div class="page-head">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <h1 class="page-title">${icon('shield')} Barter Admin Panel</h1>
            <span class="chip chip-teach"><span class="live-dot"></span> Live Analytics</span>
          </div>
          <p class="page-subtitle">Signed in as ${esc(adminInfo?.email || 'Admin')} · Track website views, app installs, profiles, IPs &amp; client reviews</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" class="btn btn-secondary btn-sm" id="adminRefreshBtn">${icon('refresh')} Refresh</button>
          <a class="btn btn-ghost btn-sm" href="/" data-link>${icon('external')} View Site</a>
          <button type="button" class="btn btn-danger btn-sm" id="adminLogoutBtn">${icon('logout')} Sign Out</button>
        </div>
      </div>

      <div class="tabs admin-tabs" id="adminTabBar" style="margin-bottom:20px">
        <button type="button" class="tab-btn active" data-tab="overview">${icon('barChart')} Overview</button>
        <button type="button" class="tab-btn" data-tab="views">${icon('eye')} Views &amp; Daily Log</button>
        <button type="button" class="tab-btn" data-tab="downloads">${icon('download')} App Downloads</button>
        <button type="button" class="tab-btn" data-tab="users">${icon('users')} Profiles</button>
        <button type="button" class="tab-btn" data-tab="ips">${icon('globe')} IP Tracker</button>
        <button type="button" class="tab-btn" data-tab="reviews" id="adminReviewsTabBtn">${icon('star')} Client Reviews</button>
        <button type="button" class="tab-btn" data-tab="settings">${icon('key')} Settings</button>
      </div>

      <div id="adminTabPanel">
        <div class="loader-wrap"><div class="spinner"></div></div>
      </div>
    </div>
  `;

  const panelEl = container.querySelector('#adminTabPanel');

  const updateReviewsBadge = (count) => {
    uiState.unansweredCount = count;
    const btn = container.querySelector('#adminReviewsTabBtn');
    if (btn) {
      btn.innerHTML = `${icon('star')} Client Reviews${count > 0 ? ` <span class="nav-badge">${count}</span>` : ''}`;
    }
  };

  const wireIpButtons = (root) => {
    root.querySelectorAll('[data-inspect-ip]').forEach((el) => {
      el.addEventListener('click', () => openIpInspectorModal(el.dataset.inspectIp));
    });
  };

  const loadTab = async () => {
    panelEl.innerHTML = '<div class="loader-wrap"><div class="spinner"></div></div>';
    try {
      if (uiState.tab === 'overview') await renderOverviewTab(panelEl);
      else if (uiState.tab === 'views') await renderViewsTab(panelEl);
      else if (uiState.tab === 'downloads') await renderDownloadsTab(panelEl);
      else if (uiState.tab === 'users') await renderUsersTab(panelEl);
      else if (uiState.tab === 'ips') await renderIpsTab(panelEl);
      else if (uiState.tab === 'reviews') await renderReviewsTab(panelEl);
      else if (uiState.tab === 'settings') await renderSettingsTab(panelEl);
    } catch (err) {
      if (err.status === 401) {
        showToast('Admin session expired. Please sign in again.', 'info');
        await renderAdmin(container, ctx);
        return;
      }
      panelEl.innerHTML = `<div class="empty-state"><h3>Failed to load data</h3><p>${esc(err.message)}</p></div>`;
    }
  };

  async function renderOverviewTab(root) {
    const data = await api.adminOverview(uiState.overviewDays);
    const k = data.kpis;
    updateReviewsBadge(k.unansweredReviews);

    const maxViews = Math.max(1, ...data.dailySeries.map((d) => d.views));

    root.innerHTML = `
      <div class="admin-kpi-grid">
        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--accent-soft);color:var(--accent)">${icon('eye')}</div>
          <div style="min-width:0">
            <div class="kpi-val">${k.totalViews.toLocaleString()}</div>
            <div class="kpi-lbl">Website Views</div>
            <div class="admin-kpi-sub">Today: ${k.todayViews} · 7d: ${k.weekViews} · 30d: ${k.monthViews}${k.baselineViews ? ` (+${k.baselineViews} prior)` : ''}</div>
          </div>
        </div>

        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--cyan-soft);color:var(--cyan)">${icon('globe')}</div>
          <div style="min-width:0">
            <div class="kpi-val">${k.uniqueIps.toLocaleString()}</div>
            <div class="kpi-lbl">Tracked Unique IPs</div>
            <div class="admin-kpi-sub">${k.uniqueVisitors.toLocaleString()} unique visitors</div>
          </div>
        </div>

        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--sage-soft);color:var(--sage)">${icon('download')}</div>
          <div style="min-width:0">
            <div class="kpi-val">${k.totalDownloads.toLocaleString()}</div>
            <div class="kpi-lbl">App Downloads</div>
            <div class="admin-kpi-sub">Today: ${k.todayInstalls} · ${k.downloadClicks} button clicks</div>
          </div>
        </div>

        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--violet-soft);color:var(--violet)">${icon('users')}</div>
          <div style="min-width:0">
            <div class="kpi-val">${k.totalProfiles.toLocaleString()}</div>
            <div class="kpi-lbl">Profiles Created</div>
            <div class="admin-kpi-sub">Today: ${k.todayProfiles} · 7d: ${k.weekProfiles} · 30d: ${k.monthProfiles}</div>
          </div>
        </div>

        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('star')}</div>
          <div style="min-width:0">
            <div class="kpi-val">${k.totalReviews} ${k.avgRating ? `<span style="font-size:0.9rem;color:var(--amber)">(${k.avgRating}★)</span>` : ''}</div>
            <div class="kpi-lbl">Client Reviews</div>
            <div class="admin-kpi-sub">${k.unansweredReviews} waiting for reply · ${k.repliedReviews} answered</div>
          </div>
        </div>

        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--accent-soft);color:var(--accent)">${icon('repeat')}</div>
          <div style="min-width:0">
            <div class="kpi-val">${k.totalBarters.toLocaleString()}</div>
            <div class="kpi-lbl">Skill Barters</div>
            <div class="admin-kpi-sub">${k.completedBarters} completed swaps</div>
          </div>
        </div>
      </div>

      <section class="card" style="margin-bottom:18px">
        <div class="section-bar" style="flex-wrap:wrap">
          <div>
            <h2>${icon('activity')} Daily Views &amp; Growth (Last ${data.days} Days)</h2>
            <div style="font-size:0.78rem;color:var(--text-muted)">Hover any bar to see exact views, unique IPs, app installs, and signups for that day.</div>
          </div>
          <div class="tabs" id="chartDaysTabs">
            ${[7, 14, 30, 90]
              .map((d) => `<button type="button" class="tab-btn ${data.days === d ? 'active' : ''}" data-days="${d}">${d}d</button>`)
              .join('')}
          </div>
        </div>

        <div class="admin-chart" role="img" aria-label="Daily website views bar chart">
          ${data.dailySeries
            .map((day) => {
              const pct = day.views > 0 ? Math.max(6, Math.round((day.views / maxViews) * 100)) : 2;
              const title = `${day.date}: ${day.views} views, ${day.uniqueIps} unique IPs, ${day.installs} app installs, ${day.signups} new profiles`;
              return `
                <div class="admin-chart-col" title="${esc(title)}">
                  <div class="admin-chart-val">${day.views > 0 ? day.views : ''}</div>
                  <div class="admin-chart-track">
                    <div class="admin-chart-bar ${day.views === 0 ? 'empty' : ''}" style="height:${pct}%"></div>
                  </div>
                  <div class="admin-chart-lbl">${esc(shortDay(day.date))}</div>
                </div>`;
            })
            .join('')}
        </div>
      </section>

      <div class="dash-grid">
        <section class="card">
          <div class="section-bar">
            <h3>Live Recent Visitors &amp; IPs</h3>
            <button type="button" class="btn btn-ghost btn-sm" id="jumpToViewsBtn">View All →</button>
          </div>
          ${
            data.recentViews.length
              ? `<div class="admin-table-wrap">
                   <table class="admin-table">
                     <thead><tr><th>IP Address</th><th>Page</th><th>Device</th><th>User</th><th>Time</th></tr></thead>
                     <tbody>
                       ${data.recentViews
                         .map(
                           (v) => `
                         <tr>
                           <td><button type="button" class="ip-chip" data-inspect-ip="${esc(v.ipAddress)}">${esc(v.ipAddress)}</button></td>
                           <td><code>${esc(v.path)}</code></td>
                           <td>${esc([v.os, v.browser].filter(Boolean).join(' / ') || v.deviceType)}</td>
                           <td>${esc(v.userName || 'Guest')}</td>
                           <td>${esc(timeAgo(v.createdAt))}</td>
                         </tr>`
                         )
                         .join('')}
                     </tbody>
                   </table>
                 </div>`
              : '<p class="form-hint" style="margin:0">No page views tracked yet. Visit any page on Barter and refresh!</p>'
          }
        </section>

        <div class="stack-lg">
          <section class="card">
            <div class="section-bar"><h3>Top Pages</h3></div>
            ${
              data.topPaths.length
                ? `<div class="stack-md">
                     ${data.topPaths
                       .slice(0, 6)
                       .map(
                         (p) => `
                       <div class="ledger-row" style="padding:7px 0">
                         <code>${esc(p.path)}</code>
                         <span style="font-size:0.82rem;font-weight:700">${p.views} views <span style="color:var(--text-muted);font-weight:500">(${p.uniqueIps} IPs)</span></span>
                       </div>`
                       )
                       .join('')}
                   </div>`
                : '<p class="form-hint" style="margin:0">No path data yet.</p>'
            }
          </section>

          <section class="card">
            <div class="section-bar"><h3>Devices &amp; App Platforms</h3></div>
            <div style="margin-bottom:12px">
              <div class="peer-skill-row-label">Website Traffic Devices</div>
              <div class="chips">
                ${
                  data.deviceBreakdown.length
                    ? data.deviceBreakdown.map((d) => `<span class="chip">${esc(d.device)}: <strong>${d.count}</strong></span>`).join('')
                    : '<span class="form-hint">No traffic yet</span>'
                }
              </div>
            </div>
            <div>
              <div class="peer-skill-row-label">Confirmed App Installs by Platform</div>
              <div class="chips">
                ${
                  data.platformBreakdown.length
                    ? data.platformBreakdown.map((p) => `<span class="chip chip-teach">${esc(p.platform)}: <strong>${p.count}</strong></span>`).join('')
                    : '<span class="form-hint">No installs yet</span>'
                }
              </div>
            </div>
          </section>
        </div>
      </div>
    `;

    root.querySelectorAll('#chartDaysTabs [data-days]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.overviewDays = Number(btn.dataset.days);
        loadTab();
      });
    });

    root.querySelector('#jumpToViewsBtn')?.addEventListener('click', () => switchTab('views'));
    wireIpButtons(root);
  }

  async function renderViewsTab(root) {
    const data = await api.adminViews({ days: uiState.viewsDays, q: uiState.viewsQuery, limit: 150 });

    root.innerHTML = `
      <div class="filter-bar">
        <div class="tabs" id="viewsDaysFilter">
          ${[
            ['all', 'All Time'],
            ['today', 'Today'],
            ['7', 'Last 7d'],
            ['30', 'Last 30d'],
          ]
            .map(([val, lbl]) => `<button type="button" class="tab-btn ${uiState.viewsDays === val ? 'active' : ''}" data-vdays="${val}">${lbl}</button>`)
            .join('')}
        </div>
        <form class="search-box" id="viewsSearchForm">
          ${icon('search')}
          <input type="search" class="form-input" id="viewsSearchInput" value="${esc(uiState.viewsQuery)}" placeholder="Filter by IP, path, browser, or user..." />
        </form>
        <button type="button" class="btn btn-secondary btn-sm" id="exportViewsCsvBtn">${icon('download')} Export CSV</button>
      </div>

      <section class="card" style="margin-bottom:18px">
        <div class="section-bar">
          <h3>Day-by-Day Views History (${data.daily.length} days)</h3>
          <span class="chip chip-amber">${data.total} matching views</span>
        </div>
        ${
          data.daily.length
            ? `<div class="admin-table-wrap">
                 <table class="admin-table">
                   <thead><tr><th>Date (UTC)</th><th>Total Views</th><th>Unique Visitors</th><th>Unique IPs</th></tr></thead>
                   <tbody>
                     ${data.daily
                       .map(
                         (d) => `
                       <tr>
                         <td><strong>${esc(d.date)}</strong></td>
                         <td>${d.views}</td>
                         <td>${d.uniqueVisitors}</td>
                         <td>${d.uniqueIps}</td>
                       </tr>`
                       )
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : '<p class="form-hint" style="margin:0">No view history recorded for this filter yet.</p>'
        }
      </section>

      <section class="card">
        <div class="section-bar">
          <h3>Detailed Page Views Log (Latest ${data.views.length})</h3>
        </div>
        ${
          data.views.length
            ? `<div class="admin-table-wrap">
                 <table class="admin-table">
                   <thead><tr><th>Time</th><th>IP Address</th><th>Path</th><th>User</th><th>Device / Browser</th><th>Location</th></tr></thead>
                   <tbody>
                     ${data.views
                       .map(
                         (v) => `
                       <tr>
                         <td>${esc(formatDateTime(v.createdAt))}</td>
                         <td><button type="button" class="ip-chip" data-inspect-ip="${esc(v.ipAddress)}">${esc(v.ipAddress)}</button></td>
                         <td><code>${esc(v.path)}</code></td>
                         <td>${esc(v.userName || 'Guest')}</td>
                         <td>${esc([v.deviceType, v.os, v.browser].filter(Boolean).join(' · '))}</td>
                         <td>${esc(formatLocation(v.country, v.city))}</td>
                       </tr>`
                       )
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : '<p class="form-hint" style="margin:0">No page views found.</p>'
        }
      </section>
    `;

    root.querySelectorAll('#viewsDaysFilter [data-vdays]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.viewsDays = btn.dataset.vdays;
        loadTab();
      });
    });

    root.querySelector('#viewsSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      uiState.viewsQuery = root.querySelector('#viewsSearchInput').value.trim();
      loadTab();
    });

    root.querySelector('#exportViewsCsvBtn').addEventListener('click', () => {
      downloadCsv(
        'barter-views.csv',
        ['Time', 'IP Address', 'Path', 'User', 'Device', 'OS', 'Browser', 'Country', 'City', 'Referrer'],
        data.views.map((v) => [v.createdAt, v.ipAddress, v.path, v.userName || 'Guest', v.deviceType, v.os, v.browser, v.country, v.city, v.referrer])
      );
    });

    wireIpButtons(root);
  }

  async function renderDownloadsTab(root) {
    const data = await api.adminDownloads(150);
    const s = data.summary;

    root.innerHTML = `
      <div class="kpi-grid" style="margin-bottom:18px">
        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--sage-soft);color:var(--sage)">${icon('download')}</div>
          <div><div class="kpi-val">${s.confirmedInstalls}</div><div class="kpi-lbl">Confirmed Installs</div></div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('smartphone')}</div>
          <div><div class="kpi-val">${s.downloadClicks}</div><div class="kpi-lbl">Download Clicks</div></div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--cyan-soft);color:var(--cyan)">${icon('globe')}</div>
          <div><div class="kpi-val">${s.uniqueIps}</div><div class="kpi-lbl">Unique IPs</div></div>
        </div>
        <div class="card kpi-card">
          <div class="kpi-icon" style="background:var(--accent-soft);color:var(--accent)">${icon('activity')}</div>
          <div><div class="kpi-val">${s.totalEvents}</div><div class="kpi-lbl">Total App Events</div></div>
        </div>
      </div>

      ${
        data.platforms.length
          ? `<div class="card" style="margin-bottom:18px;padding:14px 18px">
               <div class="peer-skill-row-label" style="margin-bottom:8px">Platform Breakdown</div>
               <div class="chips">
                 ${data.platforms
                   .map((p) => `<span class="chip chip-teach">${esc(p.platform)}: <strong>${p.installs}</strong> installs (${p.total} events)</span>`)
                   .join('')}
               </div>
             </div>`
          : ''
      }

      <section class="card">
        <div class="section-bar">
          <h3>App Download &amp; Install Log (${data.downloads.length})</h3>
          <button type="button" class="btn btn-secondary btn-sm" id="exportDlCsvBtn">${icon('download')} Export CSV</button>
        </div>
        ${
          data.downloads.length
            ? `<div class="admin-table-wrap">
                 <table class="admin-table">
                   <thead><tr><th>Time</th><th>IP Address</th><th>Event</th><th>Platform</th><th>Source</th><th>User</th><th>Device</th></tr></thead>
                   <tbody>
                     ${data.downloads
                       .map(
                         (d) => `
                       <tr>
                         <td>${esc(formatDateTime(d.createdAt))}</td>
                         <td><button type="button" class="ip-chip" data-inspect-ip="${esc(d.ipAddress)}">${esc(d.ipAddress)}</button></td>
                         <td><span class="chip ${d.eventType === 'modal_open' ? 'chip-amber' : 'chip-teach'}">${esc(eventLabel(d.eventType))}</span></td>
                         <td>${esc(d.platform)}</td>
                         <td>${esc(d.source || 'web')}</td>
                         <td>${esc(d.userName || 'Guest')}</td>
                         <td>${esc([d.os, d.browser].filter(Boolean).join(' / ') || '—')}</td>
                       </tr>`
                       )
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : '<p class="form-hint" style="margin:0">No app downloads tracked yet.</p>'
        }
      </section>
    `;

    root.querySelector('#exportDlCsvBtn').addEventListener('click', () => {
      downloadCsv(
        'barter-app-downloads.csv',
        ['Time', 'IP Address', 'Event', 'Platform', 'Source', 'User', 'OS', 'Browser', 'Country', 'City'],
        data.downloads.map((d) => [d.createdAt, d.ipAddress, d.eventType, d.platform, d.source, d.userName || 'Guest', d.os, d.browser, d.country, d.city])
      );
    });

    wireIpButtons(root);
  }

  async function renderUsersTab(root) {
    const data = await api.adminUsers(uiState.usersQuery);

    root.innerHTML = `
      <div class="filter-bar">
        <form class="search-box" id="usersSearchForm">
          ${icon('search')}
          <input type="search" class="form-input" id="usersSearchInput" value="${esc(uiState.usersQuery)}" placeholder="Search profiles by name, email, university, or IP..." />
        </form>
        <span class="chip chip-teach">${data.total} profiles</span>
        <button type="button" class="btn btn-secondary btn-sm" id="exportUsersCsvBtn">${icon('download')} Export CSV</button>
      </div>

      <section class="card">
        <div class="section-bar">
          <h3>Created Profiles (${data.users.length})</h3>
        </div>
        ${
          data.users.length
            ? `<div class="admin-table-wrap">
                 <table class="admin-table">
                   <thead><tr><th>Profile</th><th>University / Dept</th><th>Skills</th><th>Credits</th><th>Signup IP</th><th>Last IP</th><th>Joined</th></tr></thead>
                   <tbody>
                     ${data.users
                       .map(
                         (u) => `
                       <tr>
                         <td>
                           <strong>${esc(u.fullName)}</strong>
                           <div style="font-size:0.76rem;color:var(--text-muted)">${esc(u.email)}</div>
                         </td>
                         <td>${esc([u.department, u.university].filter(Boolean).join(' · ') || '—')}</td>
                         <td><span class="chip chip-teach">${u.teachSkills.length} teach</span> <span class="chip chip-learn">${u.learnSkills.length} learn</span></td>
                         <td><strong>${u.credits} cr</strong></td>
                         <td>${u.signupIp ? `<button type="button" class="ip-chip" data-inspect-ip="${esc(u.signupIp)}">${esc(u.signupIp)}</button>` : '—'}</td>
                         <td>${u.lastIp ? `<button type="button" class="ip-chip" data-inspect-ip="${esc(u.lastIp)}">${esc(u.lastIp)}</button>` : '—'}</td>
                         <td>
                           <div>${esc(formatDateTime(u.createdAt))}</div>
                           <div style="font-size:0.72rem;color:var(--text-muted)">Seen ${esc(timeAgo(u.lastSeenAt))}</div>
                         </td>
                       </tr>`
                       )
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : '<p class="form-hint" style="margin:0">No profiles created yet.</p>'
        }
      </section>
    `;

    root.querySelector('#usersSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      uiState.usersQuery = root.querySelector('#usersSearchInput').value.trim();
      loadTab();
    });

    root.querySelector('#exportUsersCsvBtn').addEventListener('click', () => {
      downloadCsv(
        'barter-profiles.csv',
        ['ID', 'Full Name', 'Email', 'University', 'Department', 'Credits', 'Signup IP', 'Last IP', 'Created At', 'Last Seen'],
        data.users.map((u) => [u.id, u.fullName, u.email, u.university, u.department, u.credits, u.signupIp, u.lastIp, u.createdAt, u.lastSeenAt])
      );
    });

    wireIpButtons(root);
  }

  async function renderIpsTab(root) {
    const data = await api.adminIps(uiState.ipsQuery);

    root.innerHTML = `
      <div class="filter-bar">
        <form class="search-box" id="ipsSearchForm">
          ${icon('search')}
          <input type="search" class="form-input" id="ipsSearchInput" value="${esc(uiState.ipsQuery)}" placeholder="Search IP address, country, device, or linked user..." />
        </form>
        <span class="chip chip-teach">${data.totalIps} unique IPs</span>
        <button type="button" class="btn btn-secondary btn-sm" id="exportIpsCsvBtn">${icon('download')} Export CSV</button>
      </div>

      <section class="card">
        <div class="section-bar">
          <h3>IP Address Tracker (All Visitors, Downloads, Profiles &amp; Reviews)</h3>
        </div>
        ${
          data.ips.length
            ? `<div class="admin-table-wrap">
                 <table class="admin-table">
                   <thead><tr><th>IP Address</th><th>Location</th><th>Device / Browser</th><th>Linked Profiles</th><th>Views</th><th>Installs</th><th>Last Seen</th><th></th></tr></thead>
                   <tbody>
                     ${data.ips
                       .map(
                         (ip) => `
                       <tr>
                         <td><button type="button" class="ip-chip" data-inspect-ip="${esc(ip.ipAddress)}">${esc(ip.ipAddress)}</button></td>
                         <td>${esc(formatLocation(ip.country, ip.city))}</td>
                         <td>${esc([ip.deviceType, ip.os, ip.browser].filter(Boolean).join(' · ') || '—')}</td>
                         <td>
                           ${
                             ip.users.length
                               ? ip.users.map((u) => `<div style="font-size:0.8rem"><strong>${esc(u.fullName)}</strong></div>`).join('')
                               : '<span style="color:var(--text-muted);font-size:0.8rem">Guest</span>'
                           }
                         </td>
                         <td><strong>${ip.views}</strong></td>
                         <td>${ip.installs > 0 ? `<span class="chip chip-teach">${ip.installs}</span>` : ip.downloadEvents > 0 ? `<span class="chip chip-amber">${ip.downloadEvents} clk</span>` : '0'}</td>
                         <td>
                           <div>${esc(timeAgo(ip.lastSeen))}</div>
                           <div style="font-size:0.72rem;color:var(--text-muted)">First: ${esc(formatDateTime(ip.firstSeen))}</div>
                         </td>
                         <td><button type="button" class="btn btn-secondary btn-sm" data-inspect-ip="${esc(ip.ipAddress)}">Inspect</button></td>
                       </tr>`
                       )
                       .join('')}
                   </tbody>
                 </table>
               </div>`
            : '<p class="form-hint" style="margin:0">No IP activity tracked yet.</p>'
        }
      </section>
    `;

    root.querySelector('#ipsSearchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      uiState.ipsQuery = root.querySelector('#ipsSearchInput').value.trim();
      loadTab();
    });

    root.querySelector('#exportIpsCsvBtn').addEventListener('click', () => {
      downloadCsv(
        'barter-ip-tracker.csv',
        ['IP Address', 'Country', 'City', 'Device', 'OS', 'Browser', 'Linked Users', 'Views', 'Installs', 'Reviews', 'First Seen', 'Last Seen'],
        data.ips.map((ip) => [
          ip.ipAddress,
          ip.country,
          ip.city,
          ip.deviceType,
          ip.os,
          ip.browser,
          ip.users.map((u) => `${u.fullName} <${u.email}>`).join('; '),
          ip.views,
          ip.installs,
          ip.reviews,
          ip.firstSeen,
          ip.lastSeen,
        ])
      );
    });

    wireIpButtons(root);
  }

  async function renderReviewsTab(root) {
    const data = await api.adminReviews(uiState.reviewFilter);
    const c = data.counts;
    updateReviewsBadge(c.unanswered);

    root.innerHTML = `
      <div class="filter-bar">
        <div class="tabs" id="adminReviewFilterTabs">
          <button type="button" class="tab-btn ${uiState.reviewFilter === 'all' ? 'active' : ''}" data-rfilter="all">All (${c.total})</button>
          <button type="button" class="tab-btn ${uiState.reviewFilter === 'unanswered' ? 'active' : ''}" data-rfilter="unanswered">Unanswered (${c.unanswered})</button>
          <button type="button" class="tab-btn ${uiState.reviewFilter === 'replied' ? 'active' : ''}" data-rfilter="replied">Replied (${c.replied})</button>
          <button type="button" class="tab-btn ${uiState.reviewFilter === 'hidden' ? 'active' : ''}" data-rfilter="hidden">Hidden (${c.hidden})</button>
        </div>
        <a class="btn btn-ghost btn-sm" href="/reviews" data-link>${icon('external')} Public Reviews Page</a>
      </div>

      ${
        data.reviews.length
          ? `<div class="stack-md">
               ${data.reviews
                 .map(
                   (r) => `
                 <article class="card admin-review-item">
                   <div class="client-review-head">
                     <div>
                       <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                         <strong style="font-size:0.98rem">${esc(r.reviewerName)}</strong>
                         ${renderStars(r.rating)}
                         <span class="status-pill ${r.status === 'published' ? 'status-completed' : 'status-closed'}">${esc(r.status)}</span>
                         ${r.adminReply ? '<span class="chip chip-teach">Replied</span>' : '<span class="chip chip-amber">Needs Reply</span>'}
                       </div>
                       <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px">
                         ${esc([r.reviewerRole, r.reviewerEmail].filter(Boolean).join(' · ') || 'Guest Client')} · ${esc(formatDateTime(r.createdAt))}
                         ${r.ipAddress ? ` · IP: <button type="button" class="ip-chip" data-inspect-ip="${esc(r.ipAddress)}">${esc(r.ipAddress)}</button>` : ''}
                       </div>
                     </div>

                     <div style="display:flex;gap:6px;flex-wrap:wrap">
                       <button type="button" class="btn btn-ghost btn-sm" data-toggle-status="${r.id}" data-next-status="${r.status === 'published' ? 'hidden' : 'published'}">
                         ${r.status === 'published' ? `${icon('eyeOff')} Hide` : `${icon('eye')} Publish`}
                       </button>
                       <button type="button" class="btn btn-danger btn-sm" data-delete-review="${r.id}">${icon('trash')}</button>
                     </div>
                   </div>

                   <p style="margin:10px 0 12px;font-size:0.92rem;color:var(--text-primary)">${esc(r.comment)}</p>

                   <form class="admin-reply-form" data-reply-form="${r.id}">
                     <label class="form-label" for="replyInput-${r.id}" style="margin-bottom:4px">
                       ${icon('reply')} ${r.adminReply ? `Admin Reply (last answered ${esc(timeAgo(r.adminRepliedAt))})` : 'Write Admin Reply (published publicly under this review)'}
                     </label>
                     <div style="display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap">
                       <textarea id="replyInput-${r.id}" class="form-textarea" rows="2" style="flex:1;min-width:240px;min-height:66px" placeholder="Write your official Barter Admin response..." required minlength="2" maxlength="1000">${esc(r.adminReply)}</textarea>
                       <button type="submit" class="btn btn-primary btn-sm" style="align-self:flex-end">
                         ${icon('send')} ${r.adminReply ? 'Update Reply' : 'Send Reply'}
                       </button>
                     </div>
                   </form>
                 </article>`
                 )
                 .join('')}
             </div>`
          : `<div class="empty-state">
               <div class="empty-state-icon">${icon('star')}</div>
               <h3>No Reviews in This Filter</h3>
               <p>When clients submit reviews on the website, they appear right here so you can answer them.</p>
             </div>`
      }
    `;

    root.querySelectorAll('#adminReviewFilterTabs [data-rfilter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        uiState.reviewFilter = btn.dataset.rfilter;
        loadTab();
      });
    });

    root.querySelectorAll('[data-reply-form]').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const id = Number(form.dataset.replyForm);
        const reply = form.querySelector('textarea').value.trim();
        const btn = form.querySelector('button[type="submit"]');
        btn.disabled = true;
        try {
          await api.adminReplyReview(id, { reply });
          showToast('Admin reply published!', 'success');
          await loadTab();
        } catch (err) {
          showToast(err.message || 'Could not save reply.', 'error');
          btn.disabled = false;
        }
      });
    });

    root.querySelectorAll('[data-toggle-status]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await api.adminReviewStatus(Number(btn.dataset.toggleStatus), btn.dataset.nextStatus);
          showToast(`Review marked as ${btn.dataset.nextStatus}.`, 'success');
          await loadTab();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });

    root.querySelectorAll('[data-delete-review]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.dataset.deleteReview);
        openConfirmModal({
          title: 'Delete Client Review?',
          message: 'This permanently deletes this review and any admin reply attached to it.',
          confirmLabel: 'Delete Review',
          danger: true,
          onConfirm: async () => {
            await api.adminDeleteReview(id);
            showToast('Review deleted.', 'info');
            await loadTab();
          },
        });
      });
    });

    wireIpButtons(root);
  }

  async function renderSettingsTab(root) {
    const overview = await api.adminOverview(7);
    const b = overview.baseline || { views: 0, downloads: 0, note: '' };

    root.innerHTML = `
      <div class="dash-grid">
        <form class="card" id="baselineForm">
          <div class="section-bar">
            <h2>${icon('barChart')} Historical Baseline (Prior Days)</h2>
          </div>
          <p style="margin:0 0 14px;font-size:0.86rem;color:var(--text-secondary)">
            If you had views or app downloads in the past days before deploying this tracker (e.g., from Vercel/Render analytics), enter them here so your all-time totals include them.
          </p>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="baseViews">Prior Website Views</label>
              <input id="baseViews" type="number" min="0" class="form-input" value="${b.views}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="baseDownloads">Prior App Downloads</label>
              <input id="baseDownloads" type="number" min="0" class="form-input" value="${b.downloads}" required />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="baseNote">Note (Optional)</label>
            <input id="baseNote" class="form-input" value="${esc(b.note)}" placeholder="e.g. Imported from Render/Vercel logs prior to launch" maxlength="200" />
          </div>

          <button type="submit" class="btn btn-primary btn-sm" id="saveBaseBtn">${icon('check')} Save Baseline</button>
        </form>

        <form class="card" id="adminPassForm">
          <div class="section-bar">
            <h2>${icon('key')} Change Admin Credentials</h2>
          </div>

          <div class="form-group">
            <label class="form-label" for="newAdminEmail">Admin Email</label>
            <input id="newAdminEmail" type="email" class="form-input" value="${esc(adminInfo?.email || '')}" required />
          </div>

          <div class="form-group">
            <label class="form-label" for="curAdminPass">Current Admin Password</label>
            <div class="password-wrap">
              <input id="curAdminPass" type="password" class="form-input" required />
              <button type="button" class="password-toggle" data-toggle-pass="curAdminPass" aria-label="Show password">${icon('eye')}</button>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="newAdminPass">New Admin Password</label>
            <div class="password-wrap">
              <input id="newAdminPass" type="password" class="form-input" minlength="8" maxlength="128" placeholder="Min 8 characters" required />
              <button type="button" class="password-toggle" data-toggle-pass="newAdminPass" aria-label="Show password">${icon('eye')}</button>
            </div>
          </div>

          <button type="submit" class="btn btn-secondary btn-sm" id="saveAdminPassBtn">${icon('lock')} Update Admin Password</button>
        </form>
      </div>
    `;

    wirePasswordToggles(root);

    root.querySelector('#baselineForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = root.querySelector('#saveBaseBtn');
      btn.disabled = true;
      try {
        await api.adminUpdateBaseline({
          views: Number(root.querySelector('#baseViews').value || 0),
          downloads: Number(root.querySelector('#baseDownloads').value || 0),
          note: root.querySelector('#baseNote').value.trim(),
        });
        showToast('Historical baseline saved!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });

    root.querySelector('#adminPassForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = root.querySelector('#saveAdminPassBtn');
      btn.disabled = true;
      try {
        const res = await api.adminChangePassword({
          email: root.querySelector('#newAdminEmail').value.trim(),
          currentPassword: root.querySelector('#curAdminPass').value,
          newPassword: root.querySelector('#newAdminPass').value,
        });
        if (res.admin?.email && adminInfo) adminInfo.email = res.admin.email;
        root.querySelector('#curAdminPass').value = '';
        root.querySelector('#newAdminPass').value = '';
        showToast(res.message || 'Admin password updated!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  }

  function switchTab(tabName) {
    uiState.tab = tabName;
    container.querySelectorAll('#adminTabBar .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });
    loadTab();
  }

  container.querySelectorAll('#adminTabBar .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  container.querySelector('#adminRefreshBtn').addEventListener('click', () => loadTab());

  container.querySelector('#adminLogoutBtn').addEventListener('click', async () => {
    await api.adminLogout().catch(() => {});
    showToast('Signed out from Admin Panel.', 'info');
    await renderAdmin(container, ctx);
  });

  loadTab();
}
