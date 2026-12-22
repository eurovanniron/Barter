import { api } from './api.js';
import { icon } from './icons.js';

export function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function renderAvatar(user, size = 'sm') {
  const name = user?.fullName || 'Member';
  const color = user?.avatarColor || '#10f5a0';
  if (user?.avatarUrl) {
    return `<span class="avatar avatar-${size}" style="background:${esc(color)}"><img src="${esc(user.avatarUrl)}" alt="${esc(name)}" /></span>`;
  }
  return `<span class="avatar avatar-${size}" style="background:${esc(color)}">${esc(initials(name))}</span>`;
}

export function timeAgo(dateStr) {
  if (!dateStr) return '';
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const ts = Date.parse(normalized);
  if (Number.isNaN(ts)) return dateStr;
  const diffSec = Math.floor((Date.now() - ts) / 1000);
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDate(dateStr) {
  if (!dateStr) return 'Flexible';
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function renderStars(rating) {
  const full = Math.round(Number(rating) || 0);
  return `<span class="stars" aria-label="${full} out of 5 stars">${'★'.repeat(full)}${'☆'.repeat(Math.max(0, 5 - full))}</span>`;
}

/* ---------- Toast Manager ---------- */
export function showToast(message, type = 'info') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  const ic = type === 'success' ? 'check' : type === 'error' ? 'x' : 'sparkles';
  el.innerHTML = `<span style="color:var(--${type === 'error' ? 'danger' : type === 'success' ? 'sage' : 'accent'})">${icon(ic)}</span><span>${esc(message)}</span>`;
  root.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(12px)';
    el.style.transition = 'opacity 180ms, transform 180ms';
    setTimeout(() => el.remove(), 180);
  }, 3600);
}

/* ---------- Modal Manager ---------- */
let activeKeyHandler = null;

export function closeModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  root.classList.remove('open');
  root.setAttribute('aria-hidden', 'true');
  root.innerHTML = '';
  if (activeKeyHandler) {
    document.removeEventListener('keydown', activeKeyHandler);
    activeKeyHandler = null;
  }
}

export function openModal({ title, bodyHtml, footerHtml = '', size = 'md', onMount }) {
  const root = document.getElementById('modal-root');
  if (!root) return;

  root.innerHTML = `
    <div class="modal-dialog ${size === 'lg' ? 'modal-lg' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-grabber" aria-hidden="true"></div>
      <div class="modal-header">
        <h3>${esc(title)}</h3>
        <button type="button" class="icon-btn" data-close-modal aria-label="Close modal">${icon('x')}</button>
      </div>
      <div class="modal-body">${bodyHtml}</div>
      ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ''}
    </div>
  `;

  root.classList.add('open');
  root.setAttribute('aria-hidden', 'false');

  root.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', closeModal));
  root.onclick = (e) => {
    if (e.target === root) closeModal();
  };

  if (activeKeyHandler) document.removeEventListener('keydown', activeKeyHandler);
  activeKeyHandler = (e) => {
    if (e.key === 'Escape') closeModal();
  };
  document.addEventListener('keydown', activeKeyHandler);

  if (typeof onMount === 'function') {
    onMount(root.querySelector('.modal-dialog'));
  }
}

/* ---------- Custom Confirm Bottom-Sheet / Modal ---------- */
export function openConfirmModal({ title, message, confirmLabel = 'Confirm', danger = true, onConfirm }) {
  openModal({
    title,
    bodyHtml: `
      <p style="margin:0 0 20px;color:var(--text-secondary);font-size:0.94rem">${esc(message)}</p>
      <div style="display:flex;justify-content:flex-end;gap:10px">
        <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
        <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="confirmActionBtn">${esc(confirmLabel)}</button>
      </div>
    `,
    onMount(dialog) {
      dialog.querySelector('#confirmActionBtn').addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          await onConfirm();
          closeModal();
        } catch (err) {
          showToast(err.message || 'Action failed', 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- Schedule / Update Barter Session Modal ---------- */
export function openScheduleBarterModal(barter, partner, onSuccess) {
  openModal({
    title: `Schedule Session with ${partner.fullName}`,
    bodyHtml: `
      <form id="scheduleBarterForm">
        <p style="margin:0 0 14px;font-size:0.88rem;color:var(--text-secondary)">
          Set a time and format (Google Meet, Discord, Zoom, or On Campus) for your <strong>${esc(barter.requestedSkill)}</strong> session.
        </p>
        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="schedPlatform">Format / Location</label>
            <select id="schedPlatform" class="form-select">
              <option value="Google Meet">Google Meet</option>
              <option value="Discord">Discord</option>
              <option value="Zoom">Zoom</option>
              <option value="On Campus">On Campus</option>
              <option value="Custom">Custom</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="schedWhen">Day &amp; Time</label>
            <input id="schedWhen" class="form-input" placeholder="e.g. Fri 8:00 PM" required />
          </div>
        </div>
        <div class="form-group">
          <label class="form-label" for="schedNote">Extra Note / Meeting Link (Optional)</label>
          <input id="schedNote" class="form-input" value="${esc(barter.scheduleNote || '')}" placeholder="e.g. TSC Cafeteria or meet.google.com/..." maxlength="120" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-primary" id="saveSchedBtn">${icon('calendar')} Save Schedule</button>
        </div>
      </form>
    `,
    onMount(dialog) {
      dialog.querySelector('#scheduleBarterForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#saveSchedBtn');
        btn.disabled = true;
        const platform = dialog.querySelector('#schedPlatform').value;
        const when = dialog.querySelector('#schedWhen').value.trim();
        const extra = dialog.querySelector('#schedNote').value.trim();
        const combined = [when, platform !== 'Custom' ? platform : '', extra].filter(Boolean).join(' • ').slice(0, 160);
        try {
          await api.updateBarter(barter.id, { action: 'schedule', scheduleNote: combined });
          closeModal();
          showToast('Session schedule updated & partner notified!', 'success');
          if (typeof onSuccess === 'function') onSuccess();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- Mobile-Friendly Share Helper ---------- */
export async function shareContent({ title, text, url }) {
  try {
    if (navigator.share) {
      await navigator.share({ title, text, url });
      return;
    }
  } catch (err) {
    if (err?.name === 'AbortError') return;
  }
  try {
    await navigator.clipboard.writeText(`${text} ${url}`.trim());
    showToast('Share link copied to clipboard!', 'success');
  } catch {
    showToast('Copy this URL from your address bar to share!', 'info');
  }
}

/* ---------- Mobile App Download / Install Modal (PWA) ---------- */
export function openInstallAppModal({ hasNativePrompt, isInstalled, onNativeInstall }) {
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) && !window.MSStream;
  let activeGuide = isIOS ? 'ios' : 'android';

  openModal({
    title: 'Download Barter Mobile App',
    bodyHtml: `
      <div style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:14px;background:var(--bg-surface-2);border:1px solid var(--border-subtle);margin-bottom:16px">
        <img src="/assets/icon-192.png" alt="Barter App Icon" style="width:52px;height:52px;border-radius:13px;box-shadow:var(--shadow-sm);flex-shrink:0" />
        <div style="min-width:0;flex:1">
          <div style="font-weight:800;font-size:0.96rem">Barter Mobile App</div>
          <div style="font-size:0.78rem;color:var(--text-secondary)">Full-screen • Offline shell • Instant launch</div>
          <div class="chips" style="margin-top:6px">
            <span class="chip chip-teach">Android &amp; iOS</span>
            <span class="chip chip-amber">Lightweight</span>
          </div>
        </div>
      </div>

      ${
        isInstalled
          ? `<div class="card" style="padding:14px;background:var(--sage-soft);border-color:var(--border-strong);text-align:center;margin-bottom:14px">
               <strong>${icon('check')} Barter App is already installed on this device!</strong>
             </div>`
          : hasNativePrompt
            ? `<button type="button" class="btn btn-primary btn-lg btn-block" id="triggerNativeInstallBtn" style="margin-bottom:16px">
                 ${icon('download')} Install Barter App Now
               </button>`
            : ''
      }

      <div style="margin-bottom:12px">
        <div class="tabs" id="installGuideTabs" style="margin-bottom:12px">
          <button type="button" class="tab-btn ${activeGuide === 'android' ? 'active' : ''}" data-guide="android">Android (Chrome)</button>
          <button type="button" class="tab-btn ${activeGuide === 'ios' ? 'active' : ''}" data-guide="ios">iPhone / iPad (Safari)</button>
        </div>
        <div id="installGuideContent"></div>
      </div>

      <div style="display:flex;justify-content:flex-end">
        <button type="button" class="btn btn-ghost" data-close-modal>Close</button>
      </div>
    `,
    onMount(dialog) {
      const contentEl = dialog.querySelector('#installGuideContent');

      const renderGuide = () => {
        if (activeGuide === 'ios') {
          contentEl.innerHTML = `
            <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px;font-size:0.88rem;color:var(--text-secondary)">
              <li>Open this website in <strong>Safari</strong> on your iPhone or iPad.</li>
              <li>Tap the <strong>Share</strong> button at the bottom of Safari.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong> → tap <strong>Add</strong>.</li>
              <li>Launch <strong>Barter</strong> from your home screen — it opens full-screen like a native app!</li>
            </ol>
          `;
        } else {
          contentEl.innerHTML = `
            <ol style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:8px;font-size:0.88rem;color:var(--text-secondary)">
              <li>Open this website in <strong>Google Chrome</strong>, <strong>Edge</strong>, or <strong>Samsung Internet</strong>.</li>
              <li>${hasNativePrompt ? 'Tap the orange <strong>Install Barter App Now</strong> button above — or tap the menu (<strong>⋮</strong>) at the top right.' : 'Tap the browser menu (<strong>⋮</strong>) at the top right.'}</li>
              <li>Tap <strong>Install app</strong> (or <strong>Add to Home screen</strong>) → confirm <strong>Install</strong>.</li>
              <li><strong>Barter</strong> appears in your app drawer &amp; home screen with full-screen mobile fit!</li>
            </ol>
          `;
        }
      };

      renderGuide();

      dialog.querySelectorAll('#installGuideTabs .tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeGuide = btn.dataset.guide;
          dialog.querySelectorAll('#installGuideTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
          renderGuide();
        });
      });

      dialog.querySelector('#triggerNativeInstallBtn')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          const accepted = await onNativeInstall();
          if (accepted) {
            closeModal();
            showToast('Installing Barter App to your home screen!', 'success');
          } else {
            btn.disabled = false;
          }
        } catch {
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- Reusable Tag Editor Helper ---------- */
export function mountTagEditor(container, initialTags = [], chipClass = 'chip-teach', placeholder = 'Add a skill...') {
  let tags = [...initialTags];

  const render = () => {
    container.innerHTML = `
      <div class="chips" data-tag-list>
        ${
          tags.length
            ? tags
                .map(
                  (t, i) => `
              <span class="chip ${chipClass} chip-removable">
                ${esc(t)}
                <button type="button" data-remove-tag="${i}" aria-label="Remove ${esc(t)}">${icon('x', '0.85em')}</button>
              </span>`
                )
                .join('')
            : `<span class="form-hint" style="margin:0">No skills added yet.</span>`
        }
      </div>
      <div class="tag-input-box">
        <input type="text" class="form-input" data-tag-input placeholder="${esc(placeholder)}" maxlength="40" />
        <button type="button" class="btn btn-secondary btn-sm" data-tag-add>${icon('plus')} Add</button>
      </div>
    `;

    const input = container.querySelector('[data-tag-input]');
    const addTag = () => {
      const raw = input.value.trim();
      if (!raw) return;
      for (const part of raw.split(',')) {
        const clean = part.trim().replace(/\s+/g, ' ').slice(0, 40);
        if (clean && !tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
          tags.push(clean);
        }
      }
      render();
      container.querySelector('[data-tag-input]')?.focus();
    };

    container.querySelector('[data-tag-add]').addEventListener('click', addTag);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTag();
      }
    });
    container.querySelectorAll('[data-remove-tag]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tags.splice(Number(btn.dataset.removeTag), 1);
        render();
      });
    });
  };

  render();
  return {
    getTags: () => [...tags],
    setTags: (next) => {
      tags = [...next];
      render();
    },
  };
}

/* ---------- Shared Propose Cashless Barter Modal ---------- */
export function openProposeBarterModal(peer, currentUser, onSuccess) {
  const peerSkills = peer.teachSkills || [];
  const mySkills = currentUser?.teachSkills || [];
  const defaultRequested = peer.match?.theyTeachMe?.[0] || peerSkills[0] || '';
  const defaultOffered = peer.match?.iTeachThem?.[0] || mySkills[0] || '';

  openModal({
    title: `Propose Cashless Barter with ${peer.fullName}`,
    bodyHtml: `
      <form id="proposeBarterForm">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px;padding:12px;border-radius:12px;background:var(--bg-surface-2);border:1px solid var(--border-subtle)">
          ${renderAvatar(peer, 'md')}
          <div>
            <div style="font-weight:800">${esc(peer.fullName)}</div>
            <div style="font-size:0.82rem;color:var(--text-muted)">${esc(peer.university || 'Campus Member')} • Teaches: ${esc(peerSkills.join(', ') || 'General')}</div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Exchange Mode (100% Cashless)</label>
          <div class="form-row">
            <label class="card" style="padding:12px;cursor:pointer;display:flex;gap:8px;align-items:flex-start" id="modeDirectCard">
              <input type="radio" name="mode" value="direct" checked style="margin-top:3px;accent-color:var(--accent)" />
              <div>
                <div style="font-weight:700;font-size:0.88rem">Direct 1-to-1 Swap</div>
                <div style="font-size:0.76rem;color:var(--text-muted)">Teach a skill in return. Zero credits spent + earn 1 bonus credit!</div>
              </div>
            </label>
            <label class="card" style="padding:12px;cursor:pointer;display:flex;gap:8px;align-items:flex-start" id="modeCreditsCard">
              <input type="radio" name="mode" value="credits" style="margin-top:3px;accent-color:var(--accent)" />
              <div>
                <div style="font-weight:700;font-size:0.88rem">Barter Time Credits</div>
                <div style="font-size:0.76rem;color:var(--text-muted)">Use earned credits (You have ${currentUser?.credits ?? 0} cr). 1 credit = 1 hour.</div>
              </div>
            </label>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="barterReqSkill">Skill I Want to Learn</label>
            <input id="barterReqSkill" class="form-input" list="peerSkillSuggestions" value="${esc(defaultRequested)}" placeholder="e.g. React, Python" required />
            <datalist id="peerSkillSuggestions">
              ${peerSkills.map((s) => `<option value="${esc(s)}"></option>`).join('')}
            </datalist>
          </div>

          <div class="form-group" id="offeredSkillWrap">
            <label class="form-label" for="barterOfferSkill">Skill I Will Teach</label>
            <input id="barterOfferSkill" class="form-input" list="mySkillSuggestions" value="${esc(defaultOffered)}" placeholder="e.g. Figma, Photoshop" required />
            <datalist id="mySkillSuggestions">
              ${mySkills.map((s) => `<option value="${esc(s)}"></option>`).join('')}
            </datalist>
          </div>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label" for="barterHours">Session Duration (Hours)</label>
            <select id="barterHours" class="form-select">
              <option value="1">1 hour</option>
              <option value="2" selected>2 hours</option>
              <option value="3">3 hours</option>
              <option value="4">4 hours</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label" for="barterSchedule">Preferred Time / Format</label>
            <input id="barterSchedule" class="form-input" placeholder="e.g. Friday 8 PM on Google Meet" />
          </div>
        </div>

        <div class="form-group" style="margin-bottom:0">
          <label class="form-label" for="barterMessage">Personal Note</label>
          <textarea id="barterMessage" class="form-textarea" rows="3" placeholder="Share what you'd like to focus on and how you can help them too..."></textarea>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:18px">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-primary" id="submitBarterBtn">${icon('exchange')} Send Barter Proposal</button>
        </div>
      </form>
    `,
    onMount(dialog) {
      const form = dialog.querySelector('#proposeBarterForm');
      const offerWrap = dialog.querySelector('#offeredSkillWrap');
      const offerInput = dialog.querySelector('#barterOfferSkill');

      form.querySelectorAll('input[name="mode"]').forEach((radio) => {
        radio.addEventListener('change', () => {
          const isCredits = form.querySelector('input[name="mode"]:checked').value === 'credits';
          offerWrap.style.display = isCredits ? 'none' : '';
          offerInput.required = !isCredits;
        });
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#submitBarterBtn');
        btn.disabled = true;
        try {
          const mode = form.querySelector('input[name="mode"]:checked').value;
          await api.createBarter({
            recipientId: peer.id,
            mode,
            requestedSkill: dialog.querySelector('#barterReqSkill').value.trim(),
            offeredSkill: mode === 'credits' ? 'Barter Credits' : offerInput.value.trim(),
            hours: Number(dialog.querySelector('#barterHours').value),
            scheduleNote: dialog.querySelector('#barterSchedule').value.trim(),
            message: dialog.querySelector('#barterMessage').value.trim(),
          });
          closeModal();
          showToast(`Barter proposal sent to ${peer.fullName}!`, 'success');
          if (typeof onSuccess === 'function') onSuccess();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- Shared Rate & Review Modal ---------- */
export function openReviewModal(barter, partner, onSuccess) {
  let selectedRating = 5;

  openModal({
    title: `Rate Your Barter with ${partner.fullName}`,
    bodyHtml: `
      <form id="reviewForm">
        <div style="display:flex;align-items:center;gap:12px;margin-bottom:16px">
          ${renderAvatar(partner, 'md')}
          <div>
            <div style="font-weight:800">${esc(partner.fullName)}</div>
            <div style="font-size:0.84rem;color:var(--text-muted)">Skill Exchange: ${esc(barter.offeredSkill)} ↔ ${esc(barter.requestedSkill)}</div>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">Your Rating</label>
          <div class="star-picker" id="starPicker">
            ${[1, 2, 3, 4, 5]
              .map((n) => `<button type="button" class="active" data-star="${n}" aria-label="${n} stars">★</button>`)
              .join('')}
          </div>
        </div>

        <div class="form-group">
          <label class="form-label" for="reviewComment">Review Comment</label>
          <textarea id="reviewComment" class="form-textarea" rows="3" placeholder="How was the teaching session? What did you learn?" required></textarea>
        </div>

        <div style="display:flex;justify-content:flex-end;gap:10px">
          <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
          <button type="submit" class="btn btn-primary" id="submitReviewBtn">${icon('star')} Submit Review</button>
        </div>
      </form>
    `,
    onMount(dialog) {
      const buttons = [...dialog.querySelectorAll('#starPicker button')];
      const paint = () => {
        buttons.forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.star) <= selectedRating);
        });
      };
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          selectedRating = Number(btn.dataset.star);
          paint();
        });
      });

      dialog.querySelector('#reviewForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const btn = dialog.querySelector('#submitReviewBtn');
        btn.disabled = true;
        try {
          await api.createReview({
            barterId: barter.id,
            rating: selectedRating,
            comment: dialog.querySelector('#reviewComment').value.trim(),
          });
          closeModal();
          showToast('Review published! Reputation updated.', 'success');
          if (typeof onSuccess === 'function') onSuccess();
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    },
  });
}

/* ---------- Public Peer Profile Quick-View Modal ---------- */
export async function openPeerProfileModal(userId, ctx) {
  openModal({
    title: 'Member Profile',
    size: 'lg',
    bodyHtml: '<div class="loader-wrap"><div class="spinner"></div></div>',
  });

  try {
    const data = await api.userProfile(userId);
    const { user, match, reviews } = data;
    const isSelf = ctx.state.user && user.id === ctx.state.user.id;

    openModal({
      title: user.fullName,
      size: 'lg',
      bodyHtml: `
        <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:center;margin-bottom:20px">
          ${renderAvatar(user, 'lg')}
          <div style="flex:1;min-width:200px">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h2 style="margin:0;font-size:1.35rem">${esc(user.fullName)}</h2>
              ${user.isVerified ? `<span class="chip chip-teach">${icon('shield')} Verified</span>` : ''}
              ${match?.isMutual ? `<span class="match-ring mutual">⚡ ${match.score}% Mutual Match</span>` : ''}
            </div>
            <div style="color:var(--text-secondary);font-size:0.9rem;margin-top:4px">
              ${esc([user.department, user.university].filter(Boolean).join(' • ') || 'Campus Student')}
            </div>
            <div class="meta-row" style="margin-top:8px">
              <span>${icon('star')} ${user.stats.avgRating || 'New'} (${user.stats.reviewCount} reviews)</span>
              <span>${icon('repeat')} ${user.stats.completedBarters} completed swaps</span>
              <span>${icon('clock')} ${esc(user.availability || 'Flexible')}</span>
            </div>
          </div>
          ${
            !isSelf
              ? `<div style="display:flex;gap:8px">
                   <button class="btn btn-primary btn-sm" id="modalProposeBtn">${icon('exchange')} Propose Barter</button>
                   <button class="btn btn-secondary btn-sm" id="modalChatBtn">${icon('message')} Message</button>
                 </div>`
              : ''
          }
        </div>

        ${user.bio ? `<p style="margin:0 0 18px;color:var(--text-secondary)">${esc(user.bio)}</p>` : ''}

        <div class="form-row" style="margin-bottom:18px">
          <div class="card" style="padding:14px">
            <div class="peer-skill-row-label">Can Teach</div>
            <div class="chips">${user.teachSkills.map((s) => `<span class="chip chip-teach">${esc(s)}</span>`).join('') || '<span class="form-hint">None listed</span>'}</div>
          </div>
          <div class="card" style="padding:14px">
            <div class="peer-skill-row-label">Wants to Learn</div>
            <div class="chips">${user.learnSkills.map((s) => `<span class="chip chip-learn">${esc(s)}</span>`).join('') || '<span class="form-hint">None listed</span>'}</div>
          </div>
        </div>

        ${
          user.stats.badges.length
            ? `<div style="margin-bottom:18px">
                 <div class="peer-skill-row-label" style="margin-bottom:8px">Earned Badges</div>
                 <div class="chips">${user.stats.badges.map((b) => `<span class="chip chip-${b.tone === 'emerald' ? 'teach' : b.tone}">${icon(b.icon)} ${esc(b.label)}</span>`).join('')}</div>
               </div>`
            : ''
        }

        <div>
          <div class="peer-skill-row-label" style="margin-bottom:8px">Reviews (${reviews.length})</div>
          ${
            reviews.length
              ? `<div class="stack-md">${reviews
                  .map(
                    (r) => `
                  <div class="review-card">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px">
                      <div style="display:flex;align-items:center;gap:8px">
                        ${renderAvatar(r.reviewer, 'xs')}
                        <strong style="font-size:0.88rem">${esc(r.reviewer.fullName)}</strong>
                        ${r.skillTag ? `<span class="chip chip-teach">${esc(r.skillTag)}</span>` : ''}
                      </div>
                      <div>${renderStars(r.rating)}</div>
                    </div>
                    <p style="margin:0;font-size:0.86rem;color:var(--text-secondary)">${esc(r.comment)}</p>
                  </div>`
                  )
                  .join('')}</div>`
              : '<p class="form-hint">No reviews yet.</p>'
          }
        </div>
      `,
      onMount(dialog) {
        dialog.querySelector('#modalProposeBtn')?.addEventListener('click', () => {
          openProposeBarterModal({ ...user, match }, ctx.state.user, () => ctx.refreshSession());
        });
        dialog.querySelector('#modalChatBtn')?.addEventListener('click', async () => {
          try {
            const { conversation } = await api.startConversation(user.id);
            closeModal();
            ctx.navigate(`/chat?c=${conversation.id}`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      },
    });
  } catch (err) {
    closeModal();
    showToast(err.message, 'error');
  }
}
