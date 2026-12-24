import { api } from '../api.js';
import { icon } from '../icons.js';
import { THEMES, getThemeMeta } from '../themes.js';
import { renderUniversityDatalist } from '../universities.js';
import {
  esc,
  renderAvatar,
  renderStars,
  timeAgo,
  showToast,
  mountTagEditor,
  openModal,
  openConfirmModal,
  closeModal,
  shareContent,
} from '../ui.js';
import { wirePasswordToggles } from './auth.js';

const SWATCHES = ['#ea580c', '#18181b', '#2e7d63', '#2563eb', '#be3e63', '#b3761b', '#7a528a'];

export async function renderProfile(container, ctx) {
  container.innerHTML = `<div class="loader-wrap"><div class="spinner"></div></div>`;

  try {
    const data = await api.userProfile(ctx.state.user.id);
    const { user, reviews, ledger } = data;
    let avatarUrl = user.avatarUrl || '';
    let avatarColor = user.avatarColor || '#ea580c';
    let themeFilter = 'all';

    container.innerHTML = `
      <div class="container page-shell">
        <div class="page-head">
          <div>
            <h1 class="page-title">Profile</h1>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn btn-primary btn-sm hide-when-installed" id="profileInstallAppBtn">${icon('download')} App</button>
            <button type="button" class="btn btn-secondary btn-sm" id="shareProfileBtn">${icon('share')} Share</button>
          </div>
        </div>

        <div class="profile-grid">
          <aside class="stack-lg">
            <div class="card profile-banner">
              <div class="profile-avatar-wrap" id="avatarPreviewWrap">
                ${renderAvatar({ ...user, avatarUrl, avatarColor }, 'xl')}
                <label class="avatar-upload-btn" title="Upload photo" style="cursor:pointer">
                  ${icon('camera', '0.95rem')}
                  <input type="file" id="avatarFileInput" accept="image/png,image/jpeg,image/webp" style="display:none" />
                </label>
              </div>
              <h2 style="margin:0 0 2px;font-size:1.25rem">${esc(user.fullName)}</h2>
              <div style="font-size:0.84rem;color:var(--text-muted)">${esc(user.email)}</div>

              <div class="color-swatches" id="swatchRow">
                ${SWATCHES.map(
                  (c) =>
                    `<button type="button" class="color-swatch ${c.toLowerCase() === avatarColor.toLowerCase() ? 'active' : ''}" data-color="${c}" style="background:${c}" aria-label="Avatar color ${c}"></button>`
                ).join('')}
              </div>

              <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding-top:14px;border-top:1px solid var(--border-subtle)">
                <div>
                  <div style="font-weight:800;font-size:1.1rem;color:var(--amber)">${user.credits}</div>
                  <div style="font-size:0.72rem;color:var(--text-muted)">Credits</div>
                </div>
                <div>
                  <div style="font-weight:800;font-size:1.1rem;color:var(--sage)">${user.stats.completedBarters}</div>
                  <div style="font-size:0.72rem;color:var(--text-muted)">Swaps</div>
                </div>
                <div>
                  <div style="font-weight:800;font-size:1.1rem;color:var(--cyan)">${user.stats.avgRating || '—'}</div>
                  <div style="font-size:0.72rem;color:var(--text-muted)">Rating</div>
                </div>
              </div>

              ${
                user.stats.badges.length
                  ? `<div style="margin-top:14px;padding-top:12px;border-top:1px solid var(--border-subtle);text-align:left">
                       <div class="peer-skill-row-label">Earned Badges</div>
                       <div class="chips">
                         ${user.stats.badges.map((b) => `<span class="chip chip-${b.tone === 'emerald' ? 'teach' : b.tone}">${icon(b.icon)} ${esc(b.label)}</span>`).join('')}
                       </div>
                     </div>`
                  : ''
              }
            </div>

            <div class="card">
              <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px">
                <img src="/assets/icon-192.png" alt="Barter Mobile App" style="width:44px;height:44px;border-radius:11px;box-shadow:var(--shadow-sm)" />
                <div>
                  <div style="font-weight:800;font-size:0.94rem">Barter Mobile App</div>
                  <div style="font-size:0.78rem;color:var(--text-muted)">
                    ${ctx.isAppInstalled() ? 'Installed & running fullscreen ✓' : 'Fullscreen app for Android & iOS (< 1 MB)'}
                  </div>
                </div>
              </div>
              ${
                ctx.isAppInstalled()
                  ? `<span class="chip chip-teach">${icon('check')} Installed on Device</span>`
                  : `<button type="button" class="btn btn-primary btn-sm btn-block hide-when-installed" data-install-app>${icon('download')} Download Mobile App</button>`
              }
            </div>

            <div class="card">
              <div class="section-bar">
                <h3>${icon('coins')} Credit Ledger</h3>
                <span class="chip chip-amber">${user.credits} cr</span>
              </div>
              ${
                ledger.length
                  ? ledger
                      .slice(0, 8)
                      .map(
                        (tx) => `
                    <div class="ledger-row">
                      <div>
                        <div style="font-weight:600;font-size:0.82rem">${esc(tx.reason)}</div>
                        <div style="font-size:0.72rem;color:var(--text-muted)">${esc(timeAgo(tx.createdAt))}</div>
                      </div>
                      <span class="ledger-amt ${tx.amount >= 0 ? 'pos' : 'neg'}">${tx.amount >= 0 ? '+' : ''}${tx.amount} cr</span>
                    </div>`
                      )
                      .join('')
                  : '<p class="form-hint" style="margin:0">No transactions yet.</p>'
              }
            </div>
          </aside>

          <div class="stack-lg">
            <form class="card" id="profileEditForm">
              <div class="section-bar">
                <h2>Profile Details &amp; Skills</h2>
              </div>

              <div class="form-row">
                <div class="form-group">
                  <label class="form-label" for="pName">Full Name</label>
                  <input id="pName" class="form-input" value="${esc(user.fullName)}" required minlength="2" />
                </div>
                <div class="form-group">
                  <label class="form-label" for="pAvail">Availability</label>
                  <input id="pAvail" class="form-input" value="${esc(user.availability)}" placeholder="e.g. Weekends & Evenings" />
                </div>
              </div>

              <div class="form-row">
                <div class="form-group">
                  <label class="form-label" for="pUni">University / College (Bangladesh)</label>
                  <input id="pUni" class="form-input" list="bdUniversitiesProfile" value="${esc(user.university)}" placeholder="Search: National University, DU, BUET, NSU..." />
                  ${renderUniversityDatalist('bdUniversitiesProfile')}
                </div>
                <div class="form-group">
                  <label class="form-label" for="pDept">Department / Major</label>
                  <input id="pDept" class="form-input" value="${esc(user.department)}" placeholder="e.g. CSE" />
                </div>
              </div>

              <div class="form-group">
                <label class="form-label" for="pBio">About Me</label>
                <textarea id="pBio" class="form-textarea" rows="3" placeholder="Tell peers about your background, projects, and teaching style...">${esc(user.bio)}</textarea>
              </div>

              <div class="form-group">
                <label class="form-label">Skills I Can Teach</label>
                <div id="profileTeachTags"></div>
              </div>

              <div class="form-group">
                <label class="form-label">Skills I Want to Learn</label>
                <div id="profileLearnTags"></div>
              </div>

              <div style="display:flex;justify-content:flex-end">
                <button type="submit" class="btn btn-primary" id="saveProfileBtn">${icon('check')} Save Changes</button>
              </div>
            </form>

            <section class="card" id="appearanceSettingsCard">
              <div class="section-bar" style="flex-wrap:wrap">
                <h2 style="display:flex;align-items:center;gap:8px">${icon('palette')} Color Themes</h2>
                <div class="tabs" id="themeFilterTabs">
                  <button type="button" class="tab-btn active" data-tfilter="all">All (${THEMES.length})</button>
                  <button type="button" class="tab-btn" data-tfilter="light">Light</button>
                  <button type="button" class="tab-btn" data-tfilter="dark">Dark</button>
                </div>
              </div>
              <div class="theme-grid" id="themePickerGrid"></div>
            </section>

            <section class="card">
              <div class="section-bar">
                <h2>Reviews Received (${reviews.length})</h2>
              </div>
              ${
                reviews.length
                  ? `<div class="stack-md">
                       ${reviews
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
                           <div style="font-size:0.72rem;color:var(--text-muted);margin-top:6px">${esc(timeAgo(r.createdAt))}</div>
                         </div>`
                         )
                         .join('')}
                     </div>`
                  : '<p class="form-hint" style="margin:0">Complete a skill barter to start receiving verified peer reviews!</p>'
              }
            </section>

            <section class="card">
              <div class="section-bar">
                <h2>Account Security</h2>
              </div>
              <form id="passwordForm" style="margin-bottom:20px">
                <div class="form-row">
                  <div class="form-group">
                    <label class="form-label" for="curPass">Current Password</label>
                    <div class="password-wrap">
                      <input id="curPass" type="password" class="form-input" autocomplete="current-password" required />
                      <button type="button" class="password-toggle" data-toggle-pass="curPass" aria-label="Show password">${icon('eye')}</button>
                    </div>
                  </div>
                  <div class="form-group">
                    <label class="form-label" for="newPass">New Password</label>
                    <div class="password-wrap">
                      <input id="newPass" type="password" class="form-input" placeholder="Min 8 characters" autocomplete="new-password" minlength="8" maxlength="128" required />
                      <button type="button" class="password-toggle" data-toggle-pass="newPass" aria-label="Show password">${icon('eye')}</button>
                    </div>
                  </div>
                </div>
                <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
                  <button type="submit" class="btn btn-secondary btn-sm">Update Password</button>
                  <button type="button" class="btn btn-ghost btn-sm" id="logoutAllBtn">${icon('logout')} Sign Out All Devices</button>
                </div>
              </form>

              <div style="padding-top:16px;border-top:1px solid var(--border-subtle);display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:12px">
                <div>
                  <div style="font-weight:700;color:var(--danger);font-size:0.92rem">Danger Zone</div>
                  <div style="font-size:0.8rem;color:var(--text-muted)">Permanently delete your Barter account and data.</div>
                </div>
                <button type="button" class="btn btn-danger btn-sm" id="deleteAccountBtn">${icon('trash')} Delete Account</button>
              </div>
            </section>
          </div>
        </div>
      </div>
    `;

    container.querySelector('#profileInstallAppBtn')?.addEventListener('click', () => {
      ctx.promptInstallApp();
    });

    container.querySelector('#shareProfileBtn')?.addEventListener('click', () => {
      const skillsText = user.teachSkills.slice(0, 3).join(', ');
      shareContent({
        title: `${user.fullName} on Barter`,
        text: `Swap skills cashless with ${user.fullName}${skillsText ? ` (${skillsText})` : ''} on Barter!`,
        url: window.location.origin,
      });
    });

    const themeGridEl = container.querySelector('#themePickerGrid');
    const renderThemePicker = () => {
      const activeId = getThemeMeta(ctx.state.theme).id;
      const list = themeFilter === 'all' ? THEMES : THEMES.filter((t) => t.mode === themeFilter);
      themeGridEl.innerHTML = list
        .map((t) => {
          const isActive = t.id === activeId;
          const [bg, card, ink, accent] = t.swatches;
          return `
            <button type="button" class="theme-tile ${isActive ? 'active' : ''}" data-pick-theme="${t.id}" aria-pressed="${isActive}">
              <div class="theme-preview" style="background:${bg}">
                <div class="theme-preview-card" style="background:${card}">
                  <span class="theme-preview-line" style="background:${ink}"></span>
                  <span class="theme-preview-line short" style="background:${ink}"></span>
                </div>
                <span class="theme-preview-pill" style="background:${accent};color:${t.mode === 'light' ? '#fff' : '#111'}">
                  ${isActive ? icon('check', '0.85em') : ''}
                </span>
              </div>
              <div class="theme-tile-foot">
                <span class="theme-tile-name">${esc(t.name)}</span>
                <span class="theme-tile-tag">${isActive ? 'On' : esc(t.tag)}</span>
              </div>
            </button>
          `;
        })
        .join('');

      themeGridEl.querySelectorAll('[data-pick-theme]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const picked = ctx.setTheme(btn.dataset.pickTheme);
          renderThemePicker();
          showToast(`Theme switched to ${picked.name}`, 'success');
        });
      });
    };

    container.querySelectorAll('#themeFilterTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        themeFilter = btn.dataset.tfilter;
        container.querySelectorAll('#themeFilterTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderThemePicker();
      });
    });

    ctx.onPageEvent('theme:changed', () => renderThemePicker());
    renderThemePicker();

    const teachEditor = mountTagEditor(
      container.querySelector('#profileTeachTags'),
      user.teachSkills,
      'chip-teach',
      'Add a skill you can teach...'
    );
    const learnEditor = mountTagEditor(
      container.querySelector('#profileLearnTags'),
      user.learnSkills,
      'chip-learn',
      'Add a skill you want to learn...'
    );

    const refreshAvatarPreview = () => {
      const wrap = container.querySelector('#avatarPreviewWrap');
      const existingAvatar = wrap.querySelector('.avatar');
      if (existingAvatar) {
        existingAvatar.outerHTML = renderAvatar({ ...user, avatarUrl, avatarColor }, 'xl');
      }
    };

    container.querySelectorAll('#swatchRow .color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        avatarColor = btn.dataset.color;
        container.querySelectorAll('#swatchRow .color-swatch').forEach((b) => b.classList.toggle('active', b === btn));
        refreshAvatarPreview();
      });
    });

    container.querySelector('#avatarFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 4 * 1024 * 1024) {
        showToast('Please choose an image smaller than 4MB.', 'error');
        return;
      }
      try {
        avatarUrl = await resizeImageToDataUrl(file, 256);
        refreshAvatarPreview();
        showToast('Photo ready — click Save Changes to update your profile.', 'info');
      } catch {
        showToast('Could not process that image file.', 'error');
      }
    });

    container.querySelector('#profileEditForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = container.querySelector('#saveProfileBtn');
      btn.disabled = true;
      try {
        await api.updateProfile({
          fullName: container.querySelector('#pName').value.trim(),
          university: container.querySelector('#pUni').value.trim(),
          department: container.querySelector('#pDept').value.trim(),
          availability: container.querySelector('#pAvail').value.trim(),
          bio: container.querySelector('#pBio').value.trim(),
          teachSkills: teachEditor.getTags(),
          learnSkills: learnEditor.getTags(),
          avatarUrl,
          avatarColor,
        });
        await ctx.refreshSession();
        showToast('Profile saved!', 'success');
        await renderProfile(container, ctx);
      } catch (err) {
        showToast(err.message, 'error');
        btn.disabled = false;
      }
    });

    wirePasswordToggles(container);

    container.querySelector('#passwordForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await api.changePassword({
          currentPassword: container.querySelector('#curPass').value,
          newPassword: container.querySelector('#newPass').value,
        });
        container.querySelector('#curPass').value = '';
        container.querySelector('#newPass').value = '';
        showToast(res.message || 'Password updated successfully!', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('#logoutAllBtn')?.addEventListener('click', () => {
      openConfirmModal({
        title: 'Sign Out All Devices?',
        message: 'This immediately ends all active Barter sessions on phones, tablets, and other browsers.',
        confirmLabel: 'Sign Out Everywhere',
        danger: true,
        onConfirm: async () => {
          await api.logoutAll();
          ctx.disconnectEvents();
          ctx.state.user = null;
          ctx.renderShell();
          showToast('Signed out from all devices.', 'info');
          ctx.navigate('/login');
        },
      });
    });

    container.querySelector('#deleteAccountBtn').addEventListener('click', () => {
      openModal({
        title: 'Delete Your Account',
        bodyHtml: `
          <form id="confirmDeleteForm">
            <p style="margin:0 0 14px;color:var(--text-secondary)">
              This permanently deletes your profile, barters, messages, and teams. Enter your current password to confirm.
            </p>
            <div class="form-group">
              <label class="form-label" for="delPass">Current Password</label>
              <input id="delPass" type="password" class="form-input" required />
            </div>
            <div style="display:flex;justify-content:flex-end;gap:10px">
              <button type="button" class="btn btn-ghost" data-close-modal>Cancel</button>
              <button type="submit" class="btn btn-danger" id="confirmDeleteBtn">${icon('trash')} Permanently Delete</button>
            </div>
          </form>
        `,
        onMount(dialog) {
          dialog.querySelector('#confirmDeleteForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            const btn = dialog.querySelector('#confirmDeleteBtn');
            btn.disabled = true;
            try {
              await api.deleteAccount({ password: dialog.querySelector('#delPass').value });
              closeModal();
              ctx.disconnectEvents();
              ctx.state.user = null;
              ctx.renderShell();
              showToast('Your account has been deleted.', 'info');
              ctx.navigate('/');
            } catch (err) {
              showToast(err.message, 'error');
              btn.disabled = false;
            }
          });
        },
      });
    });
  } catch (err) {
    container.innerHTML = `<div class="container page-shell"><div class="empty-state"><h3>Failed to load profile</h3><p>${esc(err.message)}</p></div></div>`;
  }
}

function resizeImageToDataUrl(file, maxSize = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = () => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const c = canvas.getContext('2d');
        c.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}
