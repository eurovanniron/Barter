import { api } from '../api.js';
import { icon } from '../icons.js';
import { esc, renderAvatar, renderStars, showToast, timeAgo } from '../ui.js';

export function renderClientReviewCard(r) {
  const reviewer = {
    fullName: r.reviewerName,
    avatarUrl: r.avatarUrl || '',
    avatarColor: r.avatarColor || '#ea580c',
  };

  return `
    <article class="card client-review-card">
      <div class="client-review-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          ${renderAvatar(reviewer, 'sm')}
          <div style="min-width:0">
            <div style="font-weight:800;font-size:0.94rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.reviewerName)}</div>
            <div style="font-size:0.76rem;color:var(--text-muted)">
              ${esc(r.reviewerRole || 'Barter User')} · ${esc(timeAgo(r.createdAt))}
            </div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
          ${renderStars(r.rating)}
          <span class="chip chip-amber" style="padding:2px 8px;font-size:0.72rem">${r.rating}.0</span>
        </div>
      </div>

      <p class="client-review-body">${esc(r.comment)}</p>

      ${
        r.adminReply
          ? `<div class="admin-reply-box">
               <div class="admin-reply-head">
                 <span class="chip chip-teach" style="padding:2px 8px;font-size:0.7rem">
                   ${icon('shield')} ${esc(r.adminRepliedBy || 'Barter Admin')}
                 </span>
                 ${r.adminRepliedAt ? `<span style="font-size:0.72rem;color:var(--text-muted)">${esc(timeAgo(r.adminRepliedAt))}</span>` : ''}
               </div>
               <p class="admin-reply-text">${esc(r.adminReply)}</p>
             </div>`
          : ''
      }
    </article>
  `;
}

export async function renderReviews(container, ctx) {
  container.innerHTML = `<div class="container page-shell"><div class="loader-wrap"><div class="spinner"></div></div></div>`;

  let data = { summary: { total: 0, avgRating: 0, repliedCount: 0, breakdown: { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } }, reviews: [] };
  try {
    data = await api.listSiteReviews(60);
  } catch (err) {
    showToast(err.message || 'Could not load reviews.', 'error');
  }

  const me = ctx.state.user;
  const defaultRole = me ? [me.department, me.university].filter(Boolean).join(' • ') : '';
  let selectedRating = 5;

  const { summary, reviews } = data;
  const total = summary.total || 0;

  container.innerHTML = `
    <div class="container page-shell">
      <div class="page-head">
        <div>
          <h1 class="page-title">Client Reviews &amp; Feedback</h1>
          <p class="page-subtitle">Share your experience with Barter — our team reads and replies directly.</p>
        </div>
        <a class="btn btn-primary btn-sm" href="#writeReviewCard">${icon('star')} Write a Review</a>
      </div>

      <div class="reviews-layout">
        <aside class="stack-lg">
          <div class="card">
            <div style="display:flex;align-items:center;gap:16px;margin-bottom:16px">
              <div style="text-align:center;min-width:86px">
                <div style="font-size:2.3rem;font-weight:800;line-height:1;color:var(--accent)">${total ? summary.avgRating.toFixed(1) : '—'}</div>
                <div style="margin:6px 0 4px">${renderStars(Math.round(summary.avgRating || 5))}</div>
                <div style="font-size:0.76rem;color:var(--text-muted)">${total} ${total === 1 ? 'review' : 'reviews'}</div>
              </div>
              <div style="flex:1;display:flex;flex-direction:column;gap:6px">
                ${[5, 4, 3, 2, 1]
                  .map((star) => {
                    const cnt = summary.breakdown?.[star] || 0;
                    const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
                    return `
                      <div class="rating-bar-row">
                        <span class="rating-bar-lbl">${star}★</span>
                        <div class="rating-bar-track"><div class="rating-bar-fill" style="width:${pct}%"></div></div>
                        <span class="rating-bar-cnt">${cnt}</span>
                      </div>`;
                  })
                  .join('')}
              </div>
            </div>
            <div style="display:flex;justify-content:space-between;font-size:0.8rem;color:var(--text-secondary);padding-top:12px;border-top:1px solid var(--border-subtle)">
              <span>${icon('shield')} Official Admin Replies</span>
              <strong>${summary.repliedCount || 0} answered</strong>
            </div>
          </div>

          <form class="card" id="writeReviewCard">
            <div class="section-bar" style="margin-bottom:12px">
              <h2 style="font-size:1.05rem">${icon('sparkles')} Leave a Review</h2>
            </div>

            <div class="form-group">
              <label class="form-label">Your Rating</label>
              <div class="star-picker" id="siteStarPicker">
                ${[1, 2, 3, 4, 5]
                  .map((n) => `<button type="button" class="active" data-star="${n}" aria-label="${n} stars">★</button>`)
                  .join('')}
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="srName">Your Name</label>
              <input id="srName" class="form-input" value="${esc(me?.fullName || '')}" placeholder="e.g. Tanvir Ahmed" required minlength="2" maxlength="80" />
            </div>

            <div class="form-row">
              <div class="form-group">
                <label class="form-label" for="srRole">University / Role (Optional)</label>
                <input id="srRole" class="form-input" value="${esc(defaultRole)}" placeholder="e.g. DU Student / Designer" maxlength="100" />
              </div>
              <div class="form-group">
                <label class="form-label" for="srEmail">Email (Optional, private)</label>
                <input id="srEmail" type="email" class="form-input" value="${esc(me?.email || '')}" placeholder="you@example.com" maxlength="120" />
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="srComment">Your Review</label>
              <textarea id="srComment" class="form-textarea" rows="3" placeholder="Tell us what you love about Barter or what we can improve..." required minlength="5" maxlength="1000"></textarea>
            </div>

            <button type="submit" class="btn btn-primary btn-block" id="submitSiteReviewBtn">
              ${icon('send')} Publish Review
            </button>
          </form>
        </aside>

        <section class="stack-md">
          <div class="section-bar" style="margin-bottom:4px">
            <h2>All Client Reviews (${reviews.length})</h2>
          </div>

          ${
            reviews.length
              ? reviews.map((r) => renderClientReviewCard(r)).join('')
              : `<div class="empty-state">
                   <div class="empty-state-icon">${icon('star')}</div>
                   <h3>Be the First to Review Barter!</h3>
                   <p>Share your feedback on the left — our admin team responds directly to client reviews.</p>
                 </div>`
          }
        </section>
      </div>
    </div>
  `;

  const starButtons = [...container.querySelectorAll('#siteStarPicker button')];
  const paintStars = () => {
    starButtons.forEach((b) => b.classList.toggle('active', Number(b.dataset.star) <= selectedRating));
  };
  starButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedRating = Number(btn.dataset.star);
      paintStars();
    });
  });

  container.querySelector('#writeReviewCard').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = container.querySelector('#submitSiteReviewBtn');
    btn.disabled = true;
    try {
      await api.createSiteReview({
        name: container.querySelector('#srName').value.trim(),
        role: container.querySelector('#srRole').value.trim(),
        email: container.querySelector('#srEmail').value.trim(),
        rating: selectedRating,
        comment: container.querySelector('#srComment').value.trim(),
      });
      showToast('Review published! Thank you for your feedback.', 'success');
      await renderReviews(container, ctx);
    } catch (err) {
      showToast(err.message || 'Could not publish review.', 'error');
      btn.disabled = false;
    }
  });
}
