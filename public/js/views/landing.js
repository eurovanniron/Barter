import { api } from '../api.js';
import { icon } from '../icons.js';
import { esc, renderAvatar, showToast } from '../ui.js';

export async function renderLanding(container, ctx) {
  let stats = { students: 8, skillsListed: 34, activeSwaps: 3, openTeams: 4, competitions: 5 };
  let featured = [];
  let popularSkills = ['UI/UX Design', 'React', 'Python', 'Public Speaking', 'Graphic Design', 'Flutter', 'Arduino'];

  try {
    const data = await api.stats();
    stats = data.stats || stats;
    featured = data.featuredPeers || [];
    if (data.popularSkills?.length) popularSkills = data.popularSkills;
  } catch {
    // fallback values already set
  }

  const peerA = featured[0] || {
    fullName: 'Rahim Uddin',
    university: 'Bangladesh University of Engineering and Technology (BUET)',
    teachSkills: ['UI/UX Design', 'Figma', 'Photoshop'],
    learnSkills: ['React', 'Node.js'],
    avatarUrl: '/assets/default-avatar.jpg',
    avatarColor: '#ea580c',
  };
  const peerB = featured[2] || featured[1] || {
    fullName: 'Tanvir Hasan',
    university: 'Bangladesh University of Engineering and Technology (BUET)',
    teachSkills: ['React', 'Node.js', 'TypeScript'],
    learnSkills: ['UI/UX Design', 'Figma'],
    avatarColor: '#3a648c',
  };

  const tickerItems = [
    { a: 'Figma', b: 'React', uni: 'BUET' },
    { a: 'Public Speaking', b: 'Photoshop', uni: 'DU' },
    { a: 'Graphic Design', b: 'Python', uni: 'National University (NU)' },
    { a: 'Machine Learning', b: 'UI/UX Design', uni: 'NSU' },
    { a: 'Flutter', b: 'Video Editing', uni: 'BRACU' },
    { a: 'Arduino & IoT', b: 'Web Dev', uni: 'KUET' },
    { a: 'C++ Algorithms', b: 'TypeScript', uni: 'IUT' },
    { a: 'Excel Analytics', b: 'HTML & CSS', uni: 'Dhaka College (NU)' },
  ];

  const isSignedIn = Boolean(ctx.state.user);
  let activePreviewSkill = '';

  container.innerHTML = `
    <section class="hero-section">
      <div class="container hero-grid">
        <div>
          <div class="hero-eyebrow"><span class="live-dot"></span> Cashless Skill Network • All Bangladesh Campuses</div>
          <h1 class="hero-title">
            Trade Skills, Not Money.<br />
            <span class="gradient-text">Learn &amp; Build Together.</span>
          </h1>
          <p class="hero-sub">
            Barter connects students across BUET, DU, National University, NSU, BRACU &amp; 100+ Bangladeshi campuses
            to swap skills 1-for-1 or via Time Credits, form hackathon teams, and chat in real time.
          </p>

          <div class="hero-cta">
            ${
              isSignedIn
                ? `<a class="btn btn-primary btn-lg" href="/dashboard" data-link>${icon('layout')} Open Dashboard</a>
                   <a class="btn btn-secondary btn-lg" href="/explore" data-link>${icon('compass')} Find Skill Matches</a>`
                : `<a class="btn btn-primary btn-lg" href="/register" data-link>${icon('sparkles')} Join</a>
                   <button type="button" class="btn btn-secondary btn-lg" id="heroDemoBtn">${icon('zap')} Try Live Demo</button>`
            }
            <button type="button" class="btn btn-ghost btn-lg hide-when-installed" id="heroDownloadAppBtn">${icon('download')} Download App</button>
          </div>

          <div class="hero-stats">
            <div class="hero-stat">
              <div class="hero-stat-val">${stats.students}+</div>
              <div class="hero-stat-lbl">Campus Members</div>
            </div>
            <div class="hero-stat">
              <div class="hero-stat-val">${stats.skillsListed}+</div>
              <div class="hero-stat-lbl">Active Skills</div>
            </div>
            <div class="hero-stat">
              <div class="hero-stat-val">${stats.openTeams}</div>
              <div class="hero-stat-lbl">Open Teams</div>
            </div>
            <div class="hero-stat">
              <div class="hero-stat-val">100+</div>
              <div class="hero-stat-lbl">BD Universities</div>
            </div>
          </div>
        </div>

        <div class="swap-preview-card">
          <div class="card-glass">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px">
              <span class="chip chip-teach"><span class="live-dot"></span> Live Mutual Match</span>
              <span class="match-ring mutual">96% Match</span>
            </div>

            <div class="card" style="padding:14px">
              <div style="display:flex;align-items:center;gap:12px">
                ${renderAvatar(peerA, 'md')}
                <div style="min-width:0">
                  <div style="font-weight:800">${esc(peerA.fullName)}</div>
                  <div style="font-size:0.78rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(peerA.university || 'Campus Student')}</div>
                </div>
              </div>
              <div class="chips" style="margin-top:10px">
                ${(peerA.teachSkills || []).slice(0, 3).map((s) => `<span class="chip chip-teach">Teaches: ${esc(s)}</span>`).join('')}
              </div>
            </div>

            <div class="swap-preview-arrow">
              ${icon('exchange')} Zero Cash • 2 Hr Direct Swap
            </div>

            <div class="card" style="padding:14px">
              <div style="display:flex;align-items:center;gap:12px">
                ${renderAvatar(peerB, 'md')}
                <div style="min-width:0">
                  <div style="font-weight:800">${esc(peerB.fullName)}</div>
                  <div style="font-size:0.78rem;color:var(--text-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(peerB.university || 'Campus Student')}</div>
                </div>
              </div>
              <div class="chips" style="margin-top:10px">
                ${(peerB.teachSkills || []).slice(0, 3).map((s) => `<span class="chip chip-learn">Teaches: ${esc(s)}</span>`).join('')}
              </div>
            </div>

            <div style="display:flex;gap:10px;margin-top:16px">
              <a class="btn btn-primary btn-block" href="${isSignedIn ? '/explore' : '/register'}" data-link>
                ${icon('exchange')} ${isSignedIn ? 'Explore Your Matches' : 'Find Your Swap Partner'}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Live Campus Ticker -->
    <div class="marquee-band" aria-label="Active campus skill exchanges">
      <div class="marquee-track">
        ${[...tickerItems, ...tickerItems]
          .map(
            (it) => `
          <span class="marquee-pill">
            <span class="live-dot"></span>
            <strong>${esc(it.a)}</strong> ↔ <strong>${esc(it.b)}</strong>
            <span style="color:var(--text-muted)">• ${esc(it.uni)}</span>
          </span>`
          )
          .join('')}
      </div>
    </div>

    <!-- Interactive Skill Preview -->
    <section class="section-block">
      <div class="container">
        <div class="live-explorer-box">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:12px;margin-bottom:16px">
            <div>
              <h2 style="margin:0 0 4px;font-size:1.35rem">See Who’s Teaching Right Now</h2>
              <p style="margin:0;color:var(--text-secondary);font-size:0.9rem">Tap any skill below to preview real students ready to swap.</p>
            </div>
            <a class="btn btn-ghost btn-sm" href="${isSignedIn ? '/explore' : '/register'}" data-link>View All Students ${icon('arrowRight')}</a>
          </div>

          <div class="chips-scroll" id="landingSkillTabs" style="margin-bottom:16px"></div>
          <div id="landingSkillPeers" class="cards-grid"></div>
        </div>
      </div>
    </section>

    <section class="section-block" style="padding-top:12px">
      <div class="container">
        <div class="section-head">
          <h2>How Cashless Bartering Works</h2>
          <p>Three simple steps to level up your skills with peers across Bangladesh.</p>
        </div>
        <div class="how-grid">
          <article class="card feature-card">
            <span class="step-num">1</span>
            <h3>List What You Know &amp; Want</h3>
            <p>Add the skills you can teach (Figma, Python, Excel, Public Speaking) and the skills you want to learn. Our engine instantly finds mutual matches.</p>
          </article>
          <article class="card feature-card">
            <span class="step-num">2</span>
            <h3>Swap Direct or Use Time Credits</h3>
            <p>Trade 1-for-1 with a mutual match, or use Barter Time Credits (1 credit = 1 hour) earned by mentoring other students.</p>
          </article>
          <article class="card feature-card">
            <span class="step-num">3</span>
            <h3>Collaborate, Build &amp; Earn Badges</h3>
            <p>Chat in real time, complete sessions, exchange 5★ reviews, unlock verified badges, and team up for hackathons &amp; startups.</p>
          </article>
        </div>
      </div>
    </section>

    <section class="section-block" style="padding-top:12px">
      <div class="container">
        <div class="section-head">
          <h2>Built for Campus Builders</h2>
          <p>Clean, fast, mobile-first tools for peer learning and competition teams.</p>
        </div>
        <div class="feature-grid">
          <article class="card card-hover feature-card">
            <div class="feature-icon">${icon('repeat')}</div>
            <h3>Smart Skill Matching</h3>
            <p>Highlights mutual swaps where they teach what you want and want what you teach.</p>
          </article>
          <article class="card card-hover feature-card">
            <div class="feature-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('coins')}</div>
            <h3>Cashless Time-Credit Bank</h3>
            <p>Every member starts with 3 Barter Credits with escrow protection and transparent history.</p>
          </article>
          <article class="card card-hover feature-card">
            <div class="feature-icon" style="background:var(--cyan-soft);color:var(--cyan)">${icon('users')}</div>
            <h3>Team Formation Hub</h3>
            <p>Post circulars for hackathons, startups, or class projects and assemble skill-matched rosters.</p>
          </article>
          <article class="card card-hover feature-card">
            <div class="feature-icon" style="background:var(--violet-soft);color:var(--violet)">${icon('trophy')}</div>
            <h3>Competition Hub</h3>
            <p>Discover upcoming hackathons, datathons, and pitch cups — launch a team in one tap.</p>
          </article>
          <article class="card card-hover feature-card">
            <div class="feature-icon">${icon('message')}</div>
            <h3>Live Real-Time Chat</h3>
            <p>Instant messaging with unread counters, quick icebreakers, and in-chat barter proposals.</p>
          </article>
          <article class="card card-hover feature-card">
            <div class="feature-icon" style="background:var(--amber-soft);color:var(--amber)">${icon('palette')}</div>
            <h3>12 Custom Color Themes</h3>
            <p>Personalize Barter in Profile Settings with 12 clean, eye-friendly light &amp; dark themes.</p>
          </article>
        </div>

        <div class="cta-banner">
          <div>
            <h2>Ready to swap your first skill?</h2>
            <p>Jump in with our live campus demo or create your profile in 30 seconds.</p>
          </div>
          <div style="display:flex;gap:12px;flex-wrap:wrap">
            ${
              isSignedIn
                ? `<a class="btn btn-primary btn-lg" href="/barters" data-link>${icon('exchange')} Go to My Barters</a>`
                : `<a class="btn btn-primary btn-lg" href="/register" data-link>${icon('sparkles')} Join</a>
                   <button type="button" class="btn btn-secondary btn-lg" id="ctaDemoBtn">${icon('zap')} Try Live Demo</button>`
            }
            <button type="button" class="btn btn-ghost btn-lg hide-when-installed" id="ctaDownloadAppBtn">${icon('smartphone')} Get Mobile App</button>
          </div>
        </div>
      </div>
    </section>
  `;

  // Render interactive skill preview widget
  const tabsEl = container.querySelector('#landingSkillTabs');
  const peersEl = container.querySelector('#landingSkillPeers');

  const renderPreview = () => {
    const pills = [
      { label: 'All Skills', value: '' },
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
      : [featured[0], featured[1], featured[featured.length - 1]].filter(Boolean);
    const list = matched.length ? matched.slice(0, 3) : featured.slice(0, 3);

    peersEl.innerHTML = list
      .map(
        (p) => `
      <div class="card card-hover peer-card" style="background:var(--bg-surface-2)">
        <div class="peer-top">
          <div class="peer-identity">
            ${renderAvatar(p, 'sm')}
            <div style="min-width:0">
              <div class="peer-name">${esc(p.fullName)}</div>
              <div class="peer-meta" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:210px">${esc(p.university || 'Campus Student')}</div>
            </div>
          </div>
          ${p.stats?.avgRating ? `<span class="chip chip-amber">★ ${p.stats.avgRating}</span>` : ''}
        </div>
        <div class="chips">
          ${(p.teachSkills || []).slice(0, 3).map((s) => `<span class="chip chip-teach">${esc(s)}</span>`).join('')}
        </div>
        <div style="font-size:0.8rem;color:var(--text-secondary)">
          Wants to learn: <strong>${esc((p.learnSkills || []).slice(0, 2).join(', ') || 'Open to swap')}</strong>
        </div>
        <a class="btn btn-primary btn-sm" href="${isSignedIn ? `/explore?skill=${encodeURIComponent(activePreviewSkill)}` : '/register'}" data-link>
          ${icon('exchange')} Swap with ${esc(p.fullName.split(' ')[0])}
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

  const doDemoLogin = async (btn) => {
    btn.disabled = true;
    try {
      await api.demoLogin();
      await ctx.refreshSession();
      ctx.connectEvents();
      showToast('Signed in as demo student Rahim Uddin!', 'success');
      ctx.navigate('/dashboard');
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  };

  container.querySelector('#heroDemoBtn')?.addEventListener('click', (e) => doDemoLogin(e.currentTarget));
  container.querySelector('#ctaDemoBtn')?.addEventListener('click', (e) => doDemoLogin(e.currentTarget));
  container.querySelector('#heroDownloadAppBtn')?.addEventListener('click', () => ctx.promptInstallApp());
  container.querySelector('#ctaDownloadAppBtn')?.addEventListener('click', () => ctx.promptInstallApp());
}
