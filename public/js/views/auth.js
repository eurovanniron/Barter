import { api } from '../api.js';
import { icon } from '../icons.js';
import { mountTagEditor, showToast } from '../ui.js';
import { renderUniversityDatalist } from '../universities.js';

export function renderLogin(container, ctx) {
  container.innerHTML = `
    <section class="auth-page">
      <div class="auth-card">
        <div class="auth-head">
          <div class="brand-mark" style="margin:0 auto;width:42px;height:42px;font-size:1.2rem">${icon('exchange')}</div>
          <h1>Sign In</h1>
          <p>Swap skills &amp; build teams</p>
        </div>

        <form id="loginForm">
          <div class="form-group">
            <label class="form-label" for="loginEmail">Email Address</label>
            <input type="email" id="loginEmail" class="form-input" placeholder="you@university.edu" autocomplete="email" required />
          </div>

          <div class="form-group">
            <label class="form-label" for="loginPassword">Password</label>
            <div class="password-wrap">
              <input type="password" id="loginPassword" class="form-input" placeholder="Enter your password" autocomplete="current-password" minlength="6" required />
              <button type="button" class="password-toggle" data-toggle-pass="loginPassword" aria-label="Show password">${icon('eye')}</button>
            </div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" id="loginSubmitBtn">
            ${icon('arrowRight')} Sign In
          </button>
        </form>

        <div class="auth-foot">
          New to Barter? <a href="/register" data-link>Create account</a>
        </div>
      </div>
    </section>
  `;

  wirePasswordToggles(container);

  container.querySelector('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#loginSubmitBtn');
    btn.disabled = true;
    try {
      const email = container.querySelector('#loginEmail').value.trim();
      const password = container.querySelector('#loginPassword').value;
      await api.login({ email, password });
      await ctx.refreshSession();
      ctx.connectEvents();
      showToast('Signed in successfully!', 'success');
      ctx.navigate('/dashboard');
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

export function renderRegister(container, ctx) {
  const params = new URLSearchParams(window.location.search);
  const prefillTeach = (params.get('teach') || '').trim();
  const initialTeach = prefillTeach ? [prefillTeach.slice(0, 40)] : [];

  container.innerHTML = `
    <section class="auth-page">
      <div class="auth-card wide">
        <div class="auth-head">
          <div class="brand-mark" style="margin:0 auto;width:42px;height:42px;font-size:1.2rem">${icon('sparkles')}</div>
          <h1>Join Barter</h1>
          <p>3 starter credits • All Bangladesh campuses</p>
        </div>

        <form id="registerForm">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="regName">Full Name</label>
              <input type="text" id="regName" class="form-input" placeholder="e.g. Ayesha Rahman" autocomplete="name" required minlength="2" maxlength="80" />
            </div>
            <div class="form-group">
              <label class="form-label" for="regEmail">Email Address</label>
              <input type="email" id="regEmail" class="form-input" placeholder="you@university.edu" autocomplete="email" required />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="regUni">University</label>
              <input type="text" id="regUni" class="form-input" list="bdUniversitiesReg" placeholder="National University, DU, BUET, NSU..." required />
              ${renderUniversityDatalist('bdUniversitiesReg')}
            </div>
            <div class="form-group">
              <label class="form-label" for="regDept">Department</label>
              <input type="text" id="regDept" class="form-input" placeholder="CSE, BBA, English..." />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="regPassword">Password</label>
              <div class="password-wrap">
                <input type="password" id="regPassword" class="form-input" placeholder="Min 8 characters" autocomplete="new-password" minlength="8" maxlength="128" required />
                <button type="button" class="password-toggle" data-toggle-pass="regPassword" aria-label="Show password">${icon('eye')}</button>
              </div>
              <div class="pass-meter" id="passMeter" style="display:none">
                <div class="pass-meter-track"><div class="pass-meter-fill" id="passMeterFill"></div></div>
                <span id="passMeterText"></span>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="regConfirm">Confirm Password</label>
              <div class="password-wrap">
                <input type="password" id="regConfirm" class="form-input" placeholder="Re-type password" autocomplete="new-password" minlength="8" maxlength="128" required />
                <button type="button" class="password-toggle" data-toggle-pass="regConfirm" aria-label="Show password">${icon('eye')}</button>
              </div>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Skills I Can Teach</label>
            <div id="regTeachTags"></div>
          </div>

          <div class="form-group">
            <label class="form-label">Skills I Want to Learn</label>
            <div id="regLearnTags"></div>
          </div>

          <button type="submit" class="btn btn-primary btn-lg btn-block" id="regSubmitBtn">
            ${icon('sparkles')} Join Barter
          </button>
        </form>

        <div class="auth-foot">
          Already have an account? <a href="/login" data-link>Sign in</a>
        </div>
      </div>
    </section>
  `;

  wirePasswordToggles(container);

  const passInput = container.querySelector('#regPassword');
  const meterEl = container.querySelector('#passMeter');
  const fillEl = container.querySelector('#passMeterFill');
  const textEl = container.querySelector('#passMeterText');

  passInput.addEventListener('input', () => {
    const val = passInput.value;
    if (!val) {
      meterEl.style.display = 'none';
      return;
    }
    meterEl.style.display = 'flex';
    const score = passwordStrength(val);
    const levels = [
      { pct: '25%', color: 'var(--danger)', label: 'Too short' },
      { pct: '50%', color: 'var(--amber)', label: 'Fair' },
      { pct: '75%', color: 'var(--cyan)', label: 'Good' },
      { pct: '100%', color: 'var(--sage)', label: 'Strong' },
    ];
    const lvl = levels[score];
    fillEl.style.width = lvl.pct;
    fillEl.style.background = lvl.color;
    textEl.textContent = lvl.label;
    textEl.style.color = lvl.color;
  });

  const teachEditor = mountTagEditor(
    container.querySelector('#regTeachTags'),
    initialTeach,
    'chip-teach',
    'Type a skill & press Enter (e.g. Photoshop, Python, Excel)'
  );
  const learnEditor = mountTagEditor(
    container.querySelector('#regLearnTags'),
    [],
    'chip-learn',
    'Type a skill & press Enter (e.g. React, Public Speaking)'
  );

  container.querySelector('#registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const password = passInput.value;
    const confirm = container.querySelector('#regConfirm').value;
    if (password.length < 8) {
      showToast('Password must be at least 8 characters.', 'error');
      return;
    }
    if (password !== confirm) {
      showToast('Passwords do not match.', 'error');
      return;
    }

    const btn = container.querySelector('#regSubmitBtn');
    btn.disabled = true;
    try {
      await api.register({
        fullName: container.querySelector('#regName').value.trim(),
        email: container.querySelector('#regEmail').value.trim(),
        university: container.querySelector('#regUni').value.trim(),
        department: container.querySelector('#regDept').value.trim(),
        password,
        teachSkills: teachEditor.getTags(),
        learnSkills: learnEditor.getTags(),
      });
      await ctx.refreshSession();
      ctx.connectEvents();
      showToast('Welcome to Barter! 3 starter credits added.', 'success');
      ctx.navigate('/dashboard');
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });
}

function passwordStrength(val) {
  if (val.length < 8) return 0;
  let pts = 0;
  if (val.length >= 10) pts += 1;
  if (/[A-Z]/.test(val) && /[a-z]/.test(val)) pts += 1;
  if (/\d/.test(val)) pts += 1;
  if (/[^A-Za-z0-9]/.test(val)) pts += 1;
  if (pts >= 3) return 3;
  if (pts >= 2) return 2;
  return 1;
}

export function wirePasswordToggles(root) {
  root.querySelectorAll('[data-toggle-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const inp = root.querySelector(`#${btn.dataset.togglePass}`);
      if (!inp) return;
      const showing = inp.type === 'text';
      inp.type = showing ? 'password' : 'text';
      btn.innerHTML = icon(showing ? 'eye' : 'eyeOff');
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
    });
  });
}
