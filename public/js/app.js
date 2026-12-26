import { api } from './api.js';
import { icon } from './icons.js';
import { esc, renderAvatar, showToast, timeAgo, formatDate, openInstallAppModal } from './ui.js';
import { DEFAULT_THEME_ID, getThemeMeta } from './themes.js';
import { renderLanding } from './views/landing.js';
import { renderLogin, renderRegister } from './views/auth.js';
import { renderDashboard } from './views/dashboard.js';
import { renderExplore } from './views/explore.js';
import { renderBarters } from './views/barters.js';
import { renderTeams } from './views/teams.js';
import { renderCompetitions } from './views/competitions.js';
import { renderChat } from './views/chat.js';
import { renderProfile } from './views/profile.js';
import { renderReviews } from './views/reviews.js';
import { renderAdmin } from './views/admin.js';

const PROTECTED_ROUTES = new Set(['/dashboard', '/explore', '/barters', '/chat', '/profile']);
const RAIL_ROUTES = new Set(['/dashboard', '/explore', '/barters', '/teams', '/competitions', '/chat', '/profile', '/reviews']);
const RIGHT_RAIL_ROUTES = new Set(['/dashboard', '/explore', '/barters', '/teams', '/competitions', '/reviews']);

const state = {
  user: null,
  counts: { unreadNotifications: 0, unreadMessages: 0, pendingIncomingBarters: 0 },
  pulse: null,
  theme: getThemeMeta(localStorage.getItem('barter_theme') || DEFAULT_THEME_ID).id,
  notifOpen: false,
  mobileNavOpen: false,
};

let eventSource = null;
let pollTimer = null;
let pageListeners = new Map();
let deferredInstallPrompt = null;
let lastTrackedPath = '';
let lastTrackedAt = 0;

function getVisitorId() {
  try {
    let vid = localStorage.getItem('barter_vid');
    if (!vid) {
      vid =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `v-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('barter_vid', vid);
    }
    return vid;
  } catch {
    return '';
  }
}

function detectClientPlatform() {
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/.test(ua) && !window.MSStream) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Mobile|Tablet/i.test(ua)) return 'mobile';
  return 'desktop';
}

function trackPageView(path) {
  if (!path || path.startsWith('/admin')) return;
  const now = Date.now();
  if (path === lastTrackedPath && now - lastTrackedAt < 2000) return;
  lastTrackedPath = path;
  lastTrackedAt = now;
  api.trackView({
    path,
    visitorId: getVisitorId(),
    referrer: document.referrer || '',
  });
}

function trackAppDownload(eventType, source = 'web', platformOverride = '') {
  api.trackDownload({
    visitorId: getVisitorId(),
    eventType,
    source,
    platform: platformOverride || detectClientPlatform(),
  });
}

function isAppInstalled() {
  return (
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  renderShell();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  trackAppDownload('install', 'browser_event');
  try {
    localStorage.setItem('barter_install_tracked', '1');
  } catch {
    // ignore
  }
  showToast('Barter Mobile App installed!', 'success');
  renderShell();
});

window.addEventListener('offline', () => {
  showToast('You are offline — changes will resume when back online.', 'info');
});

window.addEventListener('online', () => {
  showToast('Back online!', 'success');
  if (state.user) {
    refreshSession().catch(() => {});
    connectEvents();
  }
});

function promptInstallApp(source = 'button') {
  const installed = isAppInstalled();
  if (!installed) {
    trackAppDownload('modal_open', source);
  }
  const triggerNative = async () => {
    if (!deferredInstallPrompt) return false;
    try {
      await deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      renderShell();
      if (choice?.outcome === 'accepted') {
        trackAppDownload('prompt_accepted', source);
        try {
          localStorage.setItem('barter_install_tracked', '1');
        } catch {
          // ignore
        }
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  openInstallAppModal({
    hasNativePrompt: Boolean(deferredInstallPrompt),
    isInstalled: installed,
    onNativeInstall: triggerNative,
    onManualConfirm: (platform) => {
      trackAppDownload('manual_confirm', source, platform);
      try {
        localStorage.setItem('barter_install_tracked', '1');
      } catch {
        // ignore
      }
    },
  });
}

function applyTheme(themeId) {
  const meta = getThemeMeta(themeId);
  state.theme = meta.id;
  document.documentElement.setAttribute('data-theme', meta.id);
  localStorage.setItem('barter_theme', meta.id);
  const metaEl = document.getElementById('metaThemeColor');
  if (metaEl) {
    metaEl.setAttribute('content', meta.themeColor);
  }
  return meta;
}

function clearPageEvents() {
  pageListeners = new Map();
}

function onPageEvent(eventName, handler) {
  if (!pageListeners.has(eventName)) pageListeners.set(eventName, []);
  pageListeners.get(eventName).push(handler);
}

function dispatchPageEvent(eventName, payload) {
  const list = pageListeners.get(eventName) || [];
  for (const fn of list) {
    try {
      fn(payload);
    } catch {
      // ignore listener errors
    }
  }
}

function disconnectEvents() {
  if (eventSource) {
    eventSource.close();
    eventSource = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
}

function startFallbackPolling() {
  if (pollTimer || !state.user) return;
  pollTimer = setInterval(() => {
    if (!state.user || document.hidden) return;
    refreshSession().catch(() => {});
    dispatchPageEvent('poll:tick', {});
  }, 12000);
}

function connectEvents() {
  disconnectEvents();
  if (!state.user) return;
  try {
    eventSource = new EventSource('/api/stream');
    eventSource.addEventListener('chat:message', (e) => {
      const msg = JSON.parse(e.data);
      dispatchPageEvent('chat:message', msg);
      if (window.location.pathname !== '/chat' && Number(msg.senderId) !== Number(state.user?.id)) {
        state.counts.unreadMessages += 1;
        renderShell();
        showToast(`New message from ${msg.senderName || 'peer'}`, 'info');
      }
    });
    eventSource.addEventListener('notification', (e) => {
      const notif = JSON.parse(e.data);
      state.counts.unreadNotifications += 1;
      renderShell();
      showToast(notif.title, 'info');
      dispatchPageEvent('notification', notif);
    });
    eventSource.addEventListener('barter:updated', (e) => {
      const data = JSON.parse(e.data);
      refreshSession().then(() => dispatchPageEvent('barter:updated', data));
    });
    eventSource.addEventListener('team:updated', (e) => {
      const data = JSON.parse(e.data);
      dispatchPageEvent('team:updated', data);
    });
    eventSource.onerror = () => {
      startFallbackPolling();
    };
  } catch {
    startFallbackPolling();
  }
}

async function refreshSession() {
  try {
    const data = await api.me();
    state.user = data.user;
    state.counts = data.counts || state.counts;
  } catch {
    state.user = null;
    state.counts = { unreadNotifications: 0, unreadMessages: 0, pendingIncomingBarters: 0 };
  }
  renderShell();
}

async function loadPulse() {
  try {
    state.pulse = await api.pulse();
  } catch {
    // ignore transient pulse fetch error
  }
}

function navItemsForUser() {
  if (state.user) {
    return [
      { path: '/dashboard', label: 'Dashboard', icon: 'layout' },
      { path: '/explore', label: 'Matches', icon: 'compass' },
      { path: '/barters', label: 'Barters', icon: 'repeat', badge: state.counts.pendingIncomingBarters },
      { path: '/teams', label: 'Teams', icon: 'users' },
      { path: '/competitions', label: 'Competitions', icon: 'trophy' },
      { path: '/chat', label: 'Chat', icon: 'message', badge: state.counts.unreadMessages },
      { path: '/reviews', label: 'Reviews', icon: 'star' },
    ];
  }
  return [
    { path: '/', label: 'Home', icon: 'home' },
    { path: '/teams', label: 'Teams', icon: 'users' },
    { path: '/competitions', label: 'Competitions', icon: 'trophy' },
    { path: '/reviews', label: 'Reviews', icon: 'star' },
  ];
}

function bottomNavItemsForUser() {
  if (state.user) {
    return [
      { path: '/dashboard', label: 'Home', icon: 'layout', match: ['/dashboard'] },
      { path: '/explore', label: 'Matches', icon: 'compass', match: ['/explore'] },
      { path: '/barters', label: 'Barters', icon: 'repeat', badge: state.counts.pendingIncomingBarters, match: ['/barters'] },
      { path: '/teams', label: 'Hub', icon: 'users', match: ['/teams', '/competitions'] },
      { path: '/chat', label: 'Chat', icon: 'message', badge: state.counts.unreadMessages, match: ['/chat'] },
    ];
  }
  return [
    { path: '/', label: 'Home', icon: 'home', match: ['/'] },
    { path: '/teams', label: 'Teams', icon: 'users', match: ['/teams'] },
    { path: '/competitions', label: 'Events', icon: 'trophy', match: ['/competitions'] },
    { path: '/login', label: 'Sign In', icon: 'user', match: ['/login', '/register'] },
  ];
}

function useDesktopRails(pathname) {
  return Boolean(state.user) && RAIL_ROUTES.has(pathname);
}

function renderLeftRailHtml(currentPath) {
  const navItems = [...navItemsForUser(), { path: '/profile', label: 'Profile & Themes', icon: 'user' }];
  const memberCount = Number(state.pulse?.summary?.totalMembers || 0);
  const memberLabel =
    memberCount > 1 ? `${memberCount} Campus Peers` : memberCount === 1 ? '1 Campus Peer' : 'Cashless Campus Hub';

  return `
    <div class="rail-card" style="padding:10px">
      <nav class="rail-nav" aria-label="Workspace navigation">
        ${navItems
          .map(
            (item) => `
          <a class="rail-link ${currentPath === item.path ? 'active' : ''}" href="${item.path}" data-link>
            ${icon(item.icon)}
            <span>${item.label}</span>
            ${item.badge > 0 ? `<span class="nav-badge">${item.badge}</span>` : ''}
          </a>`
          )
          .join('')}
      </nav>
    </div>

    <div class="rail-card">
      <div class="rail-card-title">
        <span>Wallet</span>
        <span class="chip chip-amber">${icon('coins')} ${state.user.credits} cr</span>
      </div>
      <div style="font-size:0.76rem;color:var(--text-muted);margin-bottom:10px">1 cr = 1 hr • Direct swaps +1 cr</div>
      <a class="btn btn-primary btn-sm btn-block" href="/explore" data-link>${icon('exchange')} Find Match</a>
    </div>

    <div class="rail-card" style="padding:12px 14px">
      <div style="display:flex;align-items:center;gap:8px;font-size:0.8rem;font-weight:700">
        <span class="live-dot"></span>
        <span>${memberLabel}</span>
      </div>
      ${
        !isAppInstalled()
          ? `<button type="button" class="btn btn-secondary btn-sm btn-block hide-when-installed" data-install-app style="margin-top:10px">
               ${icon('smartphone')} Get Mobile App
             </button>`
          : ''
      }
    </div>
  `;
}

function renderRightRailHtml() {
  const pulse = state.pulse;
  if (!pulse) {
    return `<div class="rail-card"><div class="loader-wrap" style="padding:20px"><div class="spinner"></div></div></div>`;
  }

  const nextComp = pulse.nextCompetition;
  let daysText = '';
  if (nextComp?.deadline) {
    const diff = Math.ceil((new Date(nextComp.deadline + 'T00:00:00') - Date.now()) / 86400000);
    daysText = diff > 0 ? `${diff}d left` : 'Closing soon';
  }

  const feed = pulse.feed || [];
  const trending = pulse.trendingSkills?.length
    ? pulse.trendingSkills
    : [{ name: 'React' }, { name: 'Figma' }, { name: 'Python' }, { name: 'Public Speaking' }, { name: 'Excel' }];

  return `
    <div class="rail-card">
      <div class="rail-card-title">
        <span style="display:inline-flex;align-items:center;gap:7px"><span class="live-dot"></span> Campus Pulse</span>
        <span style="font-size:0.72rem;color:var(--text-muted)">Live</span>
      </div>
      ${
        feed.length
          ? `<div class="pulse-list">
               ${feed
                 .map(
                   (item) => `
                 <a class="pulse-item" href="${esc(item.link)}" data-link>
                   <div class="pulse-item-top">
                     <span>${esc(item.title)}</span>
                     <span class="status-pill status-${esc(item.tag)}" style="font-size:0.64rem;padding:2px 6px">${esc(item.tag)}</span>
                   </div>
                   <div class="pulse-item-text">${esc(item.text)}</div>
                 </a>`
                 )
                 .join('')}
             </div>`
          : `<div style="font-size:0.8rem;color:var(--text-muted);line-height:1.45">
               No swaps posted yet — <a href="/explore" data-link style="color:var(--accent);font-weight:700">start the first swap</a> or <a href="/teams?create=1" data-link style="color:var(--accent);font-weight:700">form a team</a>.
             </div>`
      }
    </div>

    <div class="rail-card">
      <div class="rail-card-title">
        <span>${pulse.trendingSkills?.length ? 'Trending Skills' : 'Popular Skills'}</span>
        <a href="/explore" data-link style="font-size:0.74rem;color:var(--accent);font-weight:700">Explore</a>
      </div>
      <div class="chips">
        ${trending
          .map(
            (s) =>
              `<a class="chip chip-teach" href="/explore?skill=${encodeURIComponent(s.name)}" data-link>${esc(s.name)}</a>`
          )
          .join('')}
      </div>
    </div>

    ${
      nextComp
        ? `<div class="rail-card">
             <div class="rail-card-title">
               <span>${icon('trophy')} Up Next</span>
               <span class="chip chip-amber">${esc(daysText)}</span>
             </div>
             <div style="font-weight:800;font-size:0.9rem;margin-bottom:4px">${esc(nextComp.title)}</div>
             <div style="font-size:0.78rem;color:var(--text-secondary);margin-bottom:10px">
               ${esc(nextComp.prize)} • Due ${esc(formatDate(nextComp.deadline))}
             </div>
             <a class="btn btn-secondary btn-sm btn-block" href="/competitions" data-link>Open Competitions Hub</a>
           </div>`
        : `<div class="rail-card">
             <div class="rail-card-title">
               <span>${icon('trophy')} Competitions</span>
             </div>
             <div style="font-size:0.8rem;color:var(--text-secondary);margin-bottom:10px">
               Know an upcoming hackathon or campus contest? Share it with peers!
             </div>
             <a class="btn btn-secondary btn-sm btn-block" href="/competitions" data-link>Post an Event</a>
           </div>`
    }
  `;
}

function renderShell() {
  const header = document.getElementById('site-header');
  const footer = document.getElementById('site-footer');
  const bottomNav = document.getElementById('mobile-bottom-nav');
  const currentPath = window.location.pathname;
  const navItems = navItemsForUser();
  const bottomItems = bottomNavItemsForUser();
  const showRails = useDesktopRails(currentPath);

  document.body.classList.toggle('has-left-rail', showRails);

  header.innerHTML = `
    <div class="container header-inner">
      <a class="brand" href="${state.user ? '/dashboard' : '/'}" data-link>
        <span class="brand-mark">${icon('exchange')}</span>
        <span>Barter</span>
        <span class="brand-tag">Cashless</span>
      </a>

      <nav class="nav-links" aria-label="Primary navigation">
        ${navItems
          .map(
            (item) => `
          <a class="nav-item ${currentPath === item.path ? 'active' : ''}" href="${item.path}" data-link>
            ${icon(item.icon)}
            <span>${item.label}</span>
            ${item.badge > 0 ? `<span class="nav-badge">${item.badge}</span>` : ''}
          </a>`
          )
          .join('')}
      </nav>

      ${
        state.user
          ? `<form class="header-search" id="globalHeaderSearch">
               ${icon('search')}
               <input type="search" id="globalSearchInput" placeholder="Search skills, peers, campus..." />
             </form>`
          : ''
      }

      <div class="header-actions">
        <button type="button" class="icon-btn" id="themeToggleBtn" aria-label="Switch light/dark theme" title="Quick switch light/dark (${esc(getThemeMeta(state.theme).name)})">
          ${icon(getThemeMeta(state.theme).mode === 'dark' ? 'sun' : 'moon')}
        </button>

        ${
          state.user
            ? `
          <a class="credit-pill" href="/profile" data-link title="Cashless Barter Time Credits">
            ${icon('coins')}
            <span>${state.user.credits}</span>
            <span class="credit-label">cr</span>
          </a>

          <div class="notif-wrapper">
            <button type="button" class="icon-btn" id="notifBellBtn" aria-label="Notifications">
              ${icon('bell')}
              ${state.counts.unreadNotifications > 0 ? '<span class="dot"></span>' : ''}
            </button>
            <div id="notifPopoverSlot"></div>
          </div>

          <a class="user-pill" href="/profile" data-link aria-label="My Profile">
            ${renderAvatar(state.user, 'xs')}
            <span class="user-pill-name">${esc(state.user.fullName.split(' ')[0])}</span>
          </a>

          <button type="button" class="icon-btn" id="logoutHeaderBtn" title="Sign Out" aria-label="Sign Out">
            ${icon('logout')}
          </button>
        `
            : `
          <a class="btn btn-ghost btn-sm" href="/login" data-link>Sign In</a>
          <a class="btn btn-primary btn-sm" href="/register" data-link>Join</a>
        `
        }

        <button type="button" class="icon-btn mobile-menu-btn" id="mobileMenuBtn" aria-label="More options">
          ${icon(state.mobileNavOpen ? 'x' : 'menu')}
        </button>
      </div>
    </div>

    <div class="mobile-drawer ${state.mobileNavOpen ? 'open' : ''}" id="mobileDrawer">
      <div class="mobile-drawer-panel">
        ${navItems
          .map(
            (item) => `
          <a class="nav-item ${currentPath === item.path ? 'active' : ''}" href="${item.path}" data-link>
            ${icon(item.icon)}
            <span>${item.label}</span>
            ${item.badge > 0 ? `<span class="nav-badge">${item.badge}</span>` : ''}
          </a>`
          )
          .join('')}
        ${
          state.user
            ? `<a class="nav-item ${currentPath === '/profile' ? 'active' : ''}" href="/profile" data-link>${icon('user')} Profile &amp; Themes</a>
               ${!isAppInstalled() ? `<button type="button" class="nav-item hide-when-installed" data-install-app style="border:0;background:none;width:100%;text-align:left;color:var(--accent)">${icon('download')} Download Mobile App</button>` : ''}
               <button type="button" class="nav-item" id="mobileLogoutBtn" style="border:0;background:none;width:100%;text-align:left;color:var(--danger)">${icon('logout')} Sign Out</button>`
            : `<a class="nav-item" href="/login" data-link>${icon('user')} Sign In</a>
               <a class="nav-item" href="/register" data-link>${icon('sparkles')} Join</a>
               ${!isAppInstalled() ? `<button type="button" class="nav-item hide-when-installed" data-install-app style="border:0;background:none;width:100%;text-align:left;color:var(--accent)">${icon('download')} Download Mobile App</button>` : ''}`
        }
      </div>
    </div>
  `;

  bottomNav.innerHTML = bottomItems
    .map((item) => {
      const isActive = item.match.includes(currentPath);
      return `
        <a class="bottom-nav-item ${isActive ? 'active' : ''}" href="${item.path}" data-link aria-current="${isActive ? 'page' : 'false'}">
          ${icon(item.icon)}
          <span>${item.label}</span>
          ${item.badge > 0 ? `<span class="bottom-nav-badge">${item.badge}</span>` : ''}
        </a>`;
    })
    .join('');

  footer.innerHTML = `
    <div class="container footer-inner">
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center">
        <strong style="color:var(--text-primary)">Barter</strong>
        <span>• Cashless Peer-to-Peer Skill Exchange</span>
        <a class="btn btn-ghost btn-sm" href="/reviews" data-link style="padding:4px 10px;min-height:auto;font-size:0.78rem">${icon('star')} Reviews</a>
        <a class="btn btn-ghost btn-sm" href="/admin" data-link style="padding:4px 10px;min-height:auto;font-size:0.78rem">${icon('shield')} Admin</a>
        ${
          !isAppInstalled()
            ? `<button type="button" class="btn btn-ghost btn-sm hide-when-installed" data-install-app style="padding:4px 10px;min-height:auto;font-size:0.78rem">${icon('download')} Download App</button>`
            : ''
        }
      </div>
      <div class="footer-credit">
        <span>Built by</span>
        <a class="credit-link" href="https://khaledbinarob.onrender.com/" target="_blank" rel="noopener noreferrer">Khaled Bin A. Rob</a>
      </div>
    </div>
  `;

  // Update desktop left rail active links & badges if already mounted
  const leftRailEl = document.getElementById('desktopLeftRail');
  if (leftRailEl && showRails) {
    leftRailEl.innerHTML = renderLeftRailHtml(currentPath);
  }

  header.querySelector('#globalHeaderSearch')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = header.querySelector('#globalSearchInput').value.trim();
    navigate(q ? `/explore?q=${encodeURIComponent(q)}` : '/explore');
  });

  header.querySelector('#themeToggleBtn').addEventListener('click', () => {
    const current = getThemeMeta(state.theme);
    const next = applyTheme(current.pair);
    renderShell();
    dispatchPageEvent('theme:changed', next);
  });

  header.querySelector('#mobileMenuBtn').addEventListener('click', () => {
    state.mobileNavOpen = !state.mobileNavOpen;
    renderShell();
  });

  header.querySelector('#mobileDrawer')?.addEventListener('click', (e) => {
    if (e.target.id === 'mobileDrawer') {
      state.mobileNavOpen = false;
      renderShell();
    }
  });

  const doLogout = async () => {
    await api.logout();
    disconnectEvents();
    state.user = null;
    state.mobileNavOpen = false;
    state.counts = { unreadNotifications: 0, unreadMessages: 0, pendingIncomingBarters: 0 };
    renderShell();
    showToast('Signed out cleanly.', 'info');
    navigate('/');
  };

  header.querySelector('#logoutHeaderBtn')?.addEventListener('click', doLogout);
  header.querySelector('#mobileLogoutBtn')?.addEventListener('click', doLogout);

  header.querySelector('#notifBellBtn')?.addEventListener('click', async (e) => {
    e.stopPropagation();
    state.notifOpen = !state.notifOpen;
    if (state.notifOpen) {
      await renderNotifDropdown();
    } else {
      const slot = header.querySelector('#notifPopoverSlot');
      if (slot) slot.innerHTML = '';
    }
  });
}

async function renderNotifDropdown() {
  const slot = document.getElementById('notifPopoverSlot');
  if (!slot) return;
  slot.innerHTML = `<div class="notif-dropdown"><div class="loader-wrap" style="padding:24px"><div class="spinner"></div></div></div>`;

  try {
    const { notifications } = await api.listNotifications();
    slot.innerHTML = `
      <div class="notif-dropdown">
        <div class="notif-header">
          <h4>Notifications</h4>
          <button type="button" class="btn btn-ghost btn-sm" id="markAllNotifBtn">Mark all read</button>
        </div>
        <div class="notif-list">
          ${
            notifications.length
              ? notifications
                  .map(
                    (n) => `
                <div class="notif-item ${n.isRead ? '' : 'unread'}" data-notif-id="${n.id}" data-notif-link="${esc(n.link)}">
                  <div>
                    <div class="notif-item-title">${esc(n.title)}</div>
                    <p class="notif-item-body">${esc(n.body)}</p>
                    <div class="notif-item-time">${esc(timeAgo(n.createdAt))}</div>
                  </div>
                </div>`
                  )
                  .join('')
              : '<div style="padding:24px;text-align:center;color:var(--text-muted);font-size:0.86rem">You are all caught up!</div>'
          }
        </div>
      </div>
    `;

    slot.querySelector('#markAllNotifBtn')?.addEventListener('click', async () => {
      await api.markAllNotificationsRead();
      state.counts.unreadNotifications = 0;
      state.notifOpen = false;
      renderShell();
    });

    slot.querySelectorAll('.notif-item').forEach((item) => {
      item.addEventListener('click', async () => {
        const id = Number(item.dataset.notifId);
        const link = item.dataset.notifLink || '/dashboard';
        await api.markNotificationRead(id).catch(() => {});
        state.notifOpen = false;
        await refreshSession();
        navigate(link);
      });
    });
  } catch {
    slot.innerHTML = '';
  }
}

document.addEventListener('click', (e) => {
  if (state.notifOpen && !e.target.closest('.notif-wrapper')) {
    state.notifOpen = false;
    const slot = document.getElementById('notifPopoverSlot');
    if (slot) slot.innerHTML = '';
  }
});

// Intercept SPA link clicks & Download App buttons
document.addEventListener('click', (e) => {
  const installBtn = e.target.closest('[data-install-app]');
  if (installBtn) {
    e.preventDefault();
    state.mobileNavOpen = false;
    renderShell();
    promptInstallApp();
    return;
  }
  const link = e.target.closest('a[data-link]');
  if (!link) return;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || link.target === '_blank') return;
  e.preventDefault();
  navigate(link.getAttribute('href'));
});

window.addEventListener('popstate', () => renderCurrentRoute());

function navigate(url) {
  state.mobileNavOpen = false;
  state.notifOpen = false;
  if (window.location.pathname + window.location.search !== url) {
    window.history.pushState({}, '', url);
  }
  renderCurrentRoute();
}

function setTheme(themeId) {
  const next = applyTheme(themeId);
  renderShell();
  dispatchPageEvent('theme:changed', next);
  return next;
}

const ctx = {
  state,
  navigate,
  refreshSession,
  renderShell,
  setTheme,
  promptInstallApp,
  isAppInstalled,
  connectEvents,
  disconnectEvents,
  onPageEvent,
};

async function renderCurrentRoute() {
  clearPageEvents();
  const path = window.location.pathname;
  const pageRoot = document.getElementById('page-root');

  if (PROTECTED_ROUTES.has(path) && !state.user) {
    showToast('Please sign in to access that page.', 'info');
    window.history.replaceState({}, '', '/login');
    renderShell();
    renderLogin(pageRoot, ctx);
    return;
  }

  if ((path === '/login' || path === '/register') && state.user) {
    window.history.replaceState({}, '', '/dashboard');
    renderShell();
    await renderCurrentRoute();
    return;
  }

  const showRails = useDesktopRails(path);
  const showRight = showRails && RIGHT_RAIL_ROUTES.has(path);
  document.body.classList.toggle('is-chat-view', path === '/chat');

  if (showRails && !state.pulse) {
    loadPulse().then(() => {
      const rightEl = document.getElementById('desktopRightRail');
      if (rightEl) rightEl.innerHTML = renderRightRailHtml();
      const leftEl = document.getElementById('desktopLeftRail');
      if (leftEl) leftEl.innerHTML = renderLeftRailHtml(window.location.pathname);
    });
  }

  renderShell();
  window.scrollTo({ top: 0, behavior: 'instant' });
  trackPageView(path);

  let mountTarget = pageRoot;
  if (showRails) {
    pageRoot.innerHTML = `
      <div class="app-shell ${showRight ? '' : 'no-right-rail'}">
        <aside class="left-rail" id="desktopLeftRail">${renderLeftRailHtml(path)}</aside>
        <div class="page-animate" id="viewCanvas" style="min-width:0"></div>
        ${showRight ? `<aside class="right-rail" id="desktopRightRail">${renderRightRailHtml()}</aside>` : ''}
      </div>
    `;
    mountTarget = document.getElementById('viewCanvas');
  } else {
    pageRoot.innerHTML = `<div class="page-animate" id="viewCanvas"></div>`;
    mountTarget = document.getElementById('viewCanvas');
  }

  switch (path) {
    case '/':
      document.title = 'Barter — Cashless Skill Exchange';
      await renderLanding(mountTarget, ctx);
      break;
    case '/login':
      document.title = 'Sign In — Barter';
      renderLogin(mountTarget, ctx);
      break;
    case '/register':
      document.title = 'Join — Barter';
      renderRegister(mountTarget, ctx);
      break;
    case '/dashboard':
      document.title = 'Dashboard — Barter';
      await renderDashboard(mountTarget, ctx);
      break;
    case '/explore':
      document.title = 'Skill Matches — Barter';
      await renderExplore(mountTarget, ctx);
      break;
    case '/barters':
      document.title = 'My Barters — Barter';
      await renderBarters(mountTarget, ctx);
      break;
    case '/teams':
      document.title = 'Teams — Barter';
      await renderTeams(mountTarget, ctx);
      break;
    case '/competitions':
      document.title = 'Competitions — Barter';
      await renderCompetitions(mountTarget, ctx);
      break;
    case '/chat':
      document.title = 'Messages — Barter';
      await renderChat(mountTarget, ctx);
      break;
    case '/profile':
      document.title = 'Profile — Barter';
      await renderProfile(mountTarget, ctx);
      break;
    case '/reviews':
      document.title = 'Client Reviews — Barter';
      await renderReviews(mountTarget, ctx);
      break;
    case '/admin':
      document.title = 'Admin Panel — Barter';
      await renderAdmin(mountTarget, ctx);
      break;
    default:
      document.title = 'Page Not Found — Barter';
      mountTarget.innerHTML = `
        <div class="container page-shell">
          <div class="empty-state">
            <div class="empty-state-icon">${icon('compass')}</div>
            <h3>Page Not Found</h3>
            <p>The page you requested doesn't exist.</p>
            <a class="btn btn-primary" href="${state.user ? '/dashboard' : '/'}" data-link>Back to Barter</a>
          </div>
        </div>
      `;
  }
}

async function bootstrap() {
  applyTheme(state.theme);
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
  }
  await Promise.all([refreshSession(), loadPulse()]);
  if (isAppInstalled()) {
    try {
      if (!localStorage.getItem('barter_install_tracked')) {
        trackAppDownload('standalone_launch', 'pwa');
        localStorage.setItem('barter_install_tracked', '1');
      }
    } catch {
      // ignore
    }
  }
  if (state.user) connectEvents();
  await renderCurrentRoute();
}

bootstrap();
