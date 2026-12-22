import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc,
  renderAvatar,
  showToast,
  timeAgo,
  openReviewModal,
  openScheduleBarterModal,
  openConfirmModal,
  openPeerProfileModal,
} from '../ui.js';

export async function renderBarters(container, ctx) {
  let activeTab = 'all';
  let allBarters = [];

  container.innerHTML = `
    <div class="container page-shell">
      <div class="page-head">
        <div>
          <h1 class="page-title">Cashless Skill Barters</h1>
          <p class="page-subtitle">Manage your 1-to-1 skill swaps and Barter Time Credit exchanges.</p>
        </div>
        <a class="btn btn-primary" href="/explore" data-link>${icon('plus')} New Barter Proposal</a>
      </div>

      <div class="tabs" id="barterTabs" style="margin-bottom:20px">
        <button type="button" class="tab-btn active" data-tab="all">All</button>
        <button type="button" class="tab-btn" data-tab="incoming">Incoming</button>
        <button type="button" class="tab-btn" data-tab="accepted">Active</button>
        <button type="button" class="tab-btn" data-tab="outgoing">Sent</button>
        <button type="button" class="tab-btn" data-tab="completed">Completed</button>
      </div>

      <div id="bartersList"><div class="loader-wrap"><div class="spinner"></div></div></div>
    </div>
  `;

  const listEl = container.querySelector('#bartersList');

  async function loadBarters() {
    listEl.innerHTML = `<div class="loader-wrap"><div class="spinner"></div></div>`;
    try {
      const data = await api.listBarters();
      allBarters = data.barters || [];
      paint();
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state"><h3>Could not load barters</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function filteredBarters() {
    if (activeTab === 'incoming') return allBarters.filter((b) => b.direction === 'incoming' && b.status === 'pending');
    if (activeTab === 'outgoing') return allBarters.filter((b) => b.direction === 'outgoing' && b.status === 'pending');
    if (activeTab === 'accepted') return allBarters.filter((b) => b.status === 'accepted');
    if (activeTab === 'completed') return allBarters.filter((b) => b.status === 'completed');
    return allBarters;
  }

  function paint() {
    const items = filteredBarters();
    if (!items.length) {
      listEl.innerHTML = `
        <div class="empty-state">
          <div class="empty-state-icon">${icon('repeat')}</div>
          <h3>No barters in this view</h3>
          <p>Browse peers who teach skills you want to learn and propose a zero-cash swap!</p>
          <a class="btn btn-primary" href="/explore" data-link>${icon('compass')} Explore Peers</a>
        </div>
      `;
      return;
    }

    listEl.innerHTML = `<div class="stack-md">${items.map((b) => renderBarterCard(b)).join('')}</div>`;
    const barterMap = new Map(items.map((b) => [b.id, b]));

    listEl.querySelectorAll('[data-barter-action]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.id);
        const action = btn.dataset.barterAction;
        const runAction = async () => {
          btn.disabled = true;
          try {
            await api.updateBarter(id, { action });
            await ctx.refreshSession();
            const msgs = {
              accept: 'Barter accepted! Set a session time or message your partner.',
              decline: 'Barter declined.',
              cancel: 'Barter cancelled.',
              complete: 'Barter completed! Credits settled — you can now leave a review.',
            };
            showToast(msgs[action] || 'Barter updated.', 'success');
            await loadBarters();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        };
        if (action === 'cancel' || action === 'decline') {
          openConfirmModal({
            title: action === 'cancel' ? 'Cancel Skill Barter?' : 'Decline Barter Proposal?',
            message: 'Any escrowed Barter Credits will be refunded automatically.',
            confirmLabel: action === 'cancel' ? 'Yes, Cancel' : 'Yes, Decline',
            danger: true,
            onConfirm: runAction,
          });
        } else {
          await runAction();
        }
      });
    });

    listEl.querySelectorAll('[data-schedule-barter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = barterMap.get(Number(btn.dataset.scheduleBarter));
        if (!b) return;
        const partner = b.direction === 'outgoing' ? b.recipient : b.requester;
        openScheduleBarterModal(b, partner, () => loadBarters());
      });
    });

    listEl.querySelectorAll('[data-review-barter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const b = barterMap.get(Number(btn.dataset.reviewBarter));
        if (!b) return;
        const partner = b.direction === 'outgoing' ? b.recipient : b.requester;
        openReviewModal(b, partner, async () => {
          await ctx.refreshSession();
          await loadBarters();
        });
      });
    });

    listEl.querySelectorAll('[data-chat-user]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const { conversation } = await api.startConversation(Number(btn.dataset.chatUser));
          ctx.navigate(`/chat?c=${conversation.id}`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    listEl.querySelectorAll('[data-view-peer]').forEach((el) => {
      el.addEventListener('click', () => openPeerProfileModal(Number(el.dataset.viewPeer), ctx));
    });
  }

  container.querySelectorAll('#barterTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeTab = btn.dataset.tab;
      container.querySelectorAll('#barterTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      paint();
    });
  });

  ctx.onPageEvent('barter:updated', () => loadBarters());
  await loadBarters();
}

function renderBarterCard(b) {
  const isIncoming = b.direction === 'incoming';
  const partner = isIncoming ? b.requester : b.recipient;

  const leftLabel = isIncoming ? `${partner.fullName} Offers` : 'You Offer';
  const leftVal = b.mode === 'credits' ? `${b.hours} Barter Credit(s)` : b.offeredSkill;
  const rightLabel = isIncoming ? 'You Teach' : `${partner.fullName} Teaches`;
  const rightVal = b.requestedSkill;

  const actions = [];
  if (b.status === 'pending' && isIncoming) {
    actions.push(`<button class="btn btn-primary btn-sm" data-id="${b.id}" data-barter-action="accept">${icon('check')} Accept Swap</button>`);
    actions.push(`<button class="btn btn-danger btn-sm" data-id="${b.id}" data-barter-action="decline">${icon('x')} Decline</button>`);
  } else if (b.status === 'pending' && !isIncoming) {
    actions.push(`<button class="btn btn-danger btn-sm" data-id="${b.id}" data-barter-action="cancel">${icon('x')} Cancel Request</button>`);
  } else if (b.status === 'accepted') {
    actions.push(`<button class="btn btn-primary btn-sm" data-id="${b.id}" data-barter-action="complete">${icon('check')} Mark Completed</button>`);
    actions.push(`<button class="btn btn-secondary btn-sm" data-schedule-barter="${b.id}">${icon('calendar')} Schedule</button>`);
    actions.push(`<button class="btn btn-ghost btn-sm" data-id="${b.id}" data-barter-action="cancel">Cancel</button>`);
  } else if (b.status === 'completed' && !b.hasReviewed) {
    actions.push(`<button class="btn btn-primary btn-sm" data-review-barter="${b.id}">${icon('star')} Rate &amp; Review</button>`);
  } else if (b.status === 'completed' && b.hasReviewed) {
    actions.push(`<span class="chip chip-teach">${icon('check')} Reviewed</span>`);
  }

  actions.push(`<button class="btn btn-secondary btn-sm" data-chat-user="${partner.id}">${icon('message')} Message</button>`);

  return `
    <article class="card barter-card">
      <div class="barter-head">
        <div style="display:flex;align-items:center;gap:12px;cursor:pointer" data-view-peer="${partner.id}">
          ${renderAvatar(partner, 'md')}
          <div>
            <div style="font-weight:800">${esc(partner.fullName)}</div>
            <div style="font-size:0.8rem;color:var(--text-muted)">
              ${esc(partner.university || 'Campus Student')} • ${isIncoming ? 'Incoming Proposal' : 'Sent Proposal'} • ${esc(timeAgo(b.updatedAt || b.createdAt))}
            </div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <span class="chip ${b.mode === 'credits' ? 'chip-amber' : 'chip-teach'}">
            ${b.mode === 'credits' ? `${icon('coins')} Time Credits` : `${icon('repeat')} Direct Swap`}
          </span>
          <span class="status-pill status-${esc(b.status)}">${esc(b.status)}</span>
        </div>
      </div>

      <div class="barter-exchange-banner">
        <div class="barter-side">
          <small>${esc(leftLabel)}</small>
          <strong style="color:var(--sage)">${esc(leftVal)}</strong>
        </div>
        <span style="color:var(--text-muted);padding:0 6px">${icon('exchange', '1.2rem')}</span>
        <div class="barter-side">
          <small>${esc(rightLabel)}</small>
          <strong style="color:var(--cyan)">${esc(rightVal)}</strong>
        </div>
        <div style="margin-left:auto" class="meta-row">
          <span>${icon('clock')} ${b.hours} hr${b.hours > 1 ? 's' : ''}</span>
          ${b.scheduleNote ? `<span>${icon('calendar')} ${esc(b.scheduleNote)}</span>` : ''}
        </div>
      </div>

      ${b.message ? `<p style="margin:0;color:var(--text-secondary);font-size:0.9rem">"${esc(b.message)}"</p>` : ''}

      <div class="barter-actions">${actions.join('')}</div>
    </article>
  `;
}
