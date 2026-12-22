import { api } from '../api.js';
import { icon } from '../icons.js';
import { mountTagEditor, showToast } from '../ui.js';
import { renderUniversityDatalist } from '../universities.js';

export function renderLogin(container, ctx) {
  container.innerHTML = `
    <section class="auth-page">
      <div class="auth-card">
        <div class="auth-head">
          <div class="brand-mark" style="margin:0 auto;width:44px;height:44px;font-size:1.3rem">${icon('exchange')}</div>
          <h1>Welcome Back</h1>
          <p>Sign in to continue swapping skills and building teams</p>
        </div>

        <div class="demo-box">
          <div>
            <strong>Want to test immediately?</strong>
            <div style="color:var(--text-secondary);font-size:0.78rem">Demo: <code>rahim@buet.ac.bd</code> / <code>barter123</code></div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="quickDemoBtn">${icon('zap')} Demo Login</button>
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
          Don't have an account? <a href="/register" data-link>Join Barter</a>
        </div>
      </div>
    </section>
  `;

  wirePasswordToggles(container);

  container.querySelector('#quickDemoBtn').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await api.demoLogin();
      await ctx.refreshSession();
      ctx.connectEvents();
      showToast('Welcome back, Rahim!', 'success');
      ctx.navigate('/dashboard');
    } catch (err) {
      showToast(err.message, 'error');
      btn.disabled = false;
    }
  });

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
  container.innerHTML = `
    <section class="auth-page">
      <div class="auth-card wide">
        <div class="auth-head">
          <div class="brand-mark" style="margin:0 auto;width:44px;height:44px;font-size:1.3rem">${icon('sparkles')}</div>
          <h1>Join Barter</h1>
          <p>Start with 3 Cashless Barter Credits &amp; match with students across Bangladesh</p>
        </div>

        <form id="registerForm">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="regName">Full Name</label>
              <input type="text" id="regName" class="form-input" placeholder="e.g. Ayesha Rahman" required minlength="2" />
            </div>
            <div class="form-group">
              <label class="form-label" for="regEmail">Email Address</label>
              <input type="email" id="regEmail" class="form-input" placeholder="you@university.edu" autocomplete="email" required />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="regUni">University / College (Bangladesh)</label>
              <input type="text" id="regUni" class="form-input" list="bdUniversitiesReg" placeholder="Search: National University, DU, BUET, NSU, BRACU..." required />
              ${renderUniversityDatalist('bdUniversitiesReg')}
              <span class="form-hint">Includes National University (NU), all Public &amp; Private universities.</span>
            </div>
            <div class="form-group">
              <label class="form-label" for="regDept">Department / Subject</label>
              <input type="text" id="regDept" class="form-input" placeholder="e.g. CSE, BBA, English, EEE" />
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label" for="regPassword">Password</label>
              <div class="password-wrap">
                <input type="password" id="regPassword" class="form-input" placeholder="Min 6 characters" autocomplete="new-password" minlength="6" required />
                <button type="button" class="password-toggle" data-toggle-pass="regPassword" aria-label="Show password">${icon('eye')}</button>
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="regConfirm">Confirm Password</label>
              <div class="password-wrap">
                <input type="password" id="regConfirm" class="form-input" placeholder="Re-type password" autocomplete="new-password" minlength="6" required />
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

  const teachEditor = mountTagEditor(
    container.querySelector('#regTeachTags'),
    [],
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
    const password = container.querySelector('#regPassword').value;
    const confirm = container.querySelector('#regConfirm').value;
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

function wirePasswordToggles(root) {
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
