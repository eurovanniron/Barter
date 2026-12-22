import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc,
  renderAvatar,
  showToast,
  timeAgo,
  openProposeBarterModal,
  openPeerProfileModal,
} from '../ui.js';

export async function renderDashboard(container, ctx) {
  container.innerHTML = `<div class="loader-wrap"><div class="spinner"></div></div>`;

  try {
    const [matchData, barterData, notifData, teamData] = await Promise.all([
      api.matches(),
      api.listBarters(),
      api.listNotifications(),
      api.listTeams({ mine: 'true' }),
    ]);

    const me = ctx.state.user;
    const peers = matchData.peers || [];
    const barters = barterData.barters || [];
    const notifications = notifData.notifications || [];
    const myTeams = teamData.teams || [];

    const mutualCount = peers.filter((p) => p.match?.isMutual).length;
    const pendingIncoming = barters.filter((b) => b.status === 'pending' && b.direction === 'incoming');
    const activeSwaps = barters.filter((b) => b.status === 'accepted');
    const completedSwaps = barters.filter((b) => b.status === 'completed');

    // Profile completeness nudge (shown only until user finishes bio + skills)
    const checks = [
      Boolean(me.university),
      Boolean(me.bio && me.bio.length >= 10),
      me.teachSkills.length > 0,
      me.learnSkills.length > 0,
    ];
    const completeness = Math.round((checks.filter(Boolean).length / checks.length) * 100);

    container.innerHTML = `
      <div class="container page-shell">
        <div class="page-head">
          <div>
            <h1 class="page-title">Welcome back, ${esc(me.fullName.split(' ')[0])}</h1>
            <p class="page-subtitle">
              ${esc([me.department, me.university].filter(Boolean).join(' • ') || 'Campus Skill Exchanger')}
              — Here is your cashless barter hub.
            </p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            <a class="btn btn-primary" href="/explore" data-link>${icon('compass')} Find Skill Matches</a>
            <a class="btn btn-secondary" href="/teams?create=1" data-link>${icon('plus')} Create Team</a>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="card kpi-card">
            <div class="kpi-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('coins')}</div>
            <div>
              <div class="kpi-val">${me.credits} cr</div>
              <div class="kpi-lbl">Barter Time Credits</div>
            </div>
          </div>
          <div class="card kpi-card">
            <div class="kpi-icon" style="background:var(--sage-soft);color:var(--sage)">${icon('sparkles')}</div>
            <div>
              <div class="kpi-val">${mutualCount}</div>
              <div class="kpi-lbl">Mutual Matches</div>
            </div>
          </div>
          <div class="card kpi-card">
            <div class="kpi-icon" style="background:var(--cyan-soft);color:var(--cyan)">${icon('repeat')}</div>
            <div>
              <div class="kpi-val">${activeSwaps.length} / ${completedSwaps.length}</div>
              <div class="kpi-lbl">Active / Completed Swaps</div>
            </div>
          </div>
          <div class="card kpi-card">
            <div class="kpi-icon" style="background:var(--violet-soft);color:var(--violet)">${icon('star')}</div>
            <div>
              <div class="kpi-val">${me.stats?.avgRating ? `${me.stats.avgRating} ★` : 'New'}</div>
              <div class="kpi-lbl">${me.stats?.reviewCount || 0} Peer Reviews</div>
            </div>
          </div>
        </div>

        <div class="dash-grid">
          <div class="stack-lg">
            ${
              completeness < 100
                ? `<section class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;border-color:var(--border-focus)">
                     <div style="flex:1;min-width:200px">
                       <div style="font-weight:800;font-size:0.94rem">Complete your profile (${completeness}%)</div>
                       <div style="font-size:0.82rem;color:var(--text-secondary);margin-top:2px">Add your bio and skills so students across Bangladesh can match with you!</div>
                     </div>
                     <a class="btn btn-primary btn-sm" href="/profile" data-link>Finish Profile →</a>
                   </section>`
                : ''
            }
            ${
              pendingIncoming.length
                ? `<section class="card" style="border-color:var(--border-focus)">
                     <div class="section-bar">
                       <h2>${icon('zap')} Incoming Barter Requests (${pendingIncoming.length})</h2>
                       <a class="btn btn-ghost btn-sm" href="/barters" data-link>Manage All</a>
                     </div>
                     <div class="stack-md">
                       ${pendingIncoming
                         .map(
                           (b) => `
                         <div class="card" style="padding:14px;background:var(--bg-surface-2)">
                           <div class="barter-head">
                             <div style="display:flex;align-items:center;gap:10px;cursor:pointer" data-view-peer="${b.requester.id}">
                               ${renderAvatar(b.requester, 'sm')}
                               <div>
                                 <div style="font-weight:800;font-size:0.94rem">${esc(b.requester.fullName)}</div>
                                 <div style="font-size:0.8rem;color:var(--text-muted)">
                                   ${
                                     b.mode === 'credits'
                                       ? `Offers <strong>${b.hours} Barter Credit(s)</strong> to learn <strong>${esc(b.requestedSkill)}</strong>`
                                       : `Offers <strong>${esc(b.offeredSkill)}</strong> ↔ Wants <strong>${esc(b.requestedSkill)}</strong> (${b.hours}h)`
                                   }
                                 </div>
                               </div>
                             </div>
                             <div style="display:flex;gap:6px">
                               <button class="btn btn-primary btn-sm" data-quick-barter="${b.id}" data-action="accept">${icon('check')} Accept</button>
                               <button class="btn btn-danger btn-sm" data-quick-barter="${b.id}" data-action="decline">${icon('x')} Decline</button>
                             </div>
                           </div>
                           ${b.message ? `<p style="margin:8px 0 0;font-size:0.84rem;color:var(--text-secondary)">"${esc(b.message)}"</p>` : ''}
                         </div>`
                         )
                         .join('')}
                     </div>
                   </section>`
                : ''
            }

            <section class="card">
              <div class="section-bar">
                <h2>Top Skill Matches For You</h2>
                <a class="btn btn-ghost btn-sm" href="/explore" data-link>See All (${peers.length}) ${icon('arrowRight')}</a>
              </div>

              ${
                peers.length
                  ? `<div class="cards-grid" style="grid-template-columns:repeat(auto-fill,minmax(265px,1fr))">
                       ${peers.slice(0, 4).map((p) => renderMatchCard(p)).join('')}
                     </div>`
                  : `<div class="empty-state">
                       <div class="empty-state-icon">${icon('compass')}</div>
                       <h3>Add your skills to get matched</h3>
                       <p>Tell us what you can teach and want to learn in your profile to unlock automatic mutual matches.</p>
                       <a class="btn btn-primary" href="/profile" data-link>Edit Profile Skills</a>
                     </div>`
              }
            </section>
          </div>

          <div class="stack-lg">
            <section class="card">
              <div class="section-bar">
                <h3>Your Skill Profile</h3>
                <a class="btn btn-ghost btn-sm" href="/profile" data-link>Edit</a>
              </div>
              <div class="peer-skills-block">
                <div>
                  <div class="peer-skill-row-label">I Can Teach</div>
                  <div class="chips">
                    ${me.teachSkills.map((s) => `<span class="chip chip-teach">${esc(s)}</span>`).join('') || '<span class="form-hint">Add skills in Profile</span>'}
                  </div>
                </div>
                <div>
                  <div class="peer-skill-row-label">I Want to Learn</div>
                  <div class="chips">
                    ${me.learnSkills.map((s) => `<span class="chip chip-learn">${esc(s)}</span>`).join('') || '<span class="form-hint">Add interests in Profile</span>'}
                  </div>
                </div>
              </div>
              ${
                me.stats?.badges?.length
                  ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle)">
                       <div class="peer-skill-row-label">Badges</div>
                       <div class="chips">
                         ${me.stats.badges.map((b) => `<span class="chip chip-${b.tone === 'emerald' ? 'teach' : b.tone}">${icon(b.icon)} ${esc(b.label)}</span>`).join('')}
                       </div>
                     </div>`
                  : ''
              }
            </section>

            <section class="card">
              <div class="section-bar">
                <h3>My Teams (${myTeams.length})</h3>
                <a class="btn btn-ghost btn-sm" href="/teams" data-link>Browse Teams</a>
              </div>
              ${
                myTeams.length
                  ? `<div class="stack-md">
                       ${myTeams
                         .slice(0, 3)
                         .map(
                           (t) => `
                         <a href="/teams" data-link class="card" style="padding:12px;background:var(--bg-surface-2);display:block">
                           <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                             <strong style="font-size:0.92rem">${esc(t.name)}</strong>
                             <span class="status-pill status-${esc(t.status)}">${esc(t.memberCount)}/${t.maxSize}</span>
                           </div>
                           <div style="font-size:0.78rem;color:var(--text-muted);margin-top:3px">
                             ${esc(t.competitionName || t.type)} ${t.applications.length ? `• <span style="color:var(--accent)">${t.applications.length} pending applicant(s)</span>` : ''}
                           </div>
                         </a>`
                         )
                         .join('')}
                     </div>`
                  : `<p class="form-hint" style="margin:0">Not in any team yet. <a href="/teams" data-link style="color:var(--accent);font-weight:700">Find or create one →</a></p>`
              }
            </section>

            <section class="card">
              <div class="section-bar">
                <h3>Recent Activity</h3>
              </div>
              ${
                notifications.length
                  ? `<div class="stack-md">
                       ${notifications
                         .slice(0, 5)
                         .map(
                           (n) => `
                         <a href="${esc(n.link || '/dashboard')}" data-link style="display:block;padding-bottom:10px;border-bottom:1px solid var(--border-subtle)">
                           <div style="font-weight:700;font-size:0.84rem">${esc(n.title)}</div>
                           <div style="font-size:0.78rem;color:var(--text-secondary)">${esc(n.body)}</div>
                           <div style="font-size:0.72rem;color:var(--text-muted);margin-top:2px">${esc(timeAgo(n.createdAt))}</div>
                         </a>`
                         )
                         .join('')}
                     </div>`
                  : '<p class="form-hint" style="margin:0">No activity yet.</p>'
              }
            </section>
          </div>
        </div>
      </div>
    `;

    // Wire match cards & quick actions
    const peerMap = new Map(peers.map((p) => [p.id, p]));

    container.querySelectorAll('[data-propose-peer]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const peer = peerMap.get(Number(btn.dataset.proposePeer));
        if (peer) openProposeBarterModal(peer, ctx.state.user, () => renderDashboard(container, ctx));
      });
    });

    container.querySelectorAll('[data-chat-peer]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const { conversation } = await api.startConversation(Number(btn.dataset.chatPeer));
          ctx.navigate(`/chat?c=${conversation.id}`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-view-peer]').forEach((el) => {
      el.addEventListener('click', () => openPeerProfileModal(Number(el.dataset.viewPeer), ctx));
    });

    container.querySelectorAll('[data-quick-barter]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
          await api.updateBarter(Number(btn.dataset.quickBarter), { action: btn.dataset.action });
          await ctx.refreshSession();
          showToast(btn.dataset.action === 'accept' ? 'Barter accepted!' : 'Barter declined.', 'success');
          renderDashboard(container, ctx);
        } catch (err) {
          showToast(err.message, 'error');
          btn.disabled = false;
        }
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="container page-shell"><div class="empty-state"><h3>Failed to load dashboard</h3><p>${esc(err.message)}</p></div></div>`;
  }
}

export function renderMatchCard(peer) {
  const m = peer.match || { score: 0, isMutual: false, theyTeachMe: [], iTeachThem: [] };
  const calloutParts = [];
  if (m.theyTeachMe.length) calloutParts.push(`Teaches you: <strong>${esc(m.theyTeachMe.slice(0, 2).join(', '))}</strong>`);
  if (m.iTeachThem.length) calloutParts.push(`Wants from you: <strong>${esc(m.iTeachThem.slice(0, 2).join(', '))}</strong>`);

  return `
    <article class="card card-hover peer-card">
      <div class="peer-top">
        <div class="peer-identity" data-view-peer="${peer.id}">
          ${renderAvatar(peer, 'md')}
          <div style="min-width:0">
            <h3 class="peer-name">${esc(peer.fullName)}</h3>
            <div class="peer-meta">${esc([peer.department, peer.university].filter(Boolean).join(' • ') || 'Student')}</div>
            <div class="peer-meta">${peer.stats?.avgRating ? `★ ${peer.stats.avgRating} (${peer.stats.reviewCount})` : 'New member'}</div>
          </div>
        </div>
        <span class="match-ring ${m.isMutual ? 'mutual' : 'good'}">
          ${m.isMutual ? '⚡ Mutual' : `${m.score}%`}
        </span>
      </div>

      ${calloutParts.length ? `<div class="peer-match-callout">${calloutParts.join(' · ')}</div>` : ''}

      <div class="peer-skills-block">
        <div>
          <div class="peer-skill-row-label">Teaches</div>
          <div class="chips">${peer.teachSkills.slice(0, 4).map((s) => `<a class="chip chip-teach chip-interactive" href="/explore?skill=${encodeURIComponent(s)}" data-link>${esc(s)}</a>`).join('') || '<span class="form-hint">None</span>'}</div>
        </div>
        <div>
          <div class="peer-skill-row-label">Wants to Learn</div>
          <div class="chips">${peer.learnSkills.slice(0, 4).map((s) => `<a class="chip chip-learn chip-interactive" href="/explore?q=${encodeURIComponent(s)}" data-link>${esc(s)}</a>`).join('') || '<span class="form-hint">None</span>'}</div>
        </div>
      </div>

      <div class="peer-actions">
        <button type="button" class="btn btn-primary btn-sm" data-propose-peer="${peer.id}">${icon('exchange')} Barter</button>
        <button type="button" class="btn btn-secondary btn-sm" data-chat-peer="${peer.id}">${icon('message')} Chat</button>
      </div>
    </article>
  `;
}
