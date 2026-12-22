import { api } from '../api.js';
import { icon } from '../icons.js';
import { renderUniversityDatalist } from '../universities.js';
import {
  esc,
  renderAvatar,
  formatDate,
  showToast,
  openModal,
  openConfirmModal,
  closeModal,
  mountTagEditor,
  openPeerProfileModal,
} from '../ui.js';

const TYPE_LABELS = {
  hackathon: { label: 'Hackathon', cls: 'chip-teach' },
  startup: { label: 'Startup', cls: 'chip-amber' },
  competition: { label: 'Competition', cls: 'chip-learn' },
  project: { label: 'Group Project', cls: 'chip-violet' },
};

export async function renderTeams(container, ctx) {
  const params = new URLSearchParams(window.location.search);
  const state = {
    tab: 'all',
    type: '',
    q: '',
    competitionId: params.get('competitionId') || '',
  };
  let competitions = [];

  container.innerHTML = `
    <div class="container page-shell">
      <div class="hub-switcher">
        <a href="/teams" data-link class="active">${icon('users')} Teams</a>
        <a href="/competitions" data-link>${icon('trophy')} Competitions</a>
      </div>

      <div class="page-head">
        <div>
          <h1 class="page-title">Team Formation Hub</h1>
          <p class="page-subtitle">Find complementary teammates for hackathons, startups, and campus projects — or post your own circular.</p>
        </div>
        ${
          ctx.state.user
            ? `<button type="button" class="btn btn-primary" id="openCreateTeamBtn">${icon('plus')} Create Team</button>`
            : `<a class="btn btn-primary" href="/login" data-link>${icon('plus')} Sign In to Create Team</a>`
        }
      </div>

      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px;margin-bottom:16px">
        <div class="tabs" id="teamTabs">
          <button type="button" class="tab-btn active" data-tab="all">All Teams</button>
          ${ctx.state.user ? `<button type="button" class="tab-btn" data-tab="matched">Matches My Skills</button>` : ''}
          ${ctx.state.user ? `<button type="button" class="tab-btn" data-tab="mine">My Teams</button>` : ''}
        </div>
        ${
          state.competitionId
            ? `<button type="button" class="btn btn-ghost btn-sm" id="clearCompFilter">${icon('x')} Clear Competition Filter</button>`
            : ''
        }
      </div>

      <div class="filter-bar">
        <div class="search-box">
          ${icon('search')}
          <input type="text" id="teamSearch" class="form-input" placeholder="Search teams, skills needed, or competitions..." />
        </div>
        <select id="teamTypeFilter" class="form-select" style="width:auto;min-width:170px">
          <option value="">All Categories</option>
          <option value="hackathon">Hackathon</option>
          <option value="startup">Startup</option>
          <option value="competition">Competition</option>
          <option value="project">Group Project</option>
        </select>
      </div>

      <div id="teamsList"><div class="loader-wrap"><div class="spinner"></div></div></div>
    </div>
  `;

  const listEl = container.querySelector('#teamsList');

  try {
    const compRes = await api.listCompetitions();
    competitions = compRes.competitions || [];
  } catch {
    competitions = [];
  }

  async function loadTeams() {
    listEl.innerHTML = `<div class="loader-wrap"><div class="spinner"></div></div>`;
    try {
      const data = await api.listTeams({
        type: state.type,
        q: state.q,
        mine: state.tab === 'mine' ? 'true' : '',
        competitionId: state.competitionId,
      });
      let teams = data.teams || [];
      if (state.tab === 'matched') {
        teams = teams.filter((t) => t.matchingSkills.length > 0 && !t.isMember && t.status === 'open');
      }

      if (!teams.length) {
        listEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">${icon('users')}</div>
            <h3>No teams found</h3>
            <p>${state.tab === 'matched' ? 'No open teams currently match your listed teaching skills — try browsing All Teams or adding more skills to your profile.' : 'Be the first to form a team and recruit skilled teammates!'}</p>
            ${ctx.state.user ? `<button type="button" class="btn btn-primary" id="emptyCreateTeamBtn">${icon('plus')} Create a Team</button>` : ''}
          </div>
        `;
        listEl.querySelector('#emptyCreateTeamBtn')?.addEventListener('click', () => openCreateTeamModal());
        return;
      }

      listEl.innerHTML = `<div class="cards-grid">${teams.map((t) => renderTeamCard(t, ctx.state.user)).join('')}</div>`;
      const teamMap = new Map(teams.map((t) => [t.id, t]));

      listEl.querySelectorAll('[data-apply-team]').forEach((btn) => {
        btn.addEventListener('click', () => {
          if (!ctx.state.user) {
            showToast('Sign in to apply to teams.', 'info');
            ctx.navigate('/login');
            return;
          }
          const team = teamMap.get(Number(btn.dataset.applyTeam));
          if (team) openApplyModal(team);
        });
      });

      listEl.querySelectorAll('[data-review-app]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          try {
            const teamId = Number(btn.dataset.teamId);
            const appId = Number(btn.dataset.reviewApp);
            const decision = btn.dataset.decision;
            await api.reviewApplication(teamId, appId, decision);
            showToast(decision === 'approve' ? 'Member added to team!' : 'Application rejected.', 'success');
            await loadTeams();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });

      listEl.querySelectorAll('[data-leave-team]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openConfirmModal({
            title: 'Leave This Team?',
            message: 'You will be removed from the team roster and free up a spot.',
            confirmLabel: 'Leave Team',
            danger: true,
            onConfirm: async () => {
              await api.leaveTeam(Number(btn.dataset.leaveTeam));
              showToast('You left the team.', 'info');
              await loadTeams();
            },
          });
        });
      });

      listEl.querySelectorAll('[data-toggle-team-status]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          btn.disabled = true;
          const next = btn.dataset.nextStatus;
          try {
            await api.updateTeamStatus(Number(btn.dataset.toggleTeamStatus), next);
            showToast(next === 'closed' ? 'Recruitment closed for this team.' : 'Team reopened for applications!', 'success');
            await loadTeams();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      });

      listEl.querySelectorAll('[data-delete-team]').forEach((btn) => {
        btn.addEventListener('click', () => {
          openConfirmModal({
            title: 'Delete Team Circular?',
            message: 'This permanently deletes this team and all pending applications.',
            confirmLabel: 'Delete Team',
            danger: true,
            onConfirm: async () => {
              await api.deleteTeam(Number(btn.dataset.deleteTeam));
              showToast('Team deleted.', 'info');
              await loadTeams();
            },
          });
        });
      });

      listEl.querySelectorAll('[data-msg-leader]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          if (!ctx.state.user) return ctx.navigate('/login');
          try {
            const { conversation } = await api.startConversation(Number(btn.dataset.msgLeader));
            ctx.navigate(`/chat?c=${conversation.id}`);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });

      listEl.querySelectorAll('[data-view-peer]').forEach((el) => {
        el.addEventListener('click', () => {
          if (ctx.state.user) openPeerProfileModal(Number(el.dataset.viewPeer), ctx);
        });
      });
    } catch (err) {
      listEl.innerHTML = `<div class="empty-state"><h3>Failed to load teams</h3><p>${esc(err.message)}</p></div>`;
    }
  }

  function openApplyModal(team) {
    openModal({
      title: `Apply to ${team.name}`,
      bodyHtml: `
        <form id="applyTeamForm">
          <p style="margin:0 0 14px;color:var(--text-secondary);font-size:0.9rem">
            Needed skills: <strong>${esc(team.skillsNeeded.join(', ') || 'Open roles')}</strong>
          </p>
          <div class="form-group">
            <label class="form-label" for="appRole">Role / Skill You Bring</label>
            <input id="appRole" class="form-input" list="teamRoleHints" value="${esc(team.matchingSkills[0] || team.skillsNeeded[0] || '')}" placeholder="e.g. React Frontend, UI/UX Design" required />
            <datalist id="teamRoleHints">
              ${team.skillsNeeded.map((s) => `<option value="${esc(s)}"></option>`).join('')}
            </datalist>
          </div>
          <div class="form-group">
            <label class="form-label" for="appPitch">Short Pitch ${team.requirePortfolio ? '(Include portfolio/GitHub link)' : '(Optional)'}</label>
            <textarea id="appPitch" class="form-textarea" rows="3" placeholder="Tell the leader about your relevant experience and availability..." ${team.requirePortfolio ? 'required' : ''}></textarea>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:10px">
            <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary" id="submitAppBtn">${icon('send')} Submit Application</button>
          </div>
        </form>
      `,
      onMount(dialog) {
        dialog.querySelector('#applyTeamForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = dialog.querySelector('#submitAppBtn');
          btn.disabled = true;
          try {
            await api.applyTeam(team.id, {
              skillRole: dialog.querySelector('#appRole').value.trim(),
              pitch: dialog.querySelector('#appPitch').value.trim(),
            });
            closeModal();
            showToast(`Application sent to ${team.name}!`, 'success');
            await loadTeams();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      },
    });
  }

  function openCreateTeamModal(prefill = {}) {
    const defaultDeadline = prefill.deadline || new Date(Date.now() + 10 * 86400000).toISOString().split('T')[0];

    openModal({
      title: 'Create a New Team Circular',
      size: 'lg',
      bodyHtml: `
        <form id="createTeamForm">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="tName">Team / Project Name</label>
              <input id="tName" class="form-input" placeholder="e.g. CodeBreakers" required minlength="2" />
            </div>
            <div class="form-group">
              <label class="form-label" for="tType">Category</label>
              <select id="tType" class="form-select">
                <option value="hackathon">Hackathon</option>
                <option value="startup">Startup</option>
                <option value="competition">Competition</option>
                <option value="project">Group Project</option>
              </select>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="tCompSelect">Link to Competition (Optional)</label>
              <select id="tCompSelect" class="form-select">
                <option value="">None / Custom Event</option>
                ${competitions
                  .map(
                    (c) =>
                      `<option value="${c.id}" ${String(prefill.compId) === String(c.id) ? 'selected' : ''}>${esc(c.title)}</option>`
                  )
                  .join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="tCompName">Or Custom Event Name</label>
              <input id="tCompName" class="form-input" value="${esc(prefill.compTitle || '')}" placeholder="e.g. NASA Space Apps" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label" for="tDesc">Project Pitch &amp; Goals</label>
            <textarea id="tDesc" class="form-textarea" rows="3" placeholder="What are you building and who are you looking for?" required minlength="10"></textarea>
          </div>

          <div class="form-group">
            <label class="form-label">Skills Needed</label>
            <div id="teamSkillsEditor"></div>
          </div>

          <div class="form-row-3">
            <div class="form-group">
              <label class="form-label" for="tSize">Max Team Size</label>
              <select id="tSize" class="form-select">
                <option value="2">2 members</option>
                <option value="3">3 members</option>
                <option value="4" selected>4 members</option>
                <option value="5">5 members</option>
                <option value="6">6 members</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label" for="tDeadline">Apply Deadline</label>
              <input id="tDeadline" type="date" class="form-input" value="${esc(defaultDeadline)}" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="tUni">Campus Scope</label>
              <input id="tUni" class="form-input" list="bdUniversitiesTeam" placeholder="Any University (or pick a campus)" />
              ${renderUniversityDatalist('bdUniversitiesTeam')}
            </div>
          </div>

          <label style="display:flex;align-items:center;gap:8px;font-size:0.86rem;color:var(--text-secondary);margin-bottom:18px;cursor:pointer">
            <input type="checkbox" id="tPortfolio" style="accent-color:var(--accent)" />
            Require applicants to share a portfolio/GitHub note
          </label>

          <div style="display:flex;justify-content:flex-end;gap:10px">
            <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
            <button type="submit" class="btn btn-primary" id="submitTeamBtn">${icon('sparkles')} Publish Team</button>
          </div>
        </form>
      `,
      onMount(dialog) {
        const skillsEditor = mountTagEditor(
          dialog.querySelector('#teamSkillsEditor'),
          [],
          'chip-learn',
          'Add needed skill (e.g. React, UI/UX, Python)'
        );

        const compSelect = dialog.querySelector('#tCompSelect');
        const compNameInput = dialog.querySelector('#tCompName');
        compSelect.addEventListener('change', () => {
          const picked = competitions.find((c) => String(c.id) === compSelect.value);
          if (picked) compNameInput.value = picked.title;
        });

        dialog.querySelector('#createTeamForm').addEventListener('submit', async (e) => {
          e.preventDefault();
          const btn = dialog.querySelector('#submitTeamBtn');
          btn.disabled = true;
          try {
            await api.createTeam({
              name: dialog.querySelector('#tName').value.trim(),
              type: dialog.querySelector('#tType').value,
              competitionId: compSelect.value ? Number(compSelect.value) : null,
              competitionName: compNameInput.value.trim(),
              description: dialog.querySelector('#tDesc').value.trim(),
              skillsNeeded: skillsEditor.getTags(),
              maxSize: Number(dialog.querySelector('#tSize').value),
              deadline: dialog.querySelector('#tDeadline').value,
              university: dialog.querySelector('#tUni').value.trim() || 'Any University',
              requirePortfolio: dialog.querySelector('#tPortfolio').checked,
            });
            closeModal();
            showToast('Team created and listed in the hub!', 'success');
            await loadTeams();
          } catch (err) {
            showToast(err.message, 'error');
            btn.disabled = false;
          }
        });
      },
    });
  }

  container.querySelector('#openCreateTeamBtn')?.addEventListener('click', () => openCreateTeamModal());
  container.querySelector('#clearCompFilter')?.addEventListener('click', () => {
    state.competitionId = '';
    ctx.navigate('/teams');
  });

  container.querySelectorAll('#teamTabs .tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.tab = btn.dataset.tab;
      container.querySelectorAll('#teamTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
      loadTeams();
    });
  });

  let debounce = null;
  container.querySelector('#teamSearch').addEventListener('input', (e) => {
    state.q = e.target.value.trim();
    clearTimeout(debounce);
    debounce = setTimeout(loadTeams, 220);
  });
  container.querySelector('#teamTypeFilter').addEventListener('change', (e) => {
    state.type = e.target.value;
    loadTeams();
  });

  await loadTeams();

  if (params.get('create') === '1' && ctx.state.user) {
    openCreateTeamModal({
      compId: params.get('compId') || '',
      compTitle: params.get('compTitle') || '',
      deadline: params.get('deadline') || '',
    });
  }
}

function renderTeamCard(team, currentUser) {
  const typeMeta = TYPE_LABELS[team.type] || TYPE_LABELS.hackathon;
  const spotsLeft = Math.max(0, team.maxSize - team.memberCount);

  let actionHtml = '';
  if (team.isLeader) {
    const isClosed = team.status === 'closed';
    actionHtml = `
      <span class="chip chip-teach">${icon('shield')} Leader</span>
      <button type="button" class="btn btn-secondary btn-sm" data-toggle-team-status="${team.id}" data-next-status="${isClosed ? 'open' : 'closed'}">
        ${icon(isClosed ? 'unlock' : 'lock')} ${isClosed ? 'Reopen' : 'Close'}
      </button>
      <button type="button" class="btn btn-danger btn-sm" data-delete-team="${team.id}" style="margin-left:auto">${icon('trash')} Delete</button>
    `;
  } else if (team.isMember) {
    actionHtml = `
      <span class="chip chip-teach">${icon('check')} Member</span>
      <button type="button" class="btn btn-secondary btn-sm" data-msg-leader="${team.createdBy}">${icon('message')} Message Leader</button>
      <button type="button" class="btn btn-ghost btn-sm" data-leave-team="${team.id}">Leave</button>
    `;
  } else if (team.myApplication?.status === 'pending') {
    actionHtml = `
      <span class="status-pill status-pending">${icon('clock')} Application Pending</span>
      <button type="button" class="btn btn-secondary btn-sm" data-msg-leader="${team.createdBy}">${icon('message')} Message Leader</button>
    `;
  } else if (team.status === 'open' && spotsLeft > 0) {
    actionHtml = `
      <button type="button" class="btn btn-primary btn-sm" data-apply-team="${team.id}">${icon('plus')} Apply to Join</button>
      ${currentUser ? `<button type="button" class="btn btn-secondary btn-sm" data-msg-leader="${team.createdBy}">${icon('message')} Ask Leader</button>` : ''}
    `;
  } else {
    actionHtml = `<span class="status-pill status-full">Team Full</span>`;
  }

  return `
    <article class="card card-hover team-card">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
        <span class="chip ${typeMeta.cls}">${esc(typeMeta.label)}</span>
        <span class="status-pill status-${esc(team.status)}">${team.memberCount}/${team.maxSize} members</span>
      </div>

      <div>
        <h3 style="margin:0 0 4px;font-size:1.15rem">${esc(team.name)}</h3>
        ${team.competitionName ? `<div style="font-size:0.82rem;color:var(--cyan);font-weight:600">${icon('trophy')} ${esc(team.competitionName)}</div>` : ''}
      </div>

      <p style="margin:0;color:var(--text-secondary);font-size:0.88rem">${esc(team.description)}</p>

      ${
        team.matchingSkills.length
          ? `<div class="peer-match-callout">⚡ Matches your skills: <strong>${esc(team.matchingSkills.join(', '))}</strong></div>`
          : ''
      }

      <div>
        <div class="peer-skill-row-label">Looking For</div>
        <div class="chips">
          ${team.skillsNeeded.map((s) => `<span class="chip chip-learn">${esc(s)}</span>`).join('') || '<span class="form-hint">Open to all skills</span>'}
        </div>
      </div>

      <div class="meta-row">
        <span>${icon('calendar')} Due ${esc(formatDate(team.deadline))}</span>
        <span>${icon('graduation')} ${esc(team.university)}</span>
      </div>

      <div class="team-roster">
        ${team.members
          .map(
            (m) => `
          <span class="roster-pill" style="cursor:pointer" data-view-peer="${m.id}">
            ${renderAvatar(m, 'xs')}
            <span>${esc(m.fullName.split(' ')[0])}</span>
          </span>`
          )
          .join('')}
      </div>

      ${
        team.isLeader && team.applications.length
          ? `<div class="applicant-box">
               <div class="peer-skill-row-label" style="color:var(--accent);margin-bottom:6px">Pending Applications (${team.applications.length})</div>
               ${team.applications
                 .map(
                   (a) => `
                 <div class="applicant-item">
                   <div style="min-width:0;flex:1">
                     <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;cursor:pointer" data-view-peer="${a.userId}">
                       ${renderAvatar(a, 'xs')}
                       <strong style="font-size:0.86rem">${esc(a.fullName)}</strong>
                       <span class="chip chip-learn">${esc(a.skillRole)}</span>
                     </div>
                     ${a.pitch ? `<div style="font-size:0.78rem;color:var(--text-secondary);margin-top:4px">"${esc(a.pitch)}"</div>` : ''}
                   </div>
                   <div style="display:flex;gap:6px">
                     <button type="button" class="btn btn-primary btn-sm" data-team-id="${team.id}" data-review-app="${a.id}" data-decision="approve">${icon('check')}</button>
                     <button type="button" class="btn btn-danger btn-sm" data-team-id="${team.id}" data-review-app="${a.id}" data-decision="reject">${icon('x')}</button>
                   </div>
                 </div>`
                 )
                 .join('')}
             </div>`
          : ''
      }

      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:auto;padding-top:8px">
        ${actionHtml}
      </div>
    </article>
  `;
}
