import { api } from '../api.js';
import { icon } from '../icons.js';
import {
  esc,
  renderAvatar,
  timeAgo,
  showToast,
  shareContent,
  openModal,
  closeModal,
  openProposeBarterModal,
  openPeerProfileModal,
} from '../ui.js';

export async function renderChat(container, ctx) {
  const params = new URLSearchParams(window.location.search);
  let conversations = [];
  let activeConvId = Number(params.get('c')) || null;
  let searchTerm = '';

  container.innerHTML = `
    <div class="container chat-shell">
      <div class="chat-layout" id="chatLayout">
        <aside class="chat-sidebar">
          <div class="chat-sidebar-head">
            <div style="display:flex;align-items:center;justify-content:space-between">
              <h2 style="margin:0;font-size:1.05rem">Messages</h2>
              <button type="button" class="btn btn-primary btn-sm" id="newChatBtn">${icon('plus')} New</button>
            </div>
            <div class="search-box" style="min-width:0">
              ${icon('search')}
              <input type="text" id="chatContactSearch" class="form-input" placeholder="Filter conversations..." />
            </div>
          </div>
          <div class="chat-contacts" id="chatContactsList">
            <div class="loader-wrap"><div class="spinner"></div></div>
          </div>
        </aside>

        <section class="chat-main" id="chatMainPane">
          <div class="empty-state" style="margin:auto;border:0;background:transparent">
            <div class="empty-state-icon">${icon('message')}</div>
            <h3>Select a conversation</h3>
            <p>Pick a peer on the left or click "New" to start coordinating your next skill swap or hackathon team.</p>
          </div>
        </section>
      </div>
    </div>
  `;

  const layoutEl = container.querySelector('#chatLayout');
  const contactsEl = container.querySelector('#chatContactsList');
  const mainPaneEl = container.querySelector('#chatMainPane');

  async function loadConversations() {
    try {
      const data = await api.listConversations();
      conversations = data.conversations || [];
      renderContacts();

      if (!activeConvId && conversations.length > 0 && window.innerWidth > 959) {
        activeConvId = conversations[0].id;
      }
      if (activeConvId) {
        const exists = conversations.find((c) => c.id === activeConvId);
        if (exists) {
          await openConversation(activeConvId);
        }
      }
    } catch (err) {
      contactsEl.innerHTML = `<p class="form-hint" style="padding:14px">${esc(err.message)}</p>`;
    }
  }

  function renderContacts() {
    const filtered = conversations.filter((c) => {
      if (!searchTerm) return true;
      return (
        c.peer.fullName.toLowerCase().includes(searchTerm) ||
        c.peer.university.toLowerCase().includes(searchTerm)
      );
    });

    if (!filtered.length) {
      contactsEl.innerHTML = `
        <div style="text-align:center;padding:28px 14px;color:var(--text-muted);font-size:0.86rem">
          No conversations yet.<br/>Click <strong>New</strong> to message a peer.
        </div>
      `;
      return;
    }

    contactsEl.innerHTML = filtered
      .map(
        (c) => `
      <div class="contact-row ${c.id === activeConvId ? 'active' : ''}" data-conv-id="${c.id}">
        ${renderAvatar(c.peer, 'sm')}
        <div class="contact-meta">
          <div class="contact-top">
            <span class="contact-name">${esc(c.peer.fullName)}</span>
            <span style="font-size:0.7rem;color:var(--text-muted)">${c.lastMessage ? esc(timeAgo(c.lastMessage.createdAt)) : ''}</span>
          </div>
          <div class="contact-top">
            <span class="contact-preview">${esc(c.lastMessage ? c.lastMessage.text : 'Start a conversation...')}</span>
            ${c.unreadCount > 0 ? `<span class="nav-badge">${c.unreadCount}</span>` : ''}
          </div>
        </div>
      </div>`
      )
      .join('');

    contactsEl.querySelectorAll('[data-conv-id]').forEach((row) => {
      row.addEventListener('click', () => openConversation(Number(row.dataset.convId)));
    });
  }

  async function openConversation(convId) {
    activeConvId = convId;
    const conv = conversations.find((c) => c.id === convId);
    if (!conv) return;

    conv.unreadCount = 0;
    renderContacts();
    layoutEl.classList.add('thread-open');

    mainPaneEl.innerHTML = `
      <div class="chat-thread-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0">
          <button type="button" class="icon-btn chat-back-btn" id="chatBackBtn" aria-label="Back to conversations">${icon('arrowLeft')}</button>
          <div style="display:flex;align-items:center;gap:10px;cursor:pointer;min-width:0" id="chatPeerHeader">
            ${renderAvatar(conv.peer, 'sm')}
            <div style="min-width:0">
              <div style="font-weight:800;font-size:0.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(conv.peer.fullName)}</div>
              <div style="font-size:0.76rem;color:var(--text-muted)">
                ${esc(conv.peer.university || 'Campus Student')} ${conv.peer.isOnline ? '• <span style="color:var(--accent)">Online</span>' : ''}
              </div>
            </div>
          </div>
        </div>
        <button type="button" class="btn btn-primary btn-sm" id="chatProposeBtn">${icon('exchange')} Propose Barter</button>
      </div>

      <div class="chat-messages" id="chatMessagesList">
        <div class="loader-wrap"><div class="spinner"></div></div>
      </div>

      <form class="chat-composer" id="chatComposerForm">
        <input type="text" id="chatMsgInput" class="form-input" placeholder="Write a message..." autocomplete="off" maxlength="2000" required />
        <button type="submit" class="btn btn-primary" id="chatSendBtn">${icon('send')} Send</button>
      </form>
    `;

    mainPaneEl.querySelector('#chatBackBtn')?.addEventListener('click', () => {
      layoutEl.classList.remove('thread-open');
    });
    mainPaneEl.querySelector('#chatPeerHeader')?.addEventListener('click', () => {
      openPeerProfileModal(conv.peer.id, ctx);
    });
    mainPaneEl.querySelector('#chatProposeBtn')?.addEventListener('click', () => {
      openProposeBarterModal(conv.peer, ctx.state.user, () => ctx.refreshSession());
    });

    const msgListEl = mainPaneEl.querySelector('#chatMessagesList');

    try {
      const { messages } = await api.getMessages(convId);
      ctx.refreshSession();
      renderMessageList(msgListEl, messages, ctx.state.user.id);
    } catch (err) {
      msgListEl.innerHTML = `<p class="form-hint">${esc(err.message)}</p>`;
    }

    const inputEl = mainPaneEl.querySelector('#chatMsgInput');
    mainPaneEl.querySelector('#chatComposerForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = inputEl.value.trim();
      if (!text) return;
      inputEl.value = '';
      try {
        const { message } = await api.sendMessage(convId, text);
        appendMessage(msgListEl, message, ctx.state.user.id);
        conv.lastMessage = message;
        conv.updatedAt = message.createdAt;
        conversations.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
        renderContacts();
      } catch (err) {
        showToast(err.message, 'error');
        inputEl.value = text;
      }
    });
    inputEl.focus();
  }

  function renderMessageList(el, messages, meId) {
    if (!messages.length) {
      const starters = [
        'Hey! Would love to swap skills with you.',
        'When are you usually free for a 1-hour session?',
        'Saw your profile on Barter — let’s connect!',
      ];
      el.innerHTML = `
        <div style="margin:auto;text-align:center;color:var(--text-muted);font-size:0.88rem;max-width:360px">
          <div style="font-weight:700;color:var(--text-primary);margin-bottom:4px">Start the conversation</div>
          <div>Pick a quick icebreaker or type your own message below:</div>
          <div class="icebreaker-row">
            ${starters.map((s) => `<button type="button" class="icebreaker-btn" data-icebreaker="${esc(s)}">${esc(s)}</button>`).join('')}
          </div>
        </div>`;
      el.querySelectorAll('[data-icebreaker]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const inp = mainPaneEl.querySelector('#chatMsgInput');
          if (inp) {
            inp.value = btn.dataset.icebreaker;
            inp.focus();
          }
        });
      });
      return;
    }
    el.innerHTML = messages.map((m) => messageBubbleHtml(m, meId)).join('');
    el.scrollTop = el.scrollHeight;
  }

  function appendMessage(el, msg, meId) {
    if (el.querySelector(`[data-msg-id="${msg.id}"]`)) return;
    if (el.querySelector('.form-hint') || !el.querySelector('.msg-bubble')) {
      el.innerHTML = '';
    }
    el.insertAdjacentHTML('beforeend', messageBubbleHtml(msg, meId));
    el.scrollTop = el.scrollHeight;
  }

  function messageBubbleHtml(m, meId) {
    const mine = Number(m.senderId) === Number(meId);
    return `
      <div class="msg-bubble ${mine ? 'sent' : 'received'}" data-msg-id="${m.id}">
        <div>${esc(m.text)}</div>
        <div class="msg-time">${esc(timeAgo(m.createdAt))}</div>
      </div>
    `;
  }

  async function openNewChatModal() {
    openModal({
      title: 'Start a New Conversation',
      bodyHtml: '<div class="loader-wrap"><div class="spinner"></div></div>',
    });
    try {
      const { peers } = await api.matches();
      if (!peers.length) {
        openModal({
          title: 'Start a New Conversation',
          bodyHtml: `
            <div class="empty-state" style="border:0;padding:18px 8px">
              <div class="empty-state-icon">${icon('users')}</div>
              <h3>No other members yet</h3>
              <p>Invite classmates to join Barter so you can message and swap skills.</p>
              <button type="button" class="btn btn-primary btn-sm" id="chatInvitePeersBtn">${icon('share')} Share Barter Link</button>
            </div>
          `,
          onMount(dialog) {
            dialog.querySelector('#chatInvitePeersBtn')?.addEventListener('click', () => {
              shareContent({
                title: 'Join Barter',
                text: 'Swap skills cashless with me on Barter!',
                url: window.location.origin,
              });
            });
          },
        });
        return;
      }
      openModal({
        title: 'Start a New Conversation',
        bodyHtml: `
          <div class="stack-md">
            ${peers
              .map(
                (p) => `
              <button type="button" class="card" data-start-peer="${p.id}" style="padding:12px;display:flex;align-items:center;gap:12px;text-align:left;width:100%">
                ${renderAvatar(p, 'sm')}
                <div style="flex:1;min-width:0">
                  <div style="font-weight:700">${esc(p.fullName)}</div>
                  <div style="font-size:0.78rem;color:var(--text-muted)">${esc(p.university || 'Student')} • ${esc(p.teachSkills.slice(0, 3).join(', '))}</div>
                </div>
                <span class="btn btn-secondary btn-sm">Chat</span>
              </button>`
              )
              .join('')}
          </div>
        `,
        onMount(dialog) {
          dialog.querySelectorAll('[data-start-peer]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              try {
                const { conversation } = await api.startConversation(Number(btn.dataset.startPeer));
                closeModal();
                if (!conversations.some((c) => c.id === conversation.id)) {
                  conversations.unshift(conversation);
                }
                await openConversation(conversation.id);
              } catch (err) {
                showToast(err.message, 'error');
              }
            });
          });
        },
      });
    } catch (err) {
      closeModal();
      showToast(err.message, 'error');
    }
  }

  container.querySelector('#newChatBtn').addEventListener('click', openNewChatModal);
  container.querySelector('#chatContactSearch').addEventListener('input', (e) => {
    searchTerm = e.target.value.trim().toLowerCase();
    renderContacts();
  });

  // Real-time incoming SSE messages
  ctx.onPageEvent('chat:message', async (msg) => {
    const conv = conversations.find((c) => c.id === msg.conversationId);
    if (!conv) {
      await loadConversations();
      return;
    }
    conv.lastMessage = msg;
    conv.updatedAt = msg.createdAt;

    if (msg.conversationId === activeConvId) {
      const msgListEl = mainPaneEl.querySelector('#chatMessagesList');
      if (msgListEl) appendMessage(msgListEl, msg, ctx.state.user.id);
      if (Number(msg.senderId) !== Number(ctx.state.user.id)) {
        api.getMessages(activeConvId).then(() => ctx.refreshSession()).catch(() => {});
      }
    } else if (Number(msg.senderId) !== Number(ctx.state.user.id)) {
      conv.unreadCount = (conv.unreadCount || 0) + 1;
    }

    conversations.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    renderContacts();
  });

  // Fallback sync on serverless hosts where SSE disconnects
  ctx.onPageEvent('poll:tick', async () => {
    try {
      const data = await api.listConversations();
      conversations = data.conversations || [];
      renderContacts();
      if (activeConvId) {
        const msgListEl = mainPaneEl.querySelector('#chatMessagesList');
        if (msgListEl) {
          const { messages } = await api.getMessages(activeConvId);
          for (const m of messages) appendMessage(msgListEl, m, ctx.state.user.id);
        }
      }
    } catch {
      // ignore transient network errors
    }
  });

  await loadConversations();
}
