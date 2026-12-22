import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc,
  formatDate,
  showToast,
  openModal,
  openConfirmModal,
  closeModal,
  mountTagEditor,
} from '../ui.js';

const CAT_BADGE = {
  hackathon: { label: 'Hackathon', cls: 'chip-teach' },
  startup: { label: 'Startup', cls: 'chip-amber' },
  design: { label: 'Design', cls: 'chip-violet' },
  coding: { label: 'Coding / AI', cls: 'chip-learn' },
  competition: { label: 'Competition', cls: 'chip-learn' },
};

export async function renderCompetitions(container, ctx) {
  const filters = { category: '', q: '', bookmarked: false };

  container.innerHTML = `
    <div class="container page-shell">
      <div class="hub-switcher">
        <a href="/teams" data-link>${icon('users')} Teams</a>
        <a href="/competitions" data-link class="active">${icon('trophy')} Competitions</a>
      </div>

      <div class="page-head">
        <div>
          <h1 class="page-title">Competition &amp; Hackathon Hub</h1>
          <p class="page-subtitle">Discover student hackathons, datathons, designathons, and pitch cups — then form a team in one click.</p>
        </div>
        ${
          ctx.state.user
            ? `<button type="button" class="btn btn-primary" id="openPostCompBtn">${icon('plus')} Post Competition</button>`
            : `<a class="btn btn-primary" href="/login" data-link>${icon('plus')} Sign In to Post</a>`
        }
      </div>

      <div class="filter-bar">
        <div class="search-box">
          ${icon('search')}
          <input type="text" id="compSearch" class="form-input" placeholder="Search hackathons, organizers, prizes, or topics..." />
        </div>
        <select id="compCategory" class="form-select" style="width:auto;min-width:170px">
          <option value="">All Categories</option>
          <option value="hackathon">Hackathon</option>
          <option value="startup">Startup</option>
          <option value="design">Design</option>
          <option value="coding">Coding / AI</option>
          <option value="competition">General Competition</option>
        </select>
        ${
          ctx.state.user
            ? `<label class="btn btn-secondary" style="cursor:pointer;user-select:none">
                 <input type="checkbox" id="compBookmarked" style="accent-color:var(--accent)" />
                 Saved Only
               </label>`
            : ''
        }
      </div>

      <div id="compList"><div class="loader-wrap"><div class="spinner"></div></div></div>
    </div>
  `;

  const listEl = container.querySelector('#compList');

  async function loadCompetitions() {
    listEl.innerHTML = `<div class="loader-wrap"><div class="spinner"></div></div>`;
    try {
      const data = await api.listCompetitions({
        category: filters.category,
        q: filters.q,
        bookmarked: filters.bookmarked ? 'true' : '',
      });
      const items = data.competitions || [];

      if (!items.length) {
        listEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">${icon('trophy')}</div>
            <h3>No competitions matched</h3>
            <p>Try broadening your search or post an upcoming campus competition for everyone.</p>
          </div>
        `;
        return;
      }

      listEl.innerHTML = `<div class="cards-grid">${items.map((c) => renderCompCard(c, ctx.state.user)).join('')}</div>`;

      listEl.querySelectorAll('[data-bookmark]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!ctx.state.user) {
            showToast('Sign in to bookmark competitions.', 'info');
            return ctx.navigate('/login');
          }
          try {
            const res = await api.toggleBookmark(Number(btn.dataset.bookmark));
            showToast(res.bookmarked ? 'Saved to your bookmarks.' : 'Removed from bookmarks.', 'info');
            await loadCompetitions();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      listEl.querySelectorAll('[data-form-team]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!ctx.state.user) {
            showToast('Sign in to form a team.', 'info');
            return ctx.navigate('/login');
          }
          const qs = new URLSearchParams({
            create: '1',
            compId: btn.dataset.formTeam,
            compTitle: btn.dataset.compTitle,
            deadline: btn.dataset.deadline || '',
          });
          ctx.navigate(`/teams?${qs.toString()}`);
        });
      });

      listEl.querySelectorAll('[data-view-teams]').forEach((btn) => {
        btn.addEventListener('click', () => {
          ctx.navigate(`/teams?competitionId=${btn.dataset.viewTeams}`);
        });
      });

      listEl.querySelectorAll('[data-delete-comp]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openConfirmModal({
            title: 'Delete Competition?',
            message: 'Remove this competition listing from the hub?',
            confirmLabel: 'Delete',
            danger: true,
            onConfirm: async () => {
              await api.deleteCompetition(Number(btn.dataset.deleteComp));
              showToast('Competition removed.', 'info');
              await loadCompetitions();
            },
          });
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state"><h3>Failed to load competitions</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function openPostCompModal() {
    const defaultDeadline = new Date(Date.now() + 14 * 86400000).toISOString().split('T')[0];

    openModal({
      title: 'Post a Competition or Hackathon',
      size: 'lg',
      bodyHtml: `
        <form id="postCompForm">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="cTitle">Event Title</label>
              <input id="cTitle" class="form-input" placeholder="e.g. National AI Hackathon 2026" required minlength="3" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cCategory">Category</label>
              <select id="cCategory" class="form-select">
                <option value="hackathon">Hackathon</option>
                <option value="startup">Startup</option>
                <option value="design">Design</option>
                <option value="coding">Coding / AI</option>
                <option value="competition">General Competition</option>
              </select>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="cOrg">Organizer</label>
              <input id="cOrg" class="form-input" placeholder="e.g. BUET CSE / IEEE Student Branch" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cPrize">Prize / Reward</label>
              <input id="cPrize" class="form-input" placeholder="e.g. 100,000 BDT + Mentorship" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="cDesc">Description</label>
            <textarea id="cDesc" class="form-textarea" rows="3" placeholder="Share challenge tracks, eligibility, and key details..." required minlength="10"></textarea>
          </div>

          <div class="form-row-3">
            <div class="form-group">
              <label class="form-label" for="cDeadline">Registration Deadline</label>
              <input id="cDeadline" type="date" class="form-input" value="${esc(defaultDeadline)}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="cLocation">Location / Format</label>
              <input id="cLocation" class="form-input" value="Hybrid / Online" />
            </div>
            <div class="form-group">
              <label class="form-label" for="cMaxTeam">Max Team Size</label>
              <input id="cMaxTeam" type="number" class="form-input" min="1" max="10" value="4" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="cUrl">Registration Link (Optional)</label>
            <input id="cUrl" type="url" class="form-input" placeholder="https://..." />
          </div>

          <div class="form-group">
            <label class="form-label">Relevant Skill Tags</label>
            <div id="compTagsEditor"></div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px">
            <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary" id="submitCompBtn">${icon('trophy')} Publish Event</button>
          </div>
        </form>
      `,
      onMount(dialog) {
        const tagEditor = mountTagEditor(dialog.querySelector('#compTagsEditor'), [], 'chip-teach', 'e.g. AI, Web Dev, Figma');
        dialog.querySelector('#postCompForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = dialog.querySelector('#submitCompBtn');
          btn.disabled = true;
          try {
            await api.createCompetition({
              title: dialog.querySelector('#cTitle').value.trim(),
              category: dialog.querySelector('#cCategory').value,
              organizer: dialog.querySelector('#cOrg').value.trim(),
              prize: dialog.querySelector('#cPrize').value.trim(),
              description: dialog.querySelector('#cDesc').value.trim(),
              deadline: dialog.querySelector('#cDeadline').value,
              location: dialog.querySelector('#cLocation').value.trim(),
              maxTeamSize: Number(dialog.querySelector('#cMaxTeam').value),
              externalUrl: dialog.querySelector('#cUrl').value.trim(),
              tags: tagEditor.getTags(),
            });
            closeModal();
            showToast('Competition published to the hub!', 'success');
            await loadCompetitions();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      },
    });
  }

  container.querySelector('#openPostCompBtn')?.addEventListener('click', openPostCompModal);

  let debounce = null;
  container.querySelector('#compSearch').addEventListener('input', (e) => {
    filters.q = e.target.value.trim();
    clearTimeout(debounce);
    debounce = setTimeout(loadCompetitions, 220);
  });
  container.querySelector('#compCategory').addEventListener('change', (e) => {
    filters.category = e.target.value;
    loadCompetitions();
  });
  container.querySelector('#compBookmarked')?.addEventListener('change', (e) => {
    filters.bookmarked = e.target.checked;
    loadCompetitions();
  });

  await loadCompetitions();
}

function renderCompCard(c, currentUser) {
  const cat = CAT_BADGE[c.category] || CAT_BADGE.hackathon;
  return `
    <article class="card card-hover comp-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
        <span class="chip ${cat.cls}">${esc(cat.label)}</span>
        <button type="button" class="icon-btn" style="width:32px;height:32px;${c.isBookmarked ? 'color:var(--amber);border-color:rgba(251,191,36,0.4)' : ''}" data-bookmark="${c.id}" aria-label="Bookmark competition" title="Save competition">
          ${icon('bookmark')}
        </button>
      </div>

      <div>
        <h3 style="margin:0 0 4px;font-size:1.12rem">${esc(c.title)}</h3>
        <div style="font-size:0.8rem;color:var(--text-muted)">by ${esc(c.organizer || c.creatorName)}</div>
      </div>

      <p style="margin:0;font-size:0.88rem;color:var(--text-secondary)">${esc(c.description)}</p>

      <div class="meta-row">
        <span style="color:var(--amber);font-weight:700">${icon('trophy')} ${esc(c.prize)}</span>
        <span>${icon('calendar')} Due ${esc(formatDate(c.deadline))}</span>
        <span>${icon('mapPin')} ${esc(c.location)}</span>
        <span>${icon('users')} Up to ${c.maxTeamSize}</span>
      </div>

      <div class="chips">
        ${c.tags.map((t) => `<span class="chip">${esc(t)}</span>`).join('')}
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:auto;padding-top:8px">
        <button type="button" class="btn btn-primary btn-sm" data-form-team="${c.id}" data-comp-title="${esc(c.title)}" data-deadline="${esc(c.deadline)}">
          ${icon('plus')} Form Team
        </button>
        <button type="button" class="btn btn-secondary btn-sm" data-view-teams="${c.id}">
          ${icon('users')} Teams (${c.teamCount})
        </button>
        ${
          c.externalUrl
            ? `<a class="btn btn-ghost btn-sm" href="${esc(c.externalUrl)}" target="_blank" rel="noopener noreferrer">${icon('external')} Info</a>`
            : ''
        }
        ${
          c.isCreator
            ? `<button type="button" class="btn btn-danger btn-sm" data-delete-comp="${c.id}" aria-label="Delete competition" style="margin-left:auto">${icon('trash')}</button>`
            : ''
        }
      </div>
    </article>
  `;
}
