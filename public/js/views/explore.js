import { api } from '../api.js';
import { icon } from '../icons.js';
import { esc, showToast, openProposeBarterModal, openPeerProfileModal } from '../ui.js';
import { BD_UNIVERSITIES } from '../universities.js';
import { renderMatchCard } from './dashboard.js';

export async function renderExplore(container, ctx) {
  const params = new URLSearchParams(window.location.search);
  const filters = {
    q: params.get('q') || '',
    skill: params.get('skill') || '',
    university: params.get('university') || '',
    mutual: params.get('mutual') === 'true',
  };
  let metaFilters = { universities: [], topSkills: [] };

  container.innerHTML = `
    <div class="container page-shell">
      <div class="page-head">
        <div>
          <h1 class="page-title">Explore Skill Matches</h1>
          <p class="page-subtitle">Discover students across Bangladesh universities who teach what you want to learn.</p>
        </div>
      </div>

      <div class="filter-bar">
        <div class="search-box">
          ${icon('search')}
          <input type="text" id="exploreSearch" class="form-input" value="${esc(filters.q)}" placeholder="Search by skill, name, bio, or university (e.g. NU, DU, BUET)..." />
        </div>
        <select id="exploreUni" class="form-select" style="width:auto;min-width:210px;max-width:100%">
          <option value="">All Universities (Bangladesh)</option>
        </select>
        <label class="btn btn-secondary" style="cursor:pointer;user-select:none">
          <input type="checkbox" id="exploreMutual" ${filters.mutual ? 'checked' : ''} style="accent-color:var(--accent)" />
          Mutual Swaps Only
        </label>
      </div>

      <div id="skillFilterChips" class="chips-scroll" style="margin-bottom:18px"></div>
      <div id="exploreResults"><div class="loader-wrap"><div class="spinner"></div></div></div>
    </div>
  `;

  const resultsEl = container.querySelector('#exploreResults');
  const uniSelect = container.querySelector('#exploreUni');
  const skillChipsEl = container.querySelector('#skillFilterChips');

  function populateUniversities(activeUnis = []) {
    const activeSet = new Set(activeUnis);
    const otherBdUnis = BD_UNIVERSITIES.filter((u) => !activeSet.has(u));
    uniSelect.innerHTML = `
      <option value="">All Universities (Bangladesh)</option>
      ${
        activeUnis.length
          ? `<optgroup label="Active Campuses on Barter">${activeUnis
              .map((u) => `<option value="${esc(u)}" ${filters.university === u ? 'selected' : ''}>${esc(u)}</option>`)
              .join('')}</optgroup>`
          : ''
      }
      <optgroup label="All Bangladesh Universities (incl. National University)">
        ${otherBdUnis
          .map((u) => `<option value="${esc(u)}" ${filters.university === u ? 'selected' : ''}>${esc(u)}</option>`)
          .join('')}
      </optgroup>
    `;
  }

  async function loadPeers() {
    resultsEl.innerHTML = `<div class="loader-wrap"><div class="spinner"></div></div>`;
    try {
      const data = await api.matches({
        q: filters.q,
        skill: filters.skill,
        university: filters.university,
        mutual: filters.mutual ? 'true' : '',
      });
      const peers = data.peers || [];

      if (metaFilters.universities.length === 0 && data.filters) {
        metaFilters = data.filters;
        populateUniversities(metaFilters.universities);
        renderSkillChips();
      }

      if (!peers.length) {
        resultsEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">${icon('search')}</div>
            <h3>No matching peers found</h3>
            <p>Try clearing one of your filters or search for a broader skill keyword.</p>
            <button type="button" class="btn btn-secondary" id="clearExploreBtn">Reset Filters</button>
          </div>
        `;
        resultsEl.querySelector('#clearExploreBtn').addEventListener('click', () => {
          filters.q = '';
          filters.skill = '';
          filters.university = '';
          filters.mutual = false;
          container.querySelector('#exploreSearch').value = '';
          uniSelect.value = '';
          container.querySelector('#exploreMutual').checked = false;
          renderSkillChips();
          loadPeers();
        });
        return;
      }

      resultsEl.innerHTML = `<div class="cards-grid">${peers.map((p) => renderMatchCard(p)).join('')}</div>`;
      const peerMap = new Map(peers.map((p) => [p.id, p]));

      resultsEl.querySelectorAll('[data-propose-peer]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const peer = peerMap.get(Number(btn.dataset.proposePeer));
          if (peer) openProposeBarterModal(peer, ctx.state.user, () => ctx.refreshSession());
        });
      });
      resultsEl.querySelectorAll('[data-chat-peer]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const { conversation } = await api.startConversation(Number(btn.dataset.chatPeer));
            ctx.navigate(`/chat?c=${conversation.id}`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
      resultsEl.querySelectorAll('[data-view-peer]').forEach((el) => {
        el.addEventListener('click', () => openPeerProfileModal(Number(el.dataset.viewPeer), ctx));
      });
    } catch (err) {
      resultsEl.innerHTML = `<div class="empty-state"><h3>Error loading peers</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function renderSkillChips() {
    const allChip = `<button type="button" class="chip ${!filters.skill ? 'chip-teach' : ''}" data-skill-chip="" style="${!filters.skill ? 'border-color:var(--accent);background:var(--accent-soft);color:var(--accent)' : ''}">All Skills</button>`;
    const skillChips = metaFilters.topSkills
      .map(
        (s) =>
          `<button type="button" class="chip ${filters.skill.toLowerCase() === s.toLowerCase() ? 'chip-teach' : ''}" data-skill-chip="${esc(s)}" style="${filters.skill.toLowerCase() === s.toLowerCase() ? 'border-color:var(--accent);background:var(--accent-soft);color:var(--accent)' : ''}">${esc(s)}</button>`
      )
      .join('');
    skillChipsEl.innerHTML = allChip + skillChips;
    skillChipsEl.querySelectorAll('[data-skill-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        filters.skill = btn.dataset.skillChip;
        renderSkillChips();
        loadPeers();
      });
    });
  }

  let debounceTimer = null;
  container.querySelector('#exploreSearch').addEventListener('input', (e) => {
    filters.q = e.target.value.trim();
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(loadPeers, 220);
  });
  uniSelect.addEventListener('change', (e) => {
    filters.university = e.target.value;
    loadPeers();
  });
  container.querySelector('#exploreMutual').addEventListener('change', (e) => {
    filters.mutual = e.target.checked;
    loadPeers();
  });

  await loadPeers();
}
