import { api } from '../api.js';
import { icon } from '../icons.js';
import { esc, shortUni, renderAvatar, renderStars } from '../ui.js';
import { renderClientReviewCard } from './reviews.js';

const STARTER_SKILLS = [
  'UI/UX Design',
  'React',
  'Python',
  'Graphic Design',
  'Public Speaking',
  'Flutter',
  'Excel',
  'Video Editing',
];

export async function renderLanding(container, ctx) {
  let stats = { students: 0, skillsListed: 0, activeSwaps: 0, openTeams: 0, competitions: 0 };
  let featured = [];
  let popularSkills = STARTER_SKILLS.slice(0, 7);
  let reviewData = { summary: { total: 0, avgRating: 0 }, reviews: [] };

  try {
    const [data, revRes] = await Promise.all([
      api.stats(),
      api.listSiteReviews(6).catch(() => ({ summary: { total: 0, avgRating: 0 }, reviews: [] })),
    ]);
    if (data.stats) stats = data.stats;
    featured = data.featuredPeers || [];
    if (data.popularSkills?.length) popularSkills = data.popularSkills.slice(0, 7);
    if (revRes) reviewData = revRes;
  } catch {
    // keep clean defaults on transient network error
  }

  const hasLivePair = featured.length >= 2;
  const peerA = hasLivePair
    ? featured[0]
    : { fullName: 'Design Peer', university: 'BUET', teachSkills: ['UI/UX Design'], avatarColor: '#ea580c' };
  const peerB = hasLivePair
    ? featured[1]
    : { fullName: 'Dev Peer', university: 'National University (NU)', teachSkills: ['React'], avatarColor: '#18181b' };

  const tickerItems = [
    { a: 'Figma', b: 'React', uni: 'BUET' },
    { a: 'Speaking', b: 'Photoshop', uni: 'DU' },
    { a: 'Design', b: 'Python', uni: 'NU' },
    { a: 'AI / ML', b: 'UI/UX', uni: 'NSU' },
    { a: 'Flutter', b: 'Video Edit', uni: 'BRACU' },
    { a: 'Arduino', b: 'Web Dev', uni: 'KUET' },
  ];

  const isSignedIn = Boolean(ctx.state.user);
  const showCommunityStats = stats.students >= 3;
  let activePreviewSkill = '';

  container.innerHTML = `
    <section class="hero-section">
      <div class="container hero-grid">
        <div>
          <div class="hero-eyebrow"><span class="live-dot"></span> Cashless Skill Exchange</div>
          <h1 class="hero-title">
            Trade Skills,<br />
            <span class="gradient-text">Not Money.</span>
          </h1>
          <p class="hero-sub">
            Swap skills 1-on-1, form teams, and chat live with students across 180+ Bangladesh campuses.
          </p>

          <div class="hero-cta">
            ${
              isSignedIn
                ? `<a class="btn btn-primary btn-lg" href="/dashboard" data-link>${icon('layout')} Dashboard</a>
                   <a class="btn btn-secondary btn-lg" href="/explore" data-link>${icon('compass')} Matches</a>`
                : `<a class="btn btn-primary btn-lg" href="/register" data-link>${icon('sparkles')} Join</a>
                   <a class="btn btn-secondary btn-lg" href="/login" data-link>${icon('user')} Sign In</a>`
            }
            <button type="button" class="btn btn-ghost btn-lg hide-when-installed" id="heroDownloadAppBtn">${icon('download')} Download App</button>
          </div>

          <div class="hero-stats">
            ${
              showCommunityStats
                ? `
              <div class="hero-stat">
                <div class="hero-stat-val">${stats.students}</div>
                <div class="hero-stat-lbl">Students</div>
              </div>
              <div class="hero-stat">
                <div class="hero-stat-val">${stats.skillsListed}</div>
                <div class="hero-stat-lbl">Skills</div>
              </div>
              <div class="hero-stat">
                <div class="hero-stat-val">${stats.openTeams}</div>
                <div class="hero-stat-lbl">Teams</div>
              </div>
              <div class="hero-stat">
                <div class="hero-stat-val">180+</div>
                <div class="hero-stat-lbl">Campuses</div>
              </div>`
                : `
              <div class="hero-stat">
                <div class="hero-stat-val">৳0</div>
                <div class="hero-stat-lbl">Platform Fee</div>
              </div>
              <div class="hero-stat">
                <div class="hero-stat-val">180+</div>
                <div class="hero-stat-lbl">BD Campuses</div>
              </div>
              <div class="hero-stat">
                <div class="hero-stat-val">3 cr</div>
                <div class="hero-stat-lbl">Starter Bonus</div>
              </div>
              <div class="hero-stat">
                <div class="hero-stat-val">1:1</div>
                <div class="hero-stat-lbl">Skill Swaps</div>
              </div>`
            }
          </div>
        </div>

        <div class="swap-preview-card">
          <div class="card-glass">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">
              <span class="chip chip-teach"><span class="live-dot"></span> ${hasLivePair ? 'Mutual Match' : 'How Swaps Work'}</span>
              <span class="match-ring mutual">${hasLivePair ? 'Live' : '1:1'}</span>
            </div>

            <div class="card" style="padding:12px 14px">
              <div style="display:flex;align-items:center;gap:10px">
                ${renderAvatar(peerA, 'sm')}
                <div style="min-width:0">
                  <div style="font-weight:800;font-size:0.94rem">${esc(peerA.fullName)}</div>
                  <div style="font-size:0.76rem;color:var(--text-muted)">${esc(shortUni(peerA.university) || 'Campus')}</div>
                </div>
                <span class="chip chip-teach" style="margin-left:auto">${esc((peerA.teachSkills || [])[0] || 'Design')}</span>
              </div>
            </div>

            <div class="swap-preview-arrow">${icon('exchange')} 2h Direct Swap • ৳0</div>

            <div class="card" style="padding:12px 14px">
              <div style="display:flex;align-items:center;gap:10px">
                ${renderAvatar(peerB, 'sm')}
                <div style="min-width:0">
                  <div style="font-weight:800;font-size:0.94rem">${esc(peerB.fullName)}</div>
                  <div style="font-size:0.76rem;color:var(--text-muted)">${esc(shortUni(peerB.university) || 'Campus')}</div>
                </div>
                <span class="chip chip-learn" style="margin-left:auto">${esc((peerB.teachSkills || [])[0] || 'React')}</span>
              </div>
            </div>

            <a class="btn btn-primary btn-block" style="margin-top:14px" href="${isSignedIn ? '/explore' : '/register'}" data-link>
              ${icon('exchange')} ${isSignedIn ? 'See Matches' : 'Start Swapping'}
            </a>
          </div>
        </div>
      </div>
    </section>

    <div class="marquee-band" aria-label="Skill swap ideas">
      <div class="marquee-track">
        ${[...tickerItems, ...tickerItems]
          .map(
            (it) => `
          <span class="marquee-pill">
            <span class="live-dot"></span>
            <strong>${esc(it.a)}</strong> ↔ <strong>${esc(it.b)}</strong>
            <span style="color:var(--text-muted)">${esc(it.uni)}</span>
          </span>`
          )
          .join('')}
      </div>
    </div>

    <section class="section-block">
      <div class="container">
        <div class="live-explorer-box">
          ${
            featured.length
              ? `
            <div class="section-bar" style="margin-bottom:12px">
              <h2 style="margin:0;font-size:1.2rem">Mentors Ready Now</h2>
              <a class="btn btn-ghost btn-sm" href="${isSignedIn ? '/explore' : '/register'}" data-link>All ${icon('arrowRight')}</a>
            </div>
            <div class="chips-scroll" id="landingSkillTabs" style="margin-bottom:14px"></div>
            <div id="landingSkillPeers" class="cards-grid"></div>`
              : `
            <div class="section-bar" style="margin-bottom:12px">
              <h2 style="margin:0;font-size:1.2rem">Pick a Skill You Can Teach</h2>
              <a class="btn btn-primary btn-sm" href="/register" data-link>${icon('sparkles')} Join</a>
            </div>
            <p style="margin:0 0 14px;color:var(--text-secondary);font-size:0.9rem">
              List one skill you know and match with campus peers who teach what you want to learn.
            </p>
            <div class="chips">
              ${STARTER_SKILLS.map(
                (s) =>
                  `<a class="chip chip-teach chip-interactive" href="/register?teach=${encodeURIComponent(s)}" data-link>${icon('plus')} ${esc(s)}</a>`
              ).join('')}
            </div>`
          }
        </div>
      </div>
    </section>

    <section class="section-block" style="padding-top:8px">
      <div class="container">
        <div class="how-grid">
          <article class="card feature-card">
            <span class="step-num">1</span>
            <h3>List Skills</h3>
            <p>Add what you teach &amp; want to learn.</p>
          </article>
          <article class="card feature-card">
            <span class="step-num">2</span>
            <h3>Swap Cashless</h3>
            <p>Trade 1-on-1 or use Time Credits.</p>
          </article>
          <article class="card feature-card">
            <span class="step-num">3</span>
            <h3>Build Teams</h3>
            <p>Chat live &amp; join hackathons together.</p>
          </article>
        </div>

        <div class="section-block" style="padding:36px 0 8px">
          <div class="section-bar" style="margin-bottom:14px;flex-wrap:wrap">
            <div>
              <h2 style="margin:0;font-size:1.3rem">Client Reviews ${reviewData.summary.total ? `<span style="color:var(--accent)">★ ${reviewData.summary.avgRating.toFixed(1)}</span>` : ''}</h2>
              <p style="margin:4px 0 0;font-size:0.86rem;color:var(--text-secondary)">
                Real feedback from Barter visitors &amp; students — with direct replies from our admin team.
              </p>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <a class="btn btn-primary btn-sm" href="/reviews" data-link>${icon('star')} Write a Review</a>
              ${reviewData.reviews.length ? `<a class="btn btn-ghost btn-sm" href="/reviews" data-link>View All (${reviewData.summary.total}) ${icon('arrowRight')}</a>` : ''}
            </div>
          </div>

          ${
            reviewData.reviews.length
              ? `<div class="cards-grid">
                   ${reviewData.reviews.slice(0, 3).map((r) => renderClientReviewCard(r)).join('')}
                 </div>`
              : `<div class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;padding:18px 20px">
                   <div>
                     <div style="font-weight:800;font-size:0.98rem">${renderStars(5)} Share your Barter experience</div>
                     <div style="font-size:0.84rem;color:var(--text-secondary);margin-top:2px">Be the first client to leave a review and get a direct response from the Barter Admin team.</div>
                   </div>
                   <a class="btn btn-primary btn-sm" href="/reviews" data-link>${icon('sparkles')} Leave First Review</a>
                 </div>`
          }
        </div>

        <div class="cta-banner">
          <div>
            <h2>Ready to swap?</h2>
            <p>Zero fees. 3 starter credits included.</p>
          </div>
          <div style="display:flex;gap:10px;flex-wrap:wrap">
            ${
              isSignedIn
                ? `<a class="btn btn-primary" href="/barters" data-link>${icon('exchange')} My Barters</a>`
                : `<a class="btn btn-primary" href="/register" data-link>${icon('sparkles')} Join</a>
                   <a class="btn btn-secondary" href="/login" data-link>${icon('user')} Sign In</a>`
            }
            <button type="button" class="btn btn-ghost hide-when-installed" id="ctaDownloadAppBtn">${icon('smartphone')} Download Mobile App</button>
          </div>
        </div>
      </div>
    </section>
  `;

  if (featured.length) {
    const tabsEl = container.querySelector('#landingSkillTabs');
    const peersEl = container.querySelector('#landingSkillPeers');

    const renderPreview = () => {
      const pills = [
        { label: 'All', value: '' },
        ...popularSkills.map((s) => ({ label: s, value: s })),
      ];
      tabsEl.innerHTML = pills
        .map(
          (p) =>
            `<button type="button" class="chip ${p.value === activePreviewSkill ? 'chip-teach' : ''}" data-preview-skill="${esc(p.value)}" style="${p.value === activePreviewSkill ? 'border-color:var(--accent);background:var(--accent-soft);color:var(--accent)' : ''}">${esc(p.label)}</button>`
        )
        .join('');

      const matched = activePreviewSkill
        ? featured.filter((p) =>
            (p.teachSkills || []).some((sk) => sk.toLowerCase().includes(activePreviewSkill.toLowerCase()))
          )
        : featured.slice(0, 3);
      const list = matched.length ? matched.slice(0, 3) : featured.slice(0, 3);

      peersEl.innerHTML = list
        .map(
          (p) => `
        <div class="card card-hover peer-card" style="background:var(--bg-surface-2);padding:14px">
          <div class="peer-top">
            <div class="peer-identity">
              ${renderAvatar(p, 'sm')}
              <div style="min-width:0">
                <div class="peer-name">${esc(p.fullName)}</div>
                <div class="peer-meta">${esc(shortUni(p.university) || 'Campus')}</div>
              </div>
            </div>
            ${p.stats?.avgRating ? `<span class="chip chip-amber">★ ${p.stats.avgRating}</span>` : ''}
          </div>
          <div class="chips">
            ${(p.teachSkills || []).slice(0, 3).map((s) => `<span class="chip chip-teach">${esc(s)}</span>`).join('')}
          </div>
          <a class="btn btn-primary btn-sm" href="${isSignedIn ? `/explore?skill=${encodeURIComponent(activePreviewSkill)}` : '/register'}" data-link>
            ${icon('exchange')} Swap
          </a>
        </div>`
        )
        .join('');

      tabsEl.querySelectorAll('[data-preview-skill]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activePreviewSkill = btn.dataset.previewSkill;
          renderPreview();
        });
      });
    };

    renderPreview();
  }

  container.querySelector('#heroDownloadAppBtn')?.addEventListener('click', () => ctx.promptInstallApp('hero'));
  container.querySelector('#ctaDownloadAppBtn')?.addEventListener('click', () => ctx.promptInstallApp('cta'));
}
