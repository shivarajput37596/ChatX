(function () {
  const { API, utils, StatusManager, CallManager } = window.ChatX;

  const AVATAR_SWATCHES = [
    '#00a884', '#2563eb', '#7c3aed', '#db2777', '#ea580c',
    '#0891b2', '#65a30d', '#dc2626', '#4f46e5', '#0d9488'
  ];

  const AI_VOICE_SPEEDS = [0.9, 1.0, 1.15, 1.3, 1.5, 1.75];
  const VOICE_RATE_KEY = 'chatx_ai_voice_rate';
  const AUTO_VOICE_KEY = 'chatx_ai_auto_voice';
  const GIRL_VOICE_KEY = 'chatx_ai_girl_voice';
  const BOY_VOICE_KEY = 'chatx_ai_boy_voice';
  const WALLPAPER_KEY = 'chatx_wallpaper';

  const PRESET_WALLPAPERS = [
    {
      id: 'default',
      name: 'Default Doodle',
      bg: '',
      thumb: 'radial-gradient(circle at 20% 20%, rgba(0, 194, 146, 0.35), transparent 55%), linear-gradient(135deg, #0b181d, #0f252b)',
      doodle: true
    },
    {
      id: 'aurora',
      name: 'Midnight Aurora',
      bg: 'radial-gradient(circle at 18% 15%, rgba(0, 210, 155, 0.28), transparent 45%), radial-gradient(circle at 82% 82%, rgba(56, 189, 248, 0.24), transparent 46%), radial-gradient(circle at 72% 20%, rgba(168, 85, 247, 0.22), transparent 42%), linear-gradient(160deg, #071918 0%, #0a1220 100%)',
      thumb: 'radial-gradient(circle at 20% 20%, #00d29b, transparent 50%), radial-gradient(circle at 80% 80%, #3b82f6, transparent 50%), linear-gradient(160deg, #071918, #1e1b4b)',
      doodle: true
    },
    {
      id: 'ocean',
      name: 'Ocean Breeze',
      bg: 'radial-gradient(circle at 85% 15%, rgba(56, 189, 248, 0.25), transparent 48%), linear-gradient(160deg, #052230 0%, #0a3c4a 52%, #061c28 100%)',
      thumb: 'linear-gradient(135deg, #0284c7, #0f766e, #052230)',
      doodle: true
    },
    {
      id: 'sunset',
      name: 'Sunset Glow',
      bg: 'radial-gradient(circle at 20% 85%, rgba(251, 146, 60, 0.26), transparent 48%), radial-gradient(circle at 80% 15%, rgba(244, 63, 94, 0.24), transparent 48%), linear-gradient(160deg, #1f1224 0%, #31152b 52%, #1d1a26 100%)',
      thumb: 'linear-gradient(135deg, #f97316, #e11d48, #4c1d95)',
      doodle: true
    },
    {
      id: 'lavender',
      name: 'Lavender Dream',
      bg: 'radial-gradient(circle at 20% 20%, rgba(168, 85, 247, 0.28), transparent 46%), radial-gradient(circle at 80% 80%, rgba(236, 72, 153, 0.22), transparent 48%), linear-gradient(160deg, #140f24 0%, #1e1635 100%)',
      thumb: 'linear-gradient(135deg, #9333ea, #ec4899, #1e1b4b)',
      doodle: true
    },
    {
      id: 'forest',
      name: 'Forest Mist',
      bg: 'radial-gradient(circle at 50% 10%, rgba(34, 197, 94, 0.20), transparent 50%), linear-gradient(170deg, #081c15 0%, #133126 55%, #071611 100%)',
      thumb: 'linear-gradient(135deg, #059669, #14532d, #06281c)',
      doodle: true
    },
    {
      id: 'rose',
      name: 'Rose Velvet',
      bg: 'radial-gradient(circle at 80% 20%, rgba(244, 114, 182, 0.24), transparent 48%), linear-gradient(160deg, #210c19 0%, #361326 55%, #160911 100%)',
      thumb: 'linear-gradient(135deg, #db2777, #831843, #1f0a17)',
      doodle: true
    },
    {
      id: 'graphite',
      name: 'Starry Night',
      bg: 'radial-gradient(circle at 30% 20%, rgba(99, 102, 241, 0.20), transparent 45%), radial-gradient(circle at 75% 75%, rgba(14, 165, 233, 0.16), transparent 45%), linear-gradient(160deg, #090d16 0%, #111827 100%)',
      thumb: 'linear-gradient(135deg, #1e293b, #312e81, #090d16)',
      doodle: false
    },
    {
      id: 'minimal',
      name: 'Minimal Clean',
      bg: 'none',
      thumb: 'linear-gradient(135deg, #172126, #0d1418)',
      doodle: false
    }
  ];

  function loadSavedWallpaper() {
    try {
      const raw = localStorage.getItem(WALLPAPER_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return { id: 'default', customUrl: '', showDoodle: true, dim: 0 };
  }

  function applyWallpaper(cfg) {
    const root = document.documentElement;
    const settings = Object.assign({ id: 'default', customUrl: '', showDoodle: true, dim: 0 }, cfg || loadSavedWallpaper());
    if (settings.id === 'custom' && settings.customUrl) {
      root.style.setProperty('--custom-wp-bg', `url("${settings.customUrl}")`);
    } else {
      const preset = PRESET_WALLPAPERS.find((p) => p.id === settings.id) || PRESET_WALLPAPERS[0];
      if (!preset.bg) root.style.removeProperty('--custom-wp-bg');
      else root.style.setProperty('--custom-wp-bg', preset.bg);
    }
    if (settings.showDoodle) {
      root.style.removeProperty('--custom-doodle-opacity');
    } else {
      root.style.setProperty('--custom-doodle-opacity', '0');
    }
    const dimVal = Math.max(0, Math.min(0.75, Number(settings.dim) || 0));
    root.style.setProperty('--custom-wp-dim', String(dimVal));
  }

  const state = {
    user: null,
    socket: null,
    users: [],
    conversations: [],
    activeConvId: null,
    messagesByConv: new Map(),
    typingByConv: new Map(),
    calls: [],
    requests: { incoming: [], outgoing: [] },
    filter: 'all',
    searchQuery: '',
    replyTo: null,
    inChatSearch: { open: false, query: '', matches: [], index: -1 },
    selectMode: false,
    selectedMsgIds: new Set(),
    typingTimeout: null,
    isTypingSent: false,
    recorder: null,
    recChunks: [],
    recTimer: null,
    recSeconds: 0,
    recStream: null,
    recCancelled: false,
    currentEmojiCat: 'smileys',
    currentGifCat: 'all',
    lastNewMsgId: null,
    aiVoiceRate: Number(localStorage.getItem(VOICE_RATE_KEY)) || 1.15,
    aiAutoVoice: localStorage.getItem(AUTO_VOICE_KEY) === '1',
    aiGirlVoiceName: localStorage.getItem(GIRL_VOICE_KEY) || '',
    aiBoyVoiceName: localStorage.getItem(BOY_VOICE_KEY) || '',
    cachedVoices: [],
    deferredInstallPrompt: null,
    revealedMediaIds: new Set()
  };

  const CACHE_KEY_CONVS = 'chatx_cache_convs_v1';
  const CACHE_KEY_MSGS_PREFIX = 'chatx_cache_msgs_v1_';

  function saveConvsCache() {
    try {
      localStorage.setItem(CACHE_KEY_CONVS, JSON.stringify(state.conversations.slice(0, 60)));
    } catch {}
  }

  function loadConvsCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY_CONVS);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.conversations = parsed;
          renderConversations();
        }
      }
    } catch {}
  }

  function saveMsgsCache(convId) {
    try {
      const list = (state.messagesByConv.get(convId) || []).slice(-120);
      localStorage.setItem(`${CACHE_KEY_MSGS_PREFIX}${convId}`, JSON.stringify(list));
    } catch {}
  }

  function loadMsgsCache(convId) {
    try {
      const raw = localStorage.getItem(`${CACHE_KEY_MSGS_PREFIX}${convId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          state.messagesByConv.set(convId, parsed);
          return true;
        }
      }
    } catch {}
    return false;
  }

  const ICON_SINGLE_TICK = `<span class="tick" title="Sent"><svg viewBox="0 0 16 15" width="15" height="14" fill="currentColor"><path d="M10.91 3.316l-.478-.372a.365.365 0 0 0-.51.063L4.566 9.879a.32.32 0 0 1-.484.033L1.891 7.769a.366.366 0 0 0-.515.006l-.423.433a.364.364 0 0 0 .006.514l3.258 3.185c.143.14.361.125.484-.033l6.272-8.048a.365.365 0 0 0-.063-.51z"/></svg></span>`;
  const ICON_DOUBLE_TICK = (isRead) => `<span class="tick ${isRead ? 'read' : ''}" title="${isRead ? 'Read' : 'Delivered'}"><svg viewBox="0 0 16 15" width="16" height="14" fill="currentColor"><path d="M15.01 3.316l-.478-.372a.365.365 0 0 0-.51.063L8.666 9.879a.32.32 0 0 1-.484.033l-.358-.325a.319.319 0 0 0-.484.032l-.378.483a.418.418 0 0 0 .036.541l1.32 1.266c.143.14.361.125.484-.033l6.272-8.048a.366.366 0 0 0-.064-.512zm-4.1 0l-.478-.372a.365.365 0 0 0-.51.063L4.566 9.879a.32.32 0 0 1-.484.033L1.891 7.769a.366.366 0 0 0-.515.006l-.423.433a.364.364 0 0 0 .006.514l3.258 3.185c.143.14.361.125.484-.033l6.272-8.048a.365.365 0 0 0-.063-.51z"/></svg></span>`;

  document.addEventListener('DOMContentLoaded', () => {
    utils.initTheme();
    applyWallpaper();
    preloadSpeechVoices();
    registerPWA();
    bindAuthUI();
    bindShellUI();
    initEmojiPicker();
    initGifPicker();

    StatusManager.init({
      getCurrentUser: () => state.user,
      openModal,
      closeModal,
      replyToStatus: handleStatusReply
    });

    bootstrapSession();
  });

  async function bootstrapSession() {
    const token = API.getToken();
    if (!token) {
      showAuthScreen();
      return;
    }
    try {
      const { user } = await API.request('/api/auth/me');
      enterApp(user);
    } catch {
      API.setToken('');
      showAuthScreen();
    }
  }

  function showAuthScreen() {
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('app-shell').classList.add('hidden');
  }

  async function enterApp(user) {
    state.user = user;
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-shell').classList.remove('hidden');
    utils.renderAvatarInto(document.getElementById('rail-my-avatar'), user);
    document.getElementById('admin-panel-btn').classList.toggle('hidden', !user.isAdmin);

    connectSocket();
    loadConvsCache();
    await Promise.all([loadUsers(), loadConversations(), loadCalls(), loadRequests(), StatusManager.load()]);
    checkPendingConnectParam();
  }

  function bindAuthUI() {
    const tabs = document.querySelectorAll('.auth-tab');
    const loginForm = document.getElementById('login-form');
    const regForm = document.getElementById('register-form');
    const errBox = document.getElementById('auth-error');

    const showErr = (msg) => { errBox.textContent = msg; errBox.classList.remove('hidden'); };
    const clearErr = () => errBox.classList.add('hidden');

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => {
        clearErr();
        tabs.forEach((t) => t.classList.remove('active'));
        tab.classList.add('active');
        const mode = tab.getAttribute('data-auth-tab');
        loginForm.classList.toggle('hidden', mode !== 'login');
        regForm.classList.toggle('hidden', mode !== 'register');
      });
    });

    document.querySelectorAll('.toggle-pw').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById(btn.getAttribute('data-target'));
        if (input) input.type = input.type === 'password' ? 'text' : 'password';
      });
    });

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErr();
      const email = document.getElementById('login-email').value.trim();
      const password = document.getElementById('login-password').value;
      const btn = document.getElementById('login-submit');
      btn.disabled = true;
      btn.textContent = 'Logging in...';
      try {
        const { token, user } = await API.request('/api/auth/login', {
          method: 'POST',
          body: { email, password }
        });
        API.setToken(token);
        await enterApp(user);
        utils.showToast(`Welcome back, ${user.name}!`, 'success');
      } catch (err) {
        showErr(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Log In to ChatX';
      }
    });

    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearErr();
      const name = document.getElementById('reg-name').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const password = document.getElementById('reg-password').value;
      const btn = document.getElementById('reg-submit');
      btn.disabled = true;
      btn.textContent = 'Creating account...';
      try {
        const { token, user } = await API.request('/api/auth/register', {
          method: 'POST',
          body: { name, email, password }
        });
        API.setToken(token);
        await enterApp(user);
        utils.showToast(`Account created! Welcome, ${user.name}!`, 'success');
      } catch (err) {
        showErr(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Create Free Account';
      }
    });
  }

  function connectSocket() {
    if (state.socket) {
      state.socket.disconnect();
      state.socket = null;
    }
    const socket = io({ auth: { token: API.getToken() } });
    state.socket = socket;

    CallManager.init(socket, {
      getCurrentUser: () => state.user,
      getUsers: () => state.users,
      openModal,
      closeModal,
      openConversation: (convId) => { if (convId) openConversation(convId); }
    });

    socket.on('presence:snapshot', ({ onlineUserIds }) => {
      const set = new Set(onlineUserIds || []);
      state.users.forEach((u) => { u.online = u.isBot || set.has(u.id); });
      state.conversations.forEach((c) => {
        if (c.otherUser) c.otherUser.online = c.otherUser.isBot || set.has(c.otherUser.id);
        (c.memberUsers || []).forEach((m) => { m.online = m.isBot || set.has(m.id); });
      });
      renderConversations();
      renderChatHeader();
    });

    socket.on('presence:update', ({ userId, online, lastSeen }) => {
      state.users.forEach((u) => {
        if (u.id === userId) { u.online = online; u.lastSeen = lastSeen; }
      });
      state.conversations.forEach((c) => {
        if (c.otherUser && c.otherUser.id === userId) {
          c.otherUser.online = online;
          c.otherUser.lastSeen = lastSeen;
        }
        (c.memberUsers || []).forEach((m) => {
          if (m.id === userId) { m.online = online; m.lastSeen = lastSeen; }
        });
      });
      renderConversations();
      renderChatHeader();
    });

    socket.on('directory:updated', () => loadUsers());

    socket.on('user:updated', ({ user }) => {
      if (state.user && state.user.id === user.id) {
        state.user = Object.assign({}, state.user, user);
        utils.renderAvatarInto(document.getElementById('rail-my-avatar'), state.user);
      }
      loadUsers();
      loadConversations();
    });

    socket.on('conversation:updated', (conv) => {
      upsertConversation(conv);
      renderConversations();
      if (state.activeConvId === conv.id) {
        renderChatHeader();
        syncBlockedUI(conv);
        if (!document.getElementById('info-drawer').classList.contains('hidden')) renderInfoDrawer();
      }
    });

    socket.on('conversation:removed', ({ conversationId }) => {
      state.conversations = state.conversations.filter((c) => c.id !== conversationId);
      state.messagesByConv.delete(conversationId);
      if (state.activeConvId === conversationId) {
        state.activeConvId = null;
        document.getElementById('chat-view').classList.add('hidden');
        document.getElementById('empty-state').classList.remove('hidden');
        document.getElementById('info-drawer').classList.add('hidden');
        document.body.classList.remove('mobile-chat-open');
      }
      renderConversations();
    });

    socket.on('message:new', ({ message }) => {
      const convId = message.conversationId;
      if (!state.messagesByConv.has(convId)) state.messagesByConv.set(convId, []);
      const list = state.messagesByConv.get(convId);
      if (!list.some((m) => m.id === message.id)) list.push(message);
      saveMsgsCache(convId);

      const conv = getConversation(convId);
      if (!conv) loadConversations();

      if (state.activeConvId === convId) {
        state.lastNewMsgId = message.id;
        renderMessages(true);
        if (message.senderId !== state.user.id && message.type !== 'system') {
          socket.emit('message:read', { conversationId: convId });
          // Auto-speak incoming AI reply when Auto Voice is enabled
          if (state.aiAutoVoice && message.text && conv) {
            const sender = (conv.memberUsers || []).find((m) => m.id === message.senderId);
            if (sender && sender.isBot) {
              speakAIText(message.text, sender.aiPersona === 'girl' ? 'girl' : 'boy', null);
            }
          }
        }
      } else if (message.senderId !== state.user.id && message.type !== 'system') {
        if (!conv || !conv.isMuted) utils.playNotificationSound();
      }
      renderConversations();
    });

    socket.on('message:updated', ({ message }) => {
      const list = state.messagesByConv.get(message.conversationId);
      if (list) {
        const idx = list.findIndex((m) => m.id === message.id);
        if (idx !== -1) list[idx] = message;
      }
      if (state.activeConvId === message.conversationId) renderMessages(false);
      renderConversations();
    });

    socket.on('message:removed', ({ conversationId, messageId }) => {
      const list = state.messagesByConv.get(conversationId);
      if (list) state.messagesByConv.set(conversationId, list.filter((m) => m.id !== messageId));
      state.selectedMsgIds.delete(messageId);
      if (state.activeConvId === conversationId) renderMessages(false);
    });

    socket.on('conversation:cleared', ({ conversationId }) => {
      state.messagesByConv.set(conversationId, []);
      exitSelectMode();
      if (state.activeConvId === conversationId) renderMessages(false);
      renderConversations();
    });

    socket.on('message:receipt', ({ conversationId, messageIds, readerId, type }) => {
      const list = state.messagesByConv.get(conversationId);
      const idSet = new Set(messageIds || []);
      if (list) {
        for (const m of list) {
          if (!idSet.has(m.id)) continue;
          m.deliveredTo = Array.isArray(m.deliveredTo) ? m.deliveredTo : [m.senderId];
          if (!m.deliveredTo.includes(readerId)) m.deliveredTo.push(readerId);
          if (type === 'read') {
            m.readBy = Array.isArray(m.readBy) ? m.readBy : [m.senderId];
            if (!m.readBy.includes(readerId)) m.readBy.push(readerId);
          }
        }
        saveMsgsCache(conversationId);
      }
      // Patch ONLY the tick SVG in-place so videos/images/audio NEVER reload or blink!
      if (state.activeConvId === conversationId) {
        const conv = getConversation(conversationId);
        if (conv && list) {
          for (const msgId of idSet) {
            const msg = list.find((m) => m.id === msgId);
            const row = document.getElementById(`msg-${msgId}`);
            if (!msg || !row) continue;
            const meta = row.querySelector('.msg-meta');
            if (meta) {
              meta.innerHTML = `<span>${utils.formatTime(msg.createdAt)}</span>${renderTickForMessage(msg, conv)}`;
            }
          }
        }
      }
      renderConversations();
    });

    socket.on('typing:update', ({ conversationId, userId, userName, isTyping }) => {
      if (!state.typingByConv.has(conversationId)) state.typingByConv.set(conversationId, new Map());
      const map = state.typingByConv.get(conversationId);
      if (isTyping) map.set(userId, userName);
      else map.delete(userId);
      renderConversations();
      if (state.activeConvId === conversationId) renderChatHeader();
    });

    socket.on('status:updated', (payload) => StatusManager.setData(payload));
    socket.on('calls:updated', ({ calls }) => {
      state.calls = calls || [];
      renderCallsList();
    });

    socket.on('requests:updated', (payload) => {
      state.requests = payload || { incoming: [], outgoing: [] };
      renderRequestsList();
    });

    socket.on('request:incoming', ({ request }) => {
      utils.playNotificationSound();
      const senderName = request && request.user ? request.user.name : 'Someone';
      utils.showToast(`New chat request from ${senderName}!`, 'info');
      loadRequests();
    });

    socket.on('request:accepted', ({ userName }) => {
      utils.playNotificationSound();
      utils.showToast(`${userName || 'User'} accepted your chat request! 🎉`, 'success');
      loadConversations();
    });

    socket.on('request:declined', ({ userName }) => {
      utils.showToast(`${userName || 'User'} declined your chat request.`);
    });

    socket.on('account:banned', ({ reason }) => {
      API.setToken('');
      if (state.socket) state.socket.disconnect();
      closeModal();
      state.user = null;
      showAuthScreen();
      utils.showToast(`Account banned: ${reason || 'Suspended by Admin'}`, 'error');
    });

    socket.on('account:deleted', () => {
      API.setToken('');
      if (state.socket) state.socket.disconnect();
      closeModal();
      state.user = null;
      showAuthScreen();
      utils.showToast('Your account has been removed by Admin.', 'error');
    });
  }

  async function loadUsers() {
    try {
      const { users } = await API.request('/api/users');
      state.users = users || [];
    } catch (err) {
      console.warn('loadUsers error:', err.message);
    }
  }

  async function loadConversations() {
    try {
      const { conversations } = await API.request('/api/conversations');
      state.conversations = conversations || [];
      saveConvsCache();
      renderConversations();
      if (state.activeConvId) renderChatHeader();
    } catch (err) {
      console.warn('loadConversations error:', err.message);
    }
  }

  async function loadMessages(convId) {
    // Show cached messages immediately (no flicker/empty flash)
    if (!state.messagesByConv.has(convId) && loadMsgsCache(convId)) {
      if (state.activeConvId === convId) renderMessages(true);
    }
    try {
      const { messages } = await API.request(`/api/conversations/${convId}/messages`);
      state.messagesByConv.set(convId, messages || []);
      saveMsgsCache(convId);
      if (state.activeConvId === convId) renderMessages(true);
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  async function loadCalls() {
    try {
      const { calls } = await API.request('/api/calls');
      state.calls = calls || [];
      renderCallsList();
    } catch (err) {
      console.warn('loadCalls error:', err.message);
    }
  }

  async function loadRequests() {
    try {
      const res = await API.request('/api/requests');
      state.requests = {
        incoming: Array.isArray(res.incoming) ? res.incoming : [],
        outgoing: Array.isArray(res.outgoing) ? res.outgoing : []
      };
      renderRequestsList();
    } catch (err) {
      console.warn('loadRequests error:', err.message);
    }
  }

  function getConversation(id) {
    return state.conversations.find((c) => c.id === id) || null;
  }

  function upsertConversation(conv) {
    const idx = state.conversations.findIndex((c) => c.id === conv.id);
    if (idx !== -1) state.conversations[idx] = conv;
    else state.conversations.unshift(conv);
    state.conversations.sort((a, b) => {
      if (Boolean(a.isPinned) !== Boolean(b.isPinned)) return a.isPinned ? -1 : 1;
      const aT = a.lastMessage ? a.lastMessage.createdAt : a.updatedAt;
      const bT = b.lastMessage ? b.lastMessage.createdAt : b.updatedAt;
      return bT - aT;
    });
    saveConvsCache();
  }

  function bindShellUI() {
    document.querySelectorAll('.rail-btn[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        document.querySelectorAll('.rail-btn[data-tab]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        document.querySelectorAll('.sidebar-pane').forEach((p) => p.classList.remove('active'));
        document.getElementById(`pane-${tab}`).classList.add('active');
        if (tab === 'status') StatusManager.load();
        if (tab === 'calls') loadCalls();
        if (tab === 'requests') loadRequests();
      });
    });

    document.getElementById('install-app-btn').addEventListener('click', () => handleInstallApp());
    document.getElementById('admin-panel-btn').addEventListener('click', () => openAdminPanelModal());
    document.getElementById('my-profile-btn').addEventListener('click', () => openProfileModal());

    // AI Switch & Voice Speed Toolbar Controls
    document.getElementById('header-ai-switch-btn').addEventListener('click', () => toggleSwitchAI());
    document.getElementById('ai-pick-girl').addEventListener('click', () => openAIConversation('girl'));
    document.getElementById('ai-pick-boy').addEventListener('click', () => openAIConversation('boy'));
    document.getElementById('ai-voice-settings-btn').addEventListener('click', () => openAIVoiceSettingsModal());
    document.getElementById('ai-voice-speed-btn').addEventListener('click', () => cycleAIVoiceSpeed());
    document.getElementById('ai-auto-voice-btn').addEventListener('click', () => toggleAIAutoVoice());
    syncAIVoiceButtons();

    // Multi-select delete bar controls
    document.getElementById('select-cancel-btn').addEventListener('click', () => exitSelectMode());
    document.getElementById('select-all-btn').addEventListener('click', () => toggleSelectAllMessages());
    document.getElementById('select-delete-btn').addEventListener('click', () => openBulkDeleteModal());

    const searchInput = document.getElementById('chat-search-input');
    const searchClear = document.getElementById('chat-search-clear');
    searchInput.addEventListener('input', () => {
      state.searchQuery = searchInput.value.trim().toLowerCase();
      searchClear.classList.toggle('hidden', !state.searchQuery);
      renderConversations();
    });
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      state.searchQuery = '';
      searchClear.classList.add('hidden');
      renderConversations();
    });

    document.querySelectorAll('.filter-chips .chip').forEach((chip) => {
      chip.addEventListener('click', () => {
        document.querySelectorAll('.filter-chips .chip').forEach((c) => c.classList.remove('active'));
        chip.classList.add('active');
        state.filter = chip.getAttribute('data-filter');
        renderConversations();
      });
    });

    document.getElementById('new-chat-btn').addEventListener('click', () => openNewChatModal());
    document.getElementById('new-group-btn').addEventListener('click', () => openNewGroupModal());
    document.getElementById('empty-new-chat-btn').addEventListener('click', () => openNewChatModal());
    document.getElementById('empty-new-group-btn').addEventListener('click', () => openNewGroupModal());
    document.getElementById('start-new-call-btn').addEventListener('click', () => openNewCallModal());
    document.getElementById('req-scan-qr-btn').addEventListener('click', () => openQRScannerModal());
    const reqIdInp = document.getElementById('req-id-input');
    const sendReqById = () => {
      const val = reqIdInp.value.trim();
      if (!val) return;
      reqIdInp.value = '';
      connectByChatXId(val);
    };
    document.getElementById('req-id-send-btn').addEventListener('click', sendReqById);
    reqIdInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') sendReqById(); });

    document.getElementById('mobile-back-btn').addEventListener('click', () => {
      if (document.body.classList.contains('call-split-active')) {
        document.body.classList.toggle('split-show-list');
        return;
      }
      document.body.classList.remove('mobile-chat-open');
    });
    document.getElementById('chat-header-avatar').addEventListener('click', (e) => {
      const conv = getConversation(state.activeConvId);
      if (conv && conv.avatarUrl) {
        e.stopPropagation();
        openAvatarViewer(conv);
      }
    });
    document.getElementById('chat-header-info').addEventListener('click', () => toggleInfoDrawer(true));
    document.getElementById('close-drawer-btn').addEventListener('click', () => toggleInfoDrawer(false));
    document.getElementById('chat-voice-call-btn').addEventListener('click', () => {
      const conv = getConversation(state.activeConvId);
      if (conv) CallManager.startCall(conv, 'voice');
    });
    document.getElementById('chat-video-call-btn').addEventListener('click', () => {
      const conv = getConversation(state.activeConvId);
      if (conv) CallManager.startCall(conv, 'video');
    });

    const menuBtn = document.getElementById('chat-menu-btn');
    const menu = document.getElementById('chat-dropdown-menu');
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const conv = getConversation(state.activeConvId);
      if (!conv) return;
      const isDirectNotBot = conv.type === 'direct' && conv.otherUser && !conv.otherUser.isBot;
      menu.querySelector('[data-action="leave"]').classList.toggle('hidden', conv.type !== 'group');
      const blockBtn = menu.querySelector('[data-action="block"]');
      blockBtn.classList.toggle('hidden', !isDirectNotBot);
      if (isDirectNotBot) {
        blockBtn.textContent = conv.blockedByMe ? `Unblock ${conv.name}` : `Block ${conv.name}`;
      }
      menu.querySelector('[data-action="report"]').textContent = conv.type === 'group' ? 'Report Group' : 'Report Contact';
      menu.querySelector('[data-action="pin"]').textContent = conv.isPinned ? 'Unpin Chat' : 'Pin Chat';
      menu.querySelector('[data-action="mute"]').textContent = conv.isMuted ? 'Unmute Notifications' : 'Mute Notifications';
      menu.querySelector('[data-action="media-visibility"]').textContent = conv.mediaHidden ? '🙈 Media Visibility: Off' : '🖼️ Media Visibility: On';
      const curTheme = document.documentElement.getAttribute('data-theme') || 'dark';
      menu.querySelector('[data-action="theme"]').textContent = curTheme === 'dark' ? '☀️ Light Mode' : '🌙 Dark Mode';
      menu.classList.toggle('hidden');
    });
    menu.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', async () => {
        menu.classList.add('hidden');
        const action = btn.getAttribute('data-action');
        const conv = getConversation(state.activeConvId);
        if (!conv) return;
        if (action === 'info') toggleInfoDrawer(true);
        else if (action === 'wallpaper') openWallpaperModal();
        else if (action === 'media-visibility') await toggleMediaVisibility(conv);
        else if (action === 'theme') utils.toggleTheme();
        else if (action === 'search') openInChatSearch();
        else if (action === 'select-delete') enterSelectMode();
        else if (action === 'clear-chat') openClearChatModal(conv);
        else if (action === 'pin') {
          await API.request(`/api/conversations/${conv.id}`, { method: 'PATCH', body: { pinned: !conv.isPinned } });
        } else if (action === 'mute') {
          await API.request(`/api/conversations/${conv.id}`, { method: 'PATCH', body: { muted: !conv.isMuted } });
          utils.showToast(conv.isMuted ? 'Notifications unmuted' : 'Notifications muted');
        } else if (action === 'block' && conv.otherUser) {
          if (conv.blockedByMe) await unblockTargetUser(conv.otherUser);
          else openBlockConfirmModal(conv.otherUser);
        } else if (action === 'report') {
          openReportModal(conv);
        } else if (action === 'leave') {
          await API.request(`/api/conversations/${conv.id}/members/${state.user.id}`, { method: 'DELETE' });
          utils.showToast('You left the group');
        }
      });
    });

    document.getElementById('unblock-banner-btn').addEventListener('click', async () => {
      const conv = getConversation(state.activeConvId);
      if (conv && conv.otherUser) await unblockTargetUser(conv.otherUser);
    });

    document.getElementById('chat-search-btn').addEventListener('click', () => openInChatSearch());
    document.getElementById('inchat-close-btn').addEventListener('click', () => closeInChatSearch());
    document.getElementById('inchat-search-input').addEventListener('input', (e) => runInChatSearch(e.target.value));
    document.getElementById('inchat-prev-btn').addEventListener('click', () => jumpSearchMatch(-1));
    document.getElementById('inchat-next-btn').addEventListener('click', () => jumpSearchMatch(1));

    const msgContainer = document.getElementById('messages-container');
    const scrollBtn = document.getElementById('scroll-bottom-btn');
    msgContainer.addEventListener('scroll', () => {
      const gap = msgContainer.scrollHeight - msgContainer.scrollTop - msgContainer.clientHeight;
      scrollBtn.classList.toggle('hidden', gap < 220);
    });
    scrollBtn.addEventListener('click', () => scrollToBottom(true));

    document.getElementById('reply-cancel-btn').addEventListener('click', () => clearReply());

    const msgInput = document.getElementById('message-input');
    const sendBtn = document.getElementById('send-btn');
    const micBtn = document.getElementById('mic-btn');
    const syncSendMic = () => {
      const hasText = msgInput.value.trim().length > 0;
      sendBtn.classList.toggle('hidden', !hasText);
      micBtn.classList.toggle('hidden', hasText);
      const prevH = msgInput.style.height;
      msgInput.style.height = '44px';
      const nextH = Math.max(44, Math.min(120, msgInput.scrollHeight)) + 'px';
      msgInput.style.height = nextH || prevH;
    };
    msgInput.addEventListener('input', () => { syncSendMic(); handleTypingInput(); });
    msgInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendTextMessage();
      }
    });
    sendBtn.addEventListener('click', () => sendTextMessage());

    const attachBtn = document.getElementById('attach-btn');
    const attachMenu = document.getElementById('attach-menu');
    attachBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      document.getElementById('emoji-picker').classList.add('hidden');
      attachMenu.classList.toggle('hidden');
    });
    document.getElementById('attach-media-btn').addEventListener('click', () => {
      attachMenu.classList.add('hidden');
      document.getElementById('media-file-input').click();
    });
    document.getElementById('attach-file-btn').addEventListener('click', () => {
      attachMenu.classList.add('hidden');
      document.getElementById('doc-file-input').click();
    });
    document.getElementById('media-file-input').addEventListener('change', (e) => {
      const file = e.target.files[0]; e.target.value = '';
      if (file) openAttachmentPreviewModal(file);
    });
    document.getElementById('doc-file-input').addEventListener('change', (e) => {
      const file = e.target.files[0]; e.target.value = '';
      if (file) openAttachmentPreviewModal(file);
    });

    document.getElementById('emoji-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      attachMenu.classList.add('hidden');
      document.getElementById('gif-picker').classList.add('hidden');
      document.getElementById('emoji-picker').classList.toggle('hidden');
    });

    document.getElementById('gif-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      attachMenu.classList.add('hidden');
      document.getElementById('emoji-picker').classList.add('hidden');
      document.getElementById('gif-picker').classList.toggle('hidden');
    });

    micBtn.addEventListener('click', () => startVoiceRecording());
    document.getElementById('rec-cancel-btn').addEventListener('click', () => stopVoiceRecording(true));
    document.getElementById('rec-send-btn').addEventListener('click', () => stopVoiceRecording(false));

    document.getElementById('modal-close-btn').addEventListener('click', closeModal);
    document.getElementById('modal-backdrop').addEventListener('click', (e) => {
      if (e.target.id === 'modal-backdrop') closeModal();
    });
    document.getElementById('lightbox-close').addEventListener('click', () => {
      document.getElementById('lightbox').classList.add('hidden');
    });
    document.getElementById('lightbox').addEventListener('click', (e) => {
      if (e.target.id === 'lightbox' || e.target.classList.contains('lightbox-body')) {
        document.getElementById('lightbox').classList.add('hidden');
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('#chat-dropdown-menu') && !e.target.closest('#chat-menu-btn')) menu.classList.add('hidden');
      if (!e.target.closest('#attach-menu') && !e.target.closest('#attach-btn')) attachMenu.classList.add('hidden');
      if (!e.target.closest('#emoji-picker') && !e.target.closest('#emoji-btn')) document.getElementById('emoji-picker').classList.add('hidden');
      if (!e.target.closest('#gif-picker') && !e.target.closest('#gif-btn')) document.getElementById('gif-picker').classList.add('hidden');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeModal();
        document.getElementById('lightbox').classList.add('hidden');
        StatusManager.closeViewer();
        document.getElementById('emoji-picker').classList.add('hidden');
        document.getElementById('gif-picker').classList.add('hidden');
      }
    });
  }

  function renderConversations() {
    const listEl = document.getElementById('conversation-list');
    if (!listEl) return;

    let totalUnread = 0;
    for (const c of state.conversations) totalUnread += c.unreadCount || 0;
    const railBadge = document.getElementById('rail-unread-badge');
    railBadge.textContent = totalUnread > 99 ? '99+' : String(totalUnread);
    railBadge.classList.toggle('hidden', totalUnread === 0);

    const filtered = state.conversations.filter((c) => {
      if (state.filter === 'ai') {
        const isAI = c.type === 'direct'
          ? Boolean(c.otherUser && c.otherUser.isBot)
          : (c.memberUsers || []).some((m) => m.isBot);
        if (!isAI) return false;
      }
      if (state.filter === 'unread' && !(c.unreadCount > 0)) return false;
      if (state.filter === 'groups' && c.type !== 'group') return false;
      if (state.filter === 'online') {
        const anyOnline = c.type === 'direct'
          ? Boolean(c.otherUser && c.otherUser.online && !c.blockedByMe && !c.blockedMe)
          : (c.memberUsers || []).some((m) => m.id !== state.user.id && m.online);
        if (!anyOnline) return false;
      }
      if (state.filter === 'pinned' && !c.isPinned) return false;
      if (state.filter === 'blocked' && !c.blockedByMe) return false;
      if (state.searchQuery) {
        const hay = `${c.name} ${c.lastMessage ? c.lastMessage.text : ''}`.toLowerCase();
        if (!hay.includes(state.searchQuery)) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      const emptyLabel = state.filter === 'blocked'
        ? 'No blocked contacts.'
        : state.filter === 'online'
          ? 'No contacts are online right now.'
          : state.filter === 'pinned'
            ? 'No pinned chats yet.<br/>Open any chat menu and click <b>Pin Chat</b>.'
            : 'No chats found.<br/>Click the pencil icon above to start a new chat or group!';
      listEl.innerHTML = `<div class="list-empty">${emptyLabel}</div>`;
      return;
    }

    listEl.innerHTML = filtered.map((c) => {
      const isOnline = c.type === 'direct' && c.otherUser && c.otherUser.online;
      const typingMap = state.typingByConv.get(c.id);
      const typingNames = typingMap ? Array.from(typingMap.values()) : [];
      let previewHtml = '';
      let previewClass = 'conv-preview';

      if (typingNames.length > 0) {
        previewClass += ' typing';
        previewHtml = c.type === 'group'
          ? utils.escapeHtml(typingNames.length > 1 ? `${typingNames.length} people typing...` : `${typingNames[0]} is typing...`)
          : 'typing...';
      } else if (c.lastMessage) {
        const m = c.lastMessage;
        const tick = (m.senderId === state.user.id && m.type !== 'system') ? renderTickForMessage(m, c) : '';
        let snippet = '';
        if (m.deletedForAll) snippet = '🚫 This message was deleted';
        else if (m.type === 'image') snippet = `📷 ${m.text || 'Photo'}`;
        else if (m.type === 'gif') snippet = `🎞️ GIF`;
        else if (m.type === 'video') snippet = `🎬 ${m.text || 'Video'}`;
        else if (m.type === 'audio') snippet = `🎤 Voice message (${utils.formatDuration(m.duration)})`;
        else if (m.type === 'file') snippet = `📎 ${m.fileName || 'Document'}`;
        else if (m.type === 'call') snippet = `📞 ${m.text}`;
        else snippet = m.text;
        previewHtml = `${tick}<span>${utils.escapeHtml(snippet)}</span>`;
      } else {
        previewHtml = `<span>${c.type === 'group' ? `${c.members.length} members` : 'Say hi!'}</span>`;
      }

      const timeStr = c.lastMessage ? utils.formatChatListTime(c.lastMessage.createdAt) : '';
      return `
        <div class="conv-item ${c.id === state.activeConvId ? 'active' : ''}" data-conv-id="${utils.escapeHtml(c.id)}">
          <div class="avatar-wrap">
            ${utils.avatarHtml(c)}
            ${isOnline ? '<span class="online-dot"></span>' : ''}
          </div>
          <div class="conv-meta">
            <div class="conv-top">
              <div class="conv-name">${utils.escapeHtml(c.name)}${c.type === 'direct' && c.otherUser && c.otherUser.isBot ? `<span class="ai-badge ${c.otherUser.aiPersona === 'girl' ? 'girl' : 'boy'}">${c.otherUser.aiPersona === 'girl' ? 'Girl AI' : 'Boy AI'}</span>` : ''}</div>
              <div class="conv-time ${c.unreadCount > 0 ? 'unread' : ''}">${utils.escapeHtml(timeStr)}</div>
            </div>
            <div class="conv-bottom">
              <div class="${previewClass}">${previewHtml}</div>
              <div class="conv-badges">
                ${c.blockedByMe ? '<span class="blocked-tag">Blocked</span>' : ''}
                ${c.isMuted ? '<span class="pin-icon" title="Muted">🔇</span>' : ''}
                ${c.isPinned ? '<span class="pin-icon" title="Pinned">📌</span>' : ''}
                ${c.unreadCount > 0 ? `<span class="unread-badge">${c.unreadCount}</span>` : ''}
              </div>
            </div>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.conv-item').forEach((el) => {
      el.addEventListener('click', () => openConversation(el.getAttribute('data-conv-id')));
    });
  }

  async function openConversation(convId) {
    state.activeConvId = convId;
    exitSelectMode();
    clearReply();
    closeInChatSearch();
    document.getElementById('empty-state').classList.add('hidden');
    document.getElementById('chat-view').classList.remove('hidden');
    document.body.classList.add('mobile-chat-open');
    document.body.classList.remove('split-show-list');

    renderConversations();
    renderChatHeader();
    syncAIToolbar(getConversation(convId));
    syncBlockedUI(getConversation(convId));
    await loadMessages(convId);

    if (state.socket) state.socket.emit('message:read', { conversationId: convId });
    const conv = getConversation(convId);
    if (conv) { conv.unreadCount = 0; renderConversations(); }
    if (!document.getElementById('info-drawer').classList.contains('hidden')) renderInfoDrawer();
    document.getElementById('message-input').focus();
  }

  function renderChatHeader() {
    const conv = getConversation(state.activeConvId);
    if (!conv) return;
    utils.renderAvatarInto(document.getElementById('chat-header-avatar'), conv);
    const headerNameEl = document.getElementById('chat-header-name');
    if (conv.type === 'direct' && conv.otherUser && conv.otherUser.isBot) {
      const p = conv.otherUser.aiPersona === 'girl' ? 'girl' : 'boy';
      headerNameEl.innerHTML = `${utils.escapeHtml(conv.name)} <span class="ai-badge ${p}">${p === 'girl' ? 'Girl AI' : 'Boy AI'}</span>`;
    } else {
      headerNameEl.textContent = conv.name;
    }
    const subEl = document.getElementById('chat-header-sub');
    const typingMap = state.typingByConv.get(conv.id);
    const typingNames = typingMap ? Array.from(typingMap.values()) : [];

    if (typingNames.length > 0) {
      subEl.textContent = conv.type === 'group'
        ? (typingNames.length > 1 ? `${typingNames.join(', ')} are typing...` : `${typingNames[0]} is typing...`)
        : 'typing...';
      subEl.className = 'chat-subtitle typing';
    } else if (conv.type === 'group') {
      subEl.textContent = (conv.memberUsers || []).map((m) => m.id === state.user.id ? 'You' : m.name.split(' ')[0]).join(', ');
      subEl.className = 'chat-subtitle';
    } else if (conv.otherUser && conv.otherUser.online && !conv.blockedByMe && !conv.blockedMe) {
      subEl.textContent = 'online';
      subEl.className = 'chat-subtitle online';
    } else if (conv.blockedByMe) {
      subEl.textContent = 'Blocked';
      subEl.className = 'chat-subtitle';
    } else if (conv.otherUser) {
      subEl.textContent = conv.blockedMe ? '' : utils.formatLastSeen(conv.otherUser.lastSeen);
      subEl.className = 'chat-subtitle';
    } else {
      subEl.textContent = '';
      subEl.className = 'chat-subtitle';
    }
  }

  function renderTickForMessage(msg, conv) {
    if (msg.senderId !== state.user.id || msg.type === 'system' || msg.deletedForAll) return '';
    const recipients = conv ? conv.members.filter((id) => id !== state.user.id) : [];
    const readBy = Array.isArray(msg.readBy) ? msg.readBy : [];
    const deliveredTo = Array.isArray(msg.deliveredTo) ? msg.deliveredTo : [];
    if (recipients.length === 0) return ICON_SINGLE_TICK;
    const readCount = recipients.filter((r) => readBy.includes(r)).length;
    const delivCount = recipients.filter((r) => deliveredTo.includes(r)).length;
    if (readCount >= recipients.length) return ICON_DOUBLE_TICK(true);
    if (delivCount >= recipients.length || delivCount > 0) return ICON_DOUBLE_TICK(false);
    return ICON_SINGLE_TICK;
  }

  function highlightQuery(text) {
    const safe = utils.escapeHtml(text);
    const q = state.inChatSearch.open ? state.inChatSearch.query.trim() : '';
    if (!q) return safe;
    const escapedQ = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return safe.replace(new RegExp(`(${escapedQ})`, 'gi'), '<mark>$1</mark>');
  }

  function renderMessages(shouldScroll = false) {
    const listEl = document.getElementById('messages-list');
    const msgContainer = document.getElementById('messages-container');
    const conv = getConversation(state.activeConvId);
    if (!listEl || !conv) return;
    const prevScrollTop = msgContainer ? msgContainer.scrollTop : 0;

    // Save active video playback state so videos NEVER reset to 0:00 on re-render!
    const videoStates = new Map();
    listEl.querySelectorAll('video[data-vid-id]').forEach((v) => {
      videoStates.set(v.getAttribute('data-vid-id'), { time: v.currentTime, paused: v.paused });
    });

    const messages = state.messagesByConv.get(conv.id) || [];

    const memberMap = new Map();
    for (const m of (conv.memberUsers || [])) memberMap.set(m.id, m);
    const msgMap = new Map();
    for (const m of messages) msgMap.set(m.id, m);

    let lastDateStr = '';
    let lastSenderId = null;
    const htmlParts = [];

    for (const msg of messages) {
      const dateStr = new Date(msg.createdAt).toDateString();
      if (dateStr !== lastDateStr) {
        htmlParts.push(`<div class="date-sep">${utils.escapeHtml(utils.formatDateLabel(msg.createdAt))}</div>`);
        lastDateStr = dateStr;
        lastSenderId = null;
      }
      if (msg.type === 'system') {
        htmlParts.push(`<div class="sys-msg">${utils.escapeHtml(msg.text)}</div>`);
        lastSenderId = null;
        continue;
      }

      const isOut = msg.senderId === state.user.id;
      const withGap = lastSenderId !== null && lastSenderId !== msg.senderId;
      lastSenderId = msg.senderId;
      const senderObj = memberMap.get(msg.senderId);
      const senderName = senderObj?.name || 'Unknown';

      let replyHtml = '';
      if (msg.replyToId && msgMap.has(msg.replyToId) && !msg.deletedForAll) {
        const quoted = msgMap.get(msg.replyToId);
        const qSender = quoted.senderId === state.user.id ? 'You' : (memberMap.get(quoted.senderId)?.name || 'User');
        const qText = quoted.deletedForAll ? 'Deleted message'
          : (quoted.text || (quoted.type === 'image' ? '📷 Photo' : quoted.type === 'audio' ? '🎤 Voice message' : quoted.fileName || 'Attachment'));
        replyHtml = `<div class="msg-reply-quote" data-jump-msg="${utils.escapeHtml(quoted.id)}"><div class="msg-reply-sender">${utils.escapeHtml(qSender)}</div><div class="msg-reply-text">${utils.escapeHtml(qText)}</div></div>`;
      }

      let contentHtml = '';
      if (msg.deletedForAll) {
        contentHtml = `<span class="msg-text">🚫 This message was deleted</span>`;
      } else if (msg.type === 'call') {
        const isMissed = msg.meta && (msg.meta.status === 'missed' || msg.meta.status === 'declined');
        const subText = isMissed ? (msg.meta.status === 'declined' ? 'Declined' : 'Missed')
          : (msg.duration ? utils.formatDuration(msg.duration) : 'Ended');
        contentHtml = `
          <div class="msg-call-card">
            <div class="call-card-icon ${isMissed ? 'missed' : ''}">${msg.meta && msg.meta.callType === 'video' ? '📹' : '📞'}</div>
            <div>
              <div class="call-card-title">${utils.escapeHtml(msg.text)}</div>
              <div class="call-card-sub">${utils.escapeHtml(subText)}${msg.meta && msg.meta.isGroup ? ` • ${msg.meta.participantCount || 1} joined` : ''}</div>
            </div>
          </div>`;
      } else {
        const isMediaHiddenForMsg = Boolean(
          conv.mediaHidden &&
          ['image', 'video', 'gif'].includes(msg.type) &&
          !state.revealedMediaIds.has(msg.id)
        );
        if (isMediaHiddenForMsg) {
          const icon = msg.type === 'video' ? '🎬' : (msg.type === 'gif' ? '🎞️' : '📷');
          const label = msg.type === 'video' ? 'Video hidden' : (msg.type === 'gif' ? 'GIF hidden' : 'Photo hidden');
          contentHtml += `
            <button type="button" class="media-hidden-card" data-reveal-msg="${utils.escapeHtml(msg.id)}">
              <span class="media-hidden-icon">${icon}</span>
              <span>
                <div class="media-hidden-title">${label}</div>
                <div class="media-hidden-sub">Media Visibility Off • Tap to view</div>
              </span>
            </button>`;
        } else if (msg.type === 'gif') {
          contentHtml += `<div class="msg-gif"><img src="${utils.escapeHtml(msg.mediaUrl)}" alt="GIF" loading="lazy" /><span class="gif-corner-badge">GIF</span></div>`;
        } else if (msg.type === 'image') {
          contentHtml += `<div class="msg-media"><img src="${utils.escapeHtml(msg.mediaUrl)}" alt="Photo" data-lightbox="${utils.escapeHtml(msg.mediaUrl)}" data-caption="${utils.escapeHtml(msg.text)}" loading="lazy" /></div>`;
        } else if (msg.type === 'video') {
          contentHtml += `<div class="msg-media"><video data-vid-id="${utils.escapeHtml(msg.id)}" src="${utils.escapeHtml(msg.mediaUrl)}" controls playsinline preload="metadata"></video></div>`;
        } else if (msg.type === 'audio') {
          contentHtml += `
            <div class="voice-player" data-audio-url="${utils.escapeHtml(msg.mediaUrl)}" data-duration="${msg.duration || 0}">
              <button type="button" class="vp-play-btn" aria-label="Play voice note">▶</button>
              <div class="vp-body">
                <input type="range" class="vp-slider" min="0" max="100" value="0" />
                <div class="vp-footer">
                  <span class="vp-time">${utils.formatDuration(msg.duration || 0)}</span>
                  <button type="button" class="vp-speed">1x</button>
                </div>
              </div>
            </div>`;
        } else if (msg.type === 'file') {
          const ext = (msg.fileName || 'FILE').split('.').pop().slice(0, 4).toUpperCase();
          contentHtml += `
            <a class="msg-file" href="${utils.escapeHtml(msg.mediaUrl)}" download="${utils.escapeHtml(msg.fileName || 'file')}" target="_blank" rel="noopener">
              <div class="msg-file-icon">${utils.escapeHtml(ext)}</div>
              <div class="msg-file-info">
                <div class="msg-file-name">${utils.escapeHtml(msg.fileName || 'Document')}</div>
                <div class="msg-file-size">${utils.formatBytes(msg.fileSize)} • Tap to download</div>
              </div>
            </a>`;
        }
        if (msg.text) contentHtml += `<span class="msg-text">${highlightQuery(msg.text)}</span>`;
        if (!isOut && senderObj && senderObj.isBot && msg.text) {
          const persona = senderObj.aiPersona === 'girl' ? 'girl' : 'boy';
          contentHtml += `<div><button type="button" class="ai-speak-btn" data-speak-msg="${utils.escapeHtml(msg.id)}" data-speak-persona="${persona}" title="Listen in ${persona === 'girl' ? 'female' : 'male'} voice">🔊 Listen</button></div>`;
        }
      }

      const reactionsObj = msg.reactions || {};
      const counts = new Map();
      for (const [uid, emoji] of Object.entries(reactionsObj)) {
        if (!counts.has(emoji)) counts.set(emoji, { count: 0, mine: false });
        const item = counts.get(emoji);
        item.count++;
        if (uid === state.user.id) item.mine = true;
      }
      const reactionsHtml = counts.size > 0
        ? `<div class="msg-reactions">${Array.from(counts.entries()).map(([emoji, info]) =>
            `<button type="button" class="reaction-pill ${info.mine ? 'mine' : ''}" data-react-msg="${utils.escapeHtml(msg.id)}" data-react-emoji="${utils.escapeHtml(emoji)}">${utils.escapeHtml(emoji)}${info.count > 1 ? ` <span>${info.count}</span>` : ''}</button>`
          ).join('')}</div>`
        : '';

      const hoverHtml = !msg.deletedForAll && msg.type !== 'call'
        ? `<div class="msg-hover-actions">
            ${window.CHATX_QUICK_REACTIONS.slice(0, 4).map((e) =>
              `<button type="button" class="hover-act-btn" data-react-msg="${utils.escapeHtml(msg.id)}" data-react-emoji="${utils.escapeHtml(e)}" title="React ${e}">${e}</button>`
            ).join('')}
            <button type="button" class="hover-act-btn" data-reply-msg="${utils.escapeHtml(msg.id)}" title="Reply">↩</button>
            ${msg.text ? `<button type="button" class="hover-act-btn" data-copy-msg="${utils.escapeHtml(msg.id)}" title="Copy">📋</button>` : ''}
            <button type="button" class="hover-act-btn" data-delete-msg="${utils.escapeHtml(msg.id)}" title="Delete">🗑</button>
          </div>`
        : '';

      const senderLabel = (!isOut && conv.type === 'group' && !msg.deletedForAll)
        ? `<div class="msg-sender" style="color:${utils.colorForUserId(msg.senderId)}">${utils.escapeHtml(senderName)}</div>`
        : '';

      const isSelected = state.selectMode && state.selectedMsgIds.has(msg.id);
      const selectCheckHtml = state.selectMode
        ? `<span class="msg-select-check" aria-hidden="true">${isSelected ? '✓' : ''}</span>`
        : '';

      const isNewAnim = state.lastNewMsgId && msg.id === state.lastNewMsgId;
      htmlParts.push(`
        <div class="msg-row ${isOut ? 'out' : 'in'} ${withGap ? 'with-gap' : ''} ${isNewAnim ? 'is-new' : ''} ${state.selectMode ? 'select-mode' : ''} ${isSelected ? 'selected' : ''}" id="msg-${utils.escapeHtml(msg.id)}" data-msg-id="${utils.escapeHtml(msg.id)}">
          ${selectCheckHtml}
          ${hoverHtml}
          <div class="msg-bubble ${msg.deletedForAll ? 'deleted' : ''}">
            ${senderLabel}
            ${replyHtml}
            ${contentHtml}
            <span class="msg-meta">
              <span>${utils.formatTime(msg.createdAt)}</span>
              ${renderTickForMessage(msg, conv)}
            </span>
          </div>
          ${reactionsHtml}
        </div>
      `);
    }

    listEl.innerHTML = htmlParts.join('');
    state.lastNewMsgId = null;
    // Restore video playback state so videos stay right where you left them!
    listEl.querySelectorAll('video[data-vid-id]').forEach((v) => {
      const saved = videoStates.get(v.getAttribute('data-vid-id'));
      if (saved && saved.time > 0) {
        const restore = () => {
          try { v.currentTime = saved.time; } catch {}
          if (!saved.paused) v.play().catch(() => {});
        };
        if (v.readyState >= 1) restore();
        else v.addEventListener('loadedmetadata', restore, { once: true });
      }
    });
    bindMessageEvents(listEl, msgMap);
    if (shouldScroll) {
      scrollToBottom(false);
    } else if (msgContainer) {
      msgContainer.scrollTop = prevScrollTop;
    }
  }

  function bindMessageEvents(container, msgMap) {
    if (state.selectMode) {
      container.querySelectorAll('.msg-row[data-msg-id]').forEach((row) => {
        row.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const id = row.getAttribute('data-msg-id');
          if (state.selectedMsgIds.has(id)) state.selectedMsgIds.delete(id);
          else state.selectedMsgIds.add(id);
          updateSelectBar();
          renderMessages(false);
        });
      });
      return;
    }

    container.querySelectorAll('[data-reveal-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.revealedMediaIds.add(btn.getAttribute('data-reveal-msg'));
        renderMessages(false);
      });
    });

    container.querySelectorAll('[data-lightbox]').forEach((img) => {
      img.addEventListener('click', () => {
        const url = img.getAttribute('data-lightbox');
        document.getElementById('lightbox-img').src = url;
        document.getElementById('lightbox-caption').textContent = img.getAttribute('data-caption') || '';
        document.getElementById('lightbox-download').href = url;
        document.getElementById('lightbox').classList.remove('hidden');
      });
    });
    container.querySelectorAll('[data-react-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.socket.emit('message:react', {
          messageId: btn.getAttribute('data-react-msg'),
          emoji: btn.getAttribute('data-react-emoji')
        });
      });
    });
    container.querySelectorAll('[data-reply-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = msgMap.get(btn.getAttribute('data-reply-msg'));
        if (m) setReply(m);
      });
    });
    container.querySelectorAll('[data-copy-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const m = msgMap.get(btn.getAttribute('data-copy-msg'));
        if (m && m.text) {
          await navigator.clipboard.writeText(m.text).catch(() => {});
          utils.showToast('Message copied');
        }
      });
    });
    container.querySelectorAll('[data-delete-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = msgMap.get(btn.getAttribute('data-delete-msg'));
        if (m) openDeleteMsgModal(m);
      });
    });
    container.querySelectorAll('[data-jump-msg]').forEach((el) => {
      el.addEventListener('click', () => jumpToMessage(el.getAttribute('data-jump-msg')));
    });

    container.querySelectorAll('[data-speak-msg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const m = msgMap.get(btn.getAttribute('data-speak-msg'));
        if (!m || !m.text) return;
        speakAIText(m.text, btn.getAttribute('data-speak-persona') || 'girl', btn);
      });
    });

    container.querySelectorAll('.voice-player').forEach((vp) => {
      const url = vp.getAttribute('data-audio-url');
      const playBtn = vp.querySelector('.vp-play-btn');
      const slider = vp.querySelector('.vp-slider');
      const timeEl = vp.querySelector('.vp-time');
      const speedBtn = vp.querySelector('.vp-speed');
      const fallbackDur = Number(vp.getAttribute('data-duration')) || 0;
      const audio = new Audio(url);
      const speeds = [1, 1.5, 2];
      let sIdx = 0;

      audio.addEventListener('loadedmetadata', () => {
        if (isFinite(audio.duration) && audio.duration > 0) timeEl.textContent = utils.formatDuration(audio.duration);
      });
      audio.addEventListener('timeupdate', () => {
        const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDur;
        if (dur > 0) slider.value = Math.min(100, (audio.currentTime / dur) * 100);
        timeEl.textContent = utils.formatDuration(audio.currentTime);
      });
      audio.addEventListener('ended', () => {
        playBtn.textContent = '▶';
        slider.value = 0;
        const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDur;
        timeEl.textContent = utils.formatDuration(dur);
      });
      playBtn.addEventListener('click', () => {
        if (audio.paused) {
          audio.play().catch(() => utils.showToast('Unable to play audio', 'error'));
          playBtn.textContent = '⏸';
        } else {
          audio.pause();
          playBtn.textContent = '▶';
        }
      });
      slider.addEventListener('input', () => {
        const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : fallbackDur;
        if (dur > 0) audio.currentTime = (slider.value / 100) * dur;
      });
      speedBtn.addEventListener('click', () => {
        sIdx = (sIdx + 1) % speeds.length;
        audio.playbackRate = speeds[sIdx];
        speedBtn.textContent = `${speeds[sIdx]}x`;
      });
    });
  }

  function scrollToBottom(smooth = true) {
    const el = document.getElementById('messages-container');
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  }

  function jumpToMessage(msgId) {
    const target = document.getElementById(`msg-${msgId}`);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.remove('flash');
    void target.offsetWidth;
    target.classList.add('flash');
  }

  function setReply(msg) {
    state.replyTo = msg;
    const conv = getConversation(state.activeConvId);
    const senderName = msg.senderId === state.user.id ? 'You' : (conv?.memberUsers?.find((m) => m.id === msg.senderId)?.name || 'User');
    document.getElementById('reply-bar-sender').textContent = senderName;
    document.getElementById('reply-bar-text').textContent = msg.text || (msg.type === 'image' ? '📷 Photo' : msg.type === 'audio' ? '🎤 Voice message' : msg.fileName || 'Attachment');
    document.getElementById('reply-bar').classList.remove('hidden');
    document.getElementById('message-input').focus();
  }

  function clearReply() {
    state.replyTo = null;
    document.getElementById('reply-bar').classList.add('hidden');
  }

  function sendTextMessage() {
    if (!state.activeConvId || !state.socket) return;
    const input = document.getElementById('message-input');
    const text = input.value.trim();
    if (!text) return;

    const replyToId = state.replyTo ? state.replyTo.id : null;
    input.value = '';
    input.style.height = '44px';
    document.getElementById('send-btn').classList.add('hidden');
    document.getElementById('mic-btn').classList.remove('hidden');
    clearReply();
    stopTypingEmit();

    state.socket.emit('message:send', {
      conversationId: state.activeConvId,
      type: 'text',
      text,
      replyToId
    }, (res) => {
      if (res && res.error) utils.showToast(res.error, 'error');
    });
  }

  function handleTypingInput() {
    if (!state.activeConvId || !state.socket) return;
    if (!state.isTypingSent) {
      state.isTypingSent = true;
      state.socket.emit('typing:start', { conversationId: state.activeConvId });
    }
    clearTimeout(state.typingTimeout);
    state.typingTimeout = setTimeout(() => stopTypingEmit(), 1600);
  }

  function stopTypingEmit() {
    clearTimeout(state.typingTimeout);
    if (state.isTypingSent && state.activeConvId && state.socket) {
      state.isTypingSent = false;
      state.socket.emit('typing:stop', { conversationId: state.activeConvId });
    }
  }

  function openDeleteMsgModal(msg) {
    const isMine = msg.senderId === state.user.id;
    openModal('Delete Message', `
      <p style="margin:0;color:var(--text-secondary);font-size:13.5px">Delete this message?</p>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${isMine ? `<button type="button" class="btn-danger" id="del-everyone-btn">Delete for Everyone</button>` : ''}
        <button type="button" class="btn-secondary" id="del-me-btn">Delete for Me</button>
      </div>
    `);
    document.getElementById('del-me-btn').addEventListener('click', () => {
      state.socket.emit('message:delete', { messageId: msg.id, scope: 'me' });
      closeModal();
    });
    const evBtn = document.getElementById('del-everyone-btn');
    if (evBtn) evBtn.addEventListener('click', () => {
      state.socket.emit('message:delete', { messageId: msg.id, scope: 'everyone' });
      closeModal();
    });
  }

  function openAttachmentPreviewModal(file) {
    if (!state.activeConvId) return;
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    const msgType = isImage ? 'image' : (isVideo ? 'video' : 'file');
    const url = URL.createObjectURL(file);

    const previewHtml = isImage
      ? `<div class="media-preview-box"><img src="${url}" alt="Preview"/></div>`
      : isVideo
        ? `<div class="media-preview-box"><video src="${url}" controls></video></div>`
        : `<div class="msg-file"><div class="msg-file-icon">FILE</div><div class="msg-file-info"><div class="msg-file-name">${utils.escapeHtml(file.name)}</div><div class="msg-file-size">${utils.formatBytes(file.size)}</div></div></div>`;

    openModal(`Send ${isImage ? 'Photo' : isVideo ? 'Video' : 'File'}`, `
      ${previewHtml}
      <label class="field">
        <span>Caption (optional)</span>
        <input type="text" id="attach-caption-input" placeholder="Add a caption..." maxlength="500" />
      </label>
      <button type="button" class="btn-primary btn-block" id="attach-send-confirm">Send</button>
    `);

    document.getElementById('attach-send-confirm').addEventListener('click', async () => {
      const btn = document.getElementById('attach-send-confirm');
      btn.disabled = true;
      btn.textContent = 'Uploading...';
      try {
        const uploaded = await API.uploadFile(file);
        const caption = document.getElementById('attach-caption-input').value.trim();
        state.socket.emit('message:send', {
          conversationId: state.activeConvId,
          type: msgType,
          text: caption,
          mediaUrl: uploaded.url,
          fileName: uploaded.fileName,
          fileSize: uploaded.fileSize,
          mimeType: uploaded.mimeType,
          replyToId: state.replyTo ? state.replyTo.id : null
        });
        clearReply();
        closeModal();
      } catch (err) {
        utils.showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Send';
      }
    });
  }

  async function startVoiceRecording() {
    if (!state.activeConvId) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
      utils.showToast('Voice recording is not supported in this browser', 'error');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.recStream = stream;
      state.recChunks = [];
      state.recCancelled = false;
      state.recSeconds = 0;

      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : '';
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      state.recorder = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) state.recChunks.push(e.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(state.recTimer);
        document.getElementById('composer-recording').classList.add('hidden');
        document.getElementById('composer-normal').classList.remove('hidden');

        if (state.recCancelled || state.recChunks.length === 0) return;
        const blob = new Blob(state.recChunks, { type: mimeType || 'audio/webm' });
        const ext = (mimeType || '').includes('ogg') ? 'ogg' : 'webm';
        try {
          utils.showToast('Sending voice note...');
          const uploaded = await API.uploadFile(blob, `voice-${Date.now()}.${ext}`);
          state.socket.emit('message:send', {
            conversationId: state.activeConvId,
            type: 'audio',
            mediaUrl: uploaded.url,
            fileName: uploaded.fileName,
            fileSize: uploaded.fileSize,
            mimeType: uploaded.mimeType,
            duration: Math.max(1, state.recSeconds),
            replyToId: state.replyTo ? state.replyTo.id : null
          });
          clearReply();
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      };

      recorder.start();
      document.getElementById('composer-normal').classList.add('hidden');
      document.getElementById('composer-recording').classList.remove('hidden');
      document.getElementById('rec-timer').textContent = '0:00';
      state.recTimer = setInterval(() => {
        state.recSeconds++;
        document.getElementById('rec-timer').textContent = utils.formatDuration(state.recSeconds);
      }, 1000);
    } catch {
      utils.showToast('Microphone permission denied', 'error');
    }
  }

  function stopVoiceRecording(cancel = false) {
    state.recCancelled = cancel;
    if (state.recorder && state.recorder.state !== 'inactive') {
      state.recorder.stop();
    } else {
      document.getElementById('composer-recording').classList.add('hidden');
      document.getElementById('composer-normal').classList.remove('hidden');
    }
  }

  function openInChatSearch() {
    state.inChatSearch.open = true;
    document.getElementById('inchat-search-bar').classList.remove('hidden');
    const inp = document.getElementById('inchat-search-input');
    inp.focus();
    runInChatSearch(inp.value);
  }

  function closeInChatSearch() {
    state.inChatSearch = { open: false, query: '', matches: [], index: -1 };
    document.getElementById('inchat-search-bar').classList.add('hidden');
    document.getElementById('inchat-search-input').value = '';
    document.getElementById('inchat-search-count').textContent = '';
    if (state.activeConvId) renderMessages(false);
  }

  function runInChatSearch(q) {
    state.inChatSearch.query = q;
    const lower = q.trim().toLowerCase();
    const list = state.messagesByConv.get(state.activeConvId) || [];
    state.inChatSearch.matches = lower
      ? list.filter((m) => !m.deletedForAll && (m.text || '').toLowerCase().includes(lower)).map((m) => m.id)
      : [];
    state.inChatSearch.index = state.inChatSearch.matches.length - 1;
    renderMessages(false);
    updateSearchCountAndJump();
  }

  function jumpSearchMatch(delta) {
    const len = state.inChatSearch.matches.length;
    if (len === 0) return;
    state.inChatSearch.index = (state.inChatSearch.index + delta + len) % len;
    updateSearchCountAndJump();
  }

  function updateSearchCountAndJump() {
    const countEl = document.getElementById('inchat-search-count');
    const len = state.inChatSearch.matches.length;
    if (!state.inChatSearch.query.trim()) { countEl.textContent = ''; return; }
    if (len === 0) { countEl.textContent = '0/0'; return; }
    countEl.textContent = `${state.inChatSearch.index + 1}/${len}`;
    jumpToMessage(state.inChatSearch.matches[state.inChatSearch.index]);
  }

  function initEmojiPicker() {
    const catsEl = document.getElementById('emoji-cats');
    const gridEl = document.getElementById('emoji-grid');
    const searchEl = document.getElementById('emoji-search-input');
    const cats = window.CHATX_EMOJI_CATEGORIES || [];

    const renderGrid = () => {
      const q = searchEl.value.trim().toLowerCase();
      let emojis = [];
      if (q) {
        const matched = cats.filter((c) => c.label.toLowerCase().includes(q));
        emojis = (matched.length ? matched : cats).flatMap((c) => c.emojis);
      } else {
        const cat = cats.find((c) => c.id === state.currentEmojiCat) || cats[0];
        emojis = cat ? cat.emojis : [];
      }
      gridEl.innerHTML = emojis.map((e) => `<button type="button" class="emoji-cell" data-emoji="${e}">${e}</button>`).join('');
      gridEl.querySelectorAll('.emoji-cell').forEach((btn) => {
        btn.addEventListener('click', () => {
          const inp = document.getElementById('message-input');
          inp.value += btn.getAttribute('data-emoji');
          inp.dispatchEvent(new Event('input'));
          inp.focus();
        });
      });
    };

    catsEl.innerHTML = cats.map((c) =>
      `<button type="button" class="emoji-cat-btn ${c.id === state.currentEmojiCat ? 'active' : ''}" data-cat="${c.id}" title="${c.label}">${c.icon}</button>`
    ).join('');
    catsEl.querySelectorAll('.emoji-cat-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentEmojiCat = btn.getAttribute('data-cat');
        catsEl.querySelectorAll('.emoji-cat-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        searchEl.value = '';
        renderGrid();
      });
    });

    searchEl.addEventListener('input', renderGrid);
    renderGrid();
  }

  // ---------- GIF PICKER & SENDING ----------
  function initGifPicker() {
    const catsEl = document.getElementById('gif-cats');
    const gridEl = document.getElementById('gif-grid');
    const searchEl = document.getElementById('gif-search-input');
    const sendUrlBtn = document.getElementById('gif-url-send-btn');
    const cats = window.CHATX_GIF_CATEGORIES || [];
    const gifs = window.CHATX_GIFS || [];

    const renderGifs = () => {
      const q = searchEl.value.trim().toLowerCase();
      const filtered = gifs.filter((g) => {
        if (state.currentGifCat !== 'all' && g.cat !== state.currentGifCat) return false;
        if (q && !q.startsWith('https://')) {
          return `${g.title} ${g.tags} ${g.cat}`.toLowerCase().includes(q);
        }
        return true;
      });
      if (filtered.length === 0) {
        gridEl.innerHTML = `<div class="list-empty" style="grid-column:1/-1;padding:22px 10px">No matching GIFs. Paste any <b>https://...gif</b> link above and tap Send!</div>`;
        return;
      }
      gridEl.innerHTML = filtered.map((g) =>
        `<button type="button" class="gif-card" data-gif-id="${utils.escapeHtml(g.id)}" title="${utils.escapeHtml(g.title)}"><img src="${utils.escapeHtml(g.url)}" alt="${utils.escapeHtml(g.title)}" /></button>`
      ).join('');
      gridEl.querySelectorAll('.gif-card').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = gifs.find((x) => x.id === btn.getAttribute('data-gif-id'));
          if (item) sendGifMessage(item.url, item.title);
        });
      });
    };

    catsEl.innerHTML = cats.map((c) =>
      `<button type="button" class="emoji-cat-btn ${c.id === state.currentGifCat ? 'active' : ''}" data-gcat="${c.id}" style="font-size:12px;font-weight:700;padding:5px 10px;white-space:nowrap">${c.label}</button>`
    ).join('');
    catsEl.querySelectorAll('[data-gcat]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.currentGifCat = btn.getAttribute('data-gcat');
        catsEl.querySelectorAll('[data-gcat]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        searchEl.value = '';
        renderGifs();
      });
    });

    const trySendCustomUrl = () => {
      const val = searchEl.value.trim();
      if (/^https:\/\/.+\.(gif|webp)(\?.*)?$/i.test(val)) {
        sendGifMessage(val, 'GIF');
        searchEl.value = '';
        renderGifs();
      } else {
        utils.showToast('Paste a direct https://...gif link or click a GIF below!');
      }
    };
    sendUrlBtn.addEventListener('click', trySendCustomUrl);
    searchEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && searchEl.value.trim().startsWith('https://')) {
        e.preventDefault();
        trySendCustomUrl();
      }
    });
    searchEl.addEventListener('input', renderGifs);
    renderGifs();
  }

  function sendGifMessage(mediaUrl, title) {
    if (!state.activeConvId || !state.socket) return;
    document.getElementById('gif-picker').classList.add('hidden');
    state.socket.emit('message:send', {
      conversationId: state.activeConvId,
      type: 'gif',
      text: '',
      mediaUrl,
      fileName: `${title || 'gif'}.svg`,
      replyToId: state.replyTo ? state.replyTo.id : null
    }, (res) => {
      if (res && res.error) utils.showToast(res.error, 'error');
    });
    clearReply();
  }

  function renderCallsList() {
    const container = document.getElementById('calls-list');
    if (!container) return;
    if (!state.calls || state.calls.length === 0) {
      container.innerHTML = `<div class="list-empty">No call history yet.<br/>Open any chat or group and tap the 📞 or 📹 icon to call!</div>`;
      return;
    }
    container.innerHTML = state.calls.map((c) => {
      const isMissed = c.status === 'missed' || c.status === 'declined';
      const arrow = c.direction === 'outgoing' ? '↗' : '↙';
      const arrowCls = isMissed ? 'missed' : (c.direction === 'outgoing' ? 'out' : 'in');
      const dur = c.duration ? ` • ${utils.formatDuration(c.duration)}` : (isMissed ? ` • ${c.status}` : '');
      return `
        <div class="call-log-item">
          ${utils.avatarHtml(c)}
          <div class="call-log-meta">
            <div class="call-log-name ${isMissed ? 'missed' : ''}">${utils.escapeHtml(c.conversationName)}${c.isGroup ? ' (Group)' : ''}</div>
            <div class="call-log-sub">
              <span class="call-arrow ${arrowCls}">${arrow}</span>
              <span>${utils.formatDateLabel(c.startedAt)}, ${utils.formatTime(c.startedAt)}${utils.escapeHtml(dur)}</span>
            </div>
          </div>
          <button class="icon-btn sm" data-redial-conv="${utils.escapeHtml(c.conversationId)}" data-redial-type="${utils.escapeHtml(c.callType)}" title="Call again">
            ${c.callType === 'video' ? '📹' : '📞'}
          </button>
        </div>
      `;
    }).join('');

    container.querySelectorAll('[data-redial-conv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const conv = getConversation(btn.getAttribute('data-redial-conv'));
        if (conv) CallManager.startCall(conv, btn.getAttribute('data-redial-type'));
      });
    });
  }

  function openModal(title, bodyHtml) {
    document.getElementById('modal-title').textContent = title;
    document.getElementById('modal-body').innerHTML = bodyHtml;
    document.getElementById('modal-backdrop').classList.remove('hidden');
  }

  function closeModal() {
    if (typeof stopQRScanner === 'function') stopQRScanner();
    document.getElementById('modal-dialog').classList.remove('wide');
    document.getElementById('modal-backdrop').classList.add('hidden');
  }

  async function openNewChatModal() {
    await loadUsers();
    const listHtml = state.users.length === 0
      ? `<div class="list-empty">No other users registered yet.<br/>Open an incognito/second tab to sign up another user!</div>`
      : state.users.map((u) => `
          <div class="pick-user-row" data-start-dm="${utils.escapeHtml(u.id)}" data-search-key="${utils.escapeHtml(`${u.name} ${u.chatxId || ''}`.toLowerCase())}">
            <div class="avatar-wrap">${utils.avatarHtml(u, 'avatar-sm')}${u.online ? '<span class="online-dot"></span>' : ''}</div>
            <div class="member-meta">
              <div class="member-name">${utils.escapeHtml(u.name)}</div>
              <div class="member-sub">${utils.escapeHtml(u.chatxId || 'CX-USER')}</div>
            </div>
          </div>
        `).join('');

    openModal('New Chat / Add by ID or QR', `
      <div class="id-connect-box">
        <input type="text" id="direct-chatx-id-input" placeholder="Enter ID (e.g. CX-7K4M9P)" maxlength="20" />
        <button type="button" class="btn-primary" style="padding:9px 14px;font-size:13px" id="direct-id-go-btn">Add</button>
        <button type="button" class="btn-secondary" style="padding:9px 12px;font-size:13px" id="open-qr-scan-btn" title="Scan QR Code">📷 QR</button>
      </div>
      <div class="search-box">
        <input type="text" id="new-chat-filter" placeholder="Search by name or ChatX ID..." />
      </div>
      <div class="pick-user-list" id="new-chat-users">${listHtml}</div>
      <button type="button" class="btn-secondary btn-block" id="modal-switch-group">Create a Group Instead</button>
    `);

    document.getElementById('modal-switch-group').addEventListener('click', () => openNewGroupModal());
    document.getElementById('open-qr-scan-btn').addEventListener('click', () => openQRScannerModal());
    const idInp = document.getElementById('direct-chatx-id-input');
    const triggerLookup = () => connectByChatXId(idInp.value);
    document.getElementById('direct-id-go-btn').addEventListener('click', triggerLookup);
    idInp.addEventListener('keydown', (e) => { if (e.key === 'Enter') triggerLookup(); });

    document.getElementById('new-chat-filter').addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      document.querySelectorAll('#new-chat-users .pick-user-row').forEach((row) => {
        const key = row.getAttribute('data-search-key') || row.textContent.toLowerCase();
        row.style.display = key.includes(q) ? 'flex' : 'none';
      });
    });

    document.querySelectorAll('[data-start-dm]').forEach((row) => {
      row.addEventListener('click', async () => {
        const uid = row.getAttribute('data-start-dm');
        const target = state.users.find((x) => x.id === uid);
        if (target) await initiateConnectWithUser(target);
      });
    });
  }

  async function openNewGroupModal() {
    await loadUsers();
    let chosenColor = AVATAR_SWATCHES[0];
    openModal('Create New Group', `
      <label class="field">
        <span>Group Name</span>
        <input type="text" id="group-name-input" placeholder="e.g. Friends Hangout" maxlength="60" />
      </label>
      <label class="field">
        <span>Description (optional)</span>
        <input type="text" id="group-desc-input" placeholder="What is this group about?" maxlength="200" />
      </label>
      <div class="field">
        <span>Group Color</span>
        <div class="color-swatches" id="group-swatches">
          ${AVATAR_SWATCHES.map((c, i) => `<button type="button" class="swatch ${i === 0 ? 'selected' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
        </div>
      </div>
      <div class="field">
        <span>Select Members</span>
        <div class="pick-user-list">
          ${state.users.map((u) => `
            <label class="pick-user-row">
              <input type="checkbox" value="${utils.escapeHtml(u.id)}" />
              ${utils.avatarHtml(u, 'avatar-sm')}
              <div class="member-meta">
                <div class="member-name">${utils.escapeHtml(u.name)}</div>
                <div class="member-sub">${utils.escapeHtml(u.chatxId || 'CX-USER')}</div>
              </div>
            </label>
          `).join('')}
        </div>
      </div>
      <button type="button" class="btn-primary btn-block" id="create-group-confirm">Create Group</button>
    `);

    document.querySelectorAll('#group-swatches .swatch').forEach((s) => {
      s.addEventListener('click', () => {
        document.querySelectorAll('#group-swatches .swatch').forEach((x) => x.classList.remove('selected'));
        s.classList.add('selected');
        chosenColor = s.getAttribute('data-color');
      });
    });

    document.getElementById('create-group-confirm').addEventListener('click', async () => {
      const name = document.getElementById('group-name-input').value.trim();
      const description = document.getElementById('group-desc-input').value.trim();
      const memberIds = Array.from(document.querySelectorAll('#modal-body input[type="checkbox"]:checked')).map((i) => i.value);
      if (name.length < 2) return utils.showToast('Enter a group name (min 2 chars)', 'error');
      if (memberIds.length === 0) return utils.showToast('Select at least 1 member', 'error');
      try {
        const { conversation } = await API.request('/api/conversations/group', {
          method: 'POST',
          body: { name, description, memberIds, avatarColor: chosenColor }
        });
        upsertConversation(conversation);
        closeModal();
        openConversation(conversation.id);
        utils.showToast(`Group "${name}" created!`, 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });
  }

  function openNewCallModal() {
    const items = state.conversations.map((c) => `
      <div class="pick-user-row">
        ${utils.avatarHtml(c, 'avatar-sm')}
        <div class="member-meta">
          <div class="member-name">${utils.escapeHtml(c.name)}</div>
          <div class="member-sub">${c.type === 'group' ? `Group • ${c.members.length} members` : 'Direct chat'}</div>
        </div>
        <button type="button" class="icon-btn sm" data-nc-conv="${utils.escapeHtml(c.id)}" data-nc-type="voice" title="Voice call">📞</button>
        <button type="button" class="icon-btn sm" data-nc-conv="${utils.escapeHtml(c.id)}" data-nc-type="video" title="Video call">📹</button>
      </div>
    `).join('');
    openModal('Start Voice or Video Call', `<div class="pick-user-list">${items || '<div class="list-empty">Start a chat or group first to make a call.</div>'}</div>`);
    document.querySelectorAll('[data-nc-conv]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const conv = getConversation(btn.getAttribute('data-nc-conv'));
        closeModal();
        if (conv) CallManager.startCall(conv, btn.getAttribute('data-nc-type'));
      });
    });
  }

  function openProfileModal() {
    const u = state.user;
    let chosenColor = u.avatarColor || AVATAR_SWATCHES[0];
    let chosenAvatarUrl = u.avatarUrl || '';
    openModal('Profile & Settings', `
      <div class="info-hero">
        <div id="prof-preview-avatar" class="avatar avatar-lg"></div>
        <label class="btn-secondary" style="font-size:12.5px;padding:6px 12px;cursor:pointer">
          Upload Photo
          <input type="file" id="prof-avatar-file" accept="image/*" class="hidden" />
        </label>
      </div>
      <div class="qr-card">
        <div class="qr-frame"><canvas id="my-qr-canvas"></canvas></div>
        <button type="button" class="chatx-id-pill" id="copy-my-id-btn" title="Copy your unique ChatX ID">
          <span>${utils.escapeHtml(u.chatxId || 'CX-USER')}</span>
          <span>📋</span>
        </button>
        <div class="qr-actions-row">
          <button type="button" class="btn-primary" id="download-my-qr-btn">⬇ Save QR</button>
          <button type="button" class="btn-secondary" id="share-my-qr-btn">🔗 Share Link</button>
          <button type="button" class="btn-secondary" id="prof-scan-qr-btn">📷 Scan QR</button>
        </div>
      </div>
      <label class="field">
        <span>Your Name</span>
        <input type="text" id="prof-name-input" value="${utils.escapeHtml(u.name)}" maxlength="60" />
      </label>
      <label class="field">
        <span>About / Bio</span>
        <input type="text" id="prof-about-input" value="${utils.escapeHtml(u.about || '')}" maxlength="160" />
      </label>
      <div class="field">
        <span>Avatar Color</span>
        <div class="color-swatches" id="prof-swatches">
          ${AVATAR_SWATCHES.map((c) => `<button type="button" class="swatch ${c === chosenColor ? 'selected' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
        </div>
      </div>
      <button type="button" class="btn-primary btn-block" id="prof-save-btn">Save Changes</button>
      <button type="button" class="btn-secondary btn-block" id="prof-theme-btn">${(document.documentElement.getAttribute('data-theme') || 'dark') === 'dark' ? '☀️ Switch to Light Mode' : '🌙 Switch to Dark Mode'}</button>
      <button type="button" class="btn-secondary btn-block" id="prof-wallpaper-btn">🖼️ Chat Wallpaper</button>
      <button type="button" class="btn-secondary btn-block" id="prof-blocked-btn">Blocked Contacts</button>
      <button type="button" class="btn-danger btn-block" id="prof-logout-btn">Log Out</button>
    `);

    const prevAv = document.getElementById('prof-preview-avatar');
    utils.renderAvatarInto(prevAv, { name: u.name, avatarColor: chosenColor, avatarUrl: chosenAvatarUrl });
    prevAv.classList.add('dp-clickable');
    prevAv.title = 'Click to view full DP';
    prevAv.addEventListener('click', () => {
      if (chosenAvatarUrl) openAvatarViewer({ name: u.name, avatarUrl: chosenAvatarUrl });
      else utils.showToast('Upload a photo first to view full DP.');
    });

    // Render unique scannable QR code for this user
    const qrCanvas = document.getElementById('my-qr-canvas');
    const qrPayload = buildUserQRPayload(u);
    if (window.ChatX.QR && qrCanvas) {
      try {
        window.ChatX.QR.renderToCanvas(qrCanvas, qrPayload, { size: 168, margin: 3 });
      } catch (err) {
        console.warn('QR render error:', err);
      }
    }
    document.getElementById('copy-my-id-btn').addEventListener('click', () => copyTextWithToast(u.chatxId || '', `Copied ID: ${u.chatxId}`));
    document.getElementById('download-my-qr-btn').addEventListener('click', () => downloadUserQR(qrCanvas, u));
    document.getElementById('share-my-qr-btn').addEventListener('click', () => shareUserLink(u));
    document.getElementById('prof-scan-qr-btn').addEventListener('click', () => openQRScannerModal());

    document.querySelectorAll('#prof-swatches .swatch').forEach((s) => {
      s.addEventListener('click', () => {
        document.querySelectorAll('#prof-swatches .swatch').forEach((x) => x.classList.remove('selected'));
        s.classList.add('selected');
        chosenColor = s.getAttribute('data-color');
        utils.renderAvatarInto(prevAv, { name: document.getElementById('prof-name-input').value, avatarColor: chosenColor, avatarUrl: chosenAvatarUrl });
      });
    });

    document.getElementById('prof-avatar-file').addEventListener('change', (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      openDPCropperModal(file, async (croppedBlob) => {
        try {
          utils.showToast('Uploading cropped DP...');
          const up = await API.uploadFile(croppedBlob, `dp-${Date.now()}.png`);
          chosenAvatarUrl = up.url;
          // Save immediately so DP updates across the whole app right away
          const { user } = await API.request('/api/users/me', {
            method: 'PATCH',
            body: { avatarUrl: chosenAvatarUrl }
          });
          state.user = user;
          utils.renderAvatarInto(document.getElementById('rail-my-avatar'), user);
          openProfileModal();
          utils.showToast('Profile DP cropped & updated! ✨', 'success');
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });
    });

    document.getElementById('prof-save-btn').addEventListener('click', async () => {
      try {
        const { user } = await API.request('/api/users/me', {
          method: 'PATCH',
          body: {
            name: document.getElementById('prof-name-input').value.trim(),
            about: document.getElementById('prof-about-input').value.trim(),
            avatarColor: chosenColor,
            avatarUrl: chosenAvatarUrl
          }
        });
        state.user = user;
        utils.renderAvatarInto(document.getElementById('rail-my-avatar'), user);
        closeModal();
        utils.showToast('Profile updated!', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });

    document.getElementById('prof-theme-btn').addEventListener('click', () => {
      utils.toggleTheme();
      const nextTheme = document.documentElement.getAttribute('data-theme') || 'dark';
      document.getElementById('prof-theme-btn').textContent = nextTheme === 'dark' ? '☀️ Switch to Light Mode' : '🌙 Switch to Dark Mode';
    });
    document.getElementById('prof-wallpaper-btn').addEventListener('click', () => openWallpaperModal());
    document.getElementById('prof-blocked-btn').addEventListener('click', () => openBlockedUsersModal());

    document.getElementById('prof-logout-btn').addEventListener('click', () => {
      API.setToken('');
      if (state.socket) state.socket.disconnect();
      closeModal();
      state.user = null;
      state.conversations = [];
      state.activeConvId = null;
      showAuthScreen();
    });
  }

  function toggleInfoDrawer(show) {
    const drawer = document.getElementById('info-drawer');
    if (show) {
      drawer.classList.remove('hidden');
      renderInfoDrawer();
    } else {
      drawer.classList.add('hidden');
    }
  }

  function renderInfoDrawer() {
    const conv = getConversation(state.activeConvId);
    if (!conv) return;
    document.getElementById('drawer-title').textContent = conv.type === 'group' ? 'Group Info' : 'Contact Info';
    const body = document.getElementById('drawer-body');
    const isAdmin = conv.type === 'group' && (conv.admins || []).includes(state.user.id);

    if (conv.type === 'direct') {
      const peer = conv.otherUser || {};
      body.innerHTML = `
        <div class="info-hero">
          <div id="drawer-dp-wrap" class="${peer.avatarUrl ? 'dp-clickable' : ''}" title="${peer.avatarUrl ? 'View full DP' : ''}">
            ${utils.avatarHtml(peer, 'avatar-lg')}
          </div>
          <h4>${utils.escapeHtml(peer.name || conv.name)}</h4>
          <p>${utils.escapeHtml(peer.chatxId || '')}</p>
        </div>
        <div class="info-card">
          <div class="info-card-label">Unique ChatX ID</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
            <button type="button" class="chatx-id-pill" id="drawer-copy-id-btn">${utils.escapeHtml(peer.chatxId || 'CX-USER')} 📋</button>
            <button type="button" class="btn-secondary" style="padding:5px 12px;font-size:12px" id="drawer-show-qr-btn">Show QR</button>
          </div>
        </div>
        <div class="info-card">
          <div class="info-card-label">About</div>
          <div class="info-card-val">${utils.escapeHtml(peer.about || 'Hey there! I am using ChatX.')}</div>
        </div>
        <div class="info-card">
          <div class="mv-toggle-row">
            <div>
              <div class="info-card-label" style="margin:0">Media Visibility</div>
              <div class="member-sub">${conv.mediaHidden ? 'Photos & videos hidden until tapped' : 'Show photos, videos & GIFs automatically'}</div>
            </div>
            <button type="button" class="mv-pill-btn ${conv.mediaHidden ? '' : 'on'}" id="drawer-mv-btn">${conv.mediaHidden ? 'OFF' : 'ON'}</button>
          </div>
        </div>
        <div style="display:flex;gap:8px">
          <button class="btn-primary" style="flex:1" id="drawer-voice-btn">📞 Voice Call</button>
          <button class="btn-secondary" style="flex:1" id="drawer-video-btn">📹 Video Call</button>
        </div>
        ${!peer.isBot ? `
          <div class="danger-actions-row">
            <button type="button" class="btn-danger" id="drawer-block-btn">${conv.blockedByMe ? `Unblock ${utils.escapeHtml(peer.name || 'Contact')}` : `🚫 Block ${utils.escapeHtml(peer.name || 'Contact')}`}</button>
            <button type="button" class="btn-danger" id="drawer-report-btn">🚩 Report ${utils.escapeHtml(peer.name || 'Contact')}</button>
          </div>
        ` : ''}
      `;
      document.getElementById('drawer-copy-id-btn').addEventListener('click', () => copyTextWithToast(peer.chatxId || '', `Copied ID: ${peer.chatxId}`));
      document.getElementById('drawer-show-qr-btn').addEventListener('click', () => openUserQRModal(peer));
      if (peer.avatarUrl) {
        document.getElementById('drawer-dp-wrap').addEventListener('click', () => openAvatarViewer(peer));
      }
      document.getElementById('drawer-voice-btn').addEventListener('click', () => CallManager.startCall(conv, 'voice'));
      document.getElementById('drawer-video-btn').addEventListener('click', () => CallManager.startCall(conv, 'video'));
      document.getElementById('drawer-mv-btn').addEventListener('click', () => toggleMediaVisibility(conv));
      const bBtn = document.getElementById('drawer-block-btn');
      if (bBtn) bBtn.addEventListener('click', () => {
        if (conv.blockedByMe) unblockTargetUser(peer);
        else openBlockConfirmModal(peer);
      });
      const rBtn = document.getElementById('drawer-report-btn');
      if (rBtn) rBtn.addEventListener('click', () => openReportModal(conv));
      return;
    }

    body.innerHTML = `
      <div class="info-hero">
        ${utils.avatarHtml(conv, 'avatar-lg')}
        <h4>${utils.escapeHtml(conv.name)}</h4>
        <p>Group • ${conv.members.length} member${conv.members.length > 1 ? 's' : ''}</p>
      </div>
      <div style="display:flex;gap:8px">
        <button class="btn-primary" style="flex:1" id="drawer-gvoice-btn">📞 Group Call</button>
        <button class="btn-secondary" style="flex:1" id="drawer-gvideo-btn">📹 Group Video</button>
      </div>
      <div class="info-card">
        <div class="info-card-label">Description</div>
        <div class="info-card-val">${utils.escapeHtml(conv.description || 'No description added.')}</div>
      </div>
      <div class="info-card">
        <div class="mv-toggle-row">
          <div>
            <div class="info-card-label" style="margin:0">Media Visibility</div>
            <div class="member-sub">${conv.mediaHidden ? 'Photos & videos hidden until tapped' : 'Show photos, videos & GIFs automatically'}</div>
          </div>
          <button type="button" class="mv-pill-btn ${conv.mediaHidden ? '' : 'on'}" id="drawer-gmv-btn">${conv.mediaHidden ? 'OFF' : 'ON'}</button>
        </div>
      </div>
      <div class="info-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
          <div class="info-card-label" style="margin:0">${conv.members.length} Participants</div>
          <button type="button" class="btn-secondary" style="padding:4px 10px;font-size:12px" id="drawer-add-member-btn">+ Add</button>
        </div>
        <div>
          ${(conv.memberUsers || []).map((m) => {
            const memberIsAdmin = (conv.admins || []).includes(m.id);
            const isMe = m.id === state.user.id;
            return `
              <div class="member-row">
                <div class="avatar-wrap">${utils.avatarHtml(m, 'avatar-sm')}${m.online ? '<span class="online-dot"></span>' : ''}</div>
                <div class="member-meta">
                  <div class="member-name">${utils.escapeHtml(isMe ? 'You' : m.name)}</div>
                  <div class="member-sub">${m.online ? 'online' : utils.escapeHtml(m.about || '')}</div>
                </div>
                ${memberIsAdmin ? '<span class="admin-tag">Admin</span>' : ''}
                ${isAdmin && !isMe ? `<button type="button" class="icon-btn sm" data-kick-member="${utils.escapeHtml(m.id)}" title="Remove member">&times;</button>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      </div>
      <div class="danger-actions-row">
        <button type="button" class="btn-danger btn-block" id="drawer-report-group-btn">🚩 Report Group</button>
        <button type="button" class="btn-danger btn-block" id="drawer-leave-group-btn">Leave Group</button>
      </div>
    `;

    document.getElementById('drawer-report-group-btn').addEventListener('click', () => openReportModal(conv));

    document.getElementById('drawer-gvoice-btn').addEventListener('click', () => CallManager.startCall(conv, 'voice'));
    document.getElementById('drawer-gvideo-btn').addEventListener('click', () => CallManager.startCall(conv, 'video'));
    document.getElementById('drawer-gmv-btn').addEventListener('click', () => toggleMediaVisibility(conv));
    document.getElementById('drawer-leave-group-btn').addEventListener('click', async () => {
      await API.request(`/api/conversations/${conv.id}/members/${state.user.id}`, { method: 'DELETE' });
      utils.showToast('You left the group');
    });
    document.getElementById('drawer-add-member-btn').addEventListener('click', async () => {
      await loadUsers();
      const nonMembers = state.users.filter((u) => !conv.members.includes(u.id));
      openModal('Add Members', nonMembers.length === 0
        ? '<div class="list-empty">All registered users are already in this group.</div>'
        : `<div class="pick-user-list">
            ${nonMembers.map((u) => `
              <label class="pick-user-row">
                <input type="checkbox" value="${utils.escapeHtml(u.id)}" />
                ${utils.avatarHtml(u, 'avatar-sm')}
                <div class="member-meta"><div class="member-name">${utils.escapeHtml(u.name)}</div></div>
              </label>
            `).join('')}
           </div>
           <button type="button" class="btn-primary btn-block" id="add-mem-confirm">Add Selected</button>`
      );
      const cBtn = document.getElementById('add-mem-confirm');
      if (cBtn) {
        cBtn.addEventListener('click', async () => {
          const ids = Array.from(document.querySelectorAll('#modal-body input[type="checkbox"]:checked')).map((i) => i.value);
          if (ids.length === 0) return;
          await API.request(`/api/conversations/${conv.id}/members`, { method: 'POST', body: { memberIds: ids } });
          closeModal();
          utils.showToast('Members added!', 'success');
        });
      }
    });
    body.querySelectorAll('[data-kick-member]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await API.request(`/api/conversations/${conv.id}/members/${btn.getAttribute('data-kick-member')}`, { method: 'DELETE' });
          utils.showToast('Member removed');
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });
    });
  }

  // ---------- AI SWITCH & FAST VOICE PLAYBACK (Web Speech API) ----------
  function preloadSpeechVoices() {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const load = () => { state.cachedVoices = synth.getVoices() || []; };
    load();
    if (typeof synth.onvoiceschanged !== 'undefined') {
      synth.onvoiceschanged = load;
    }
  }

  function findAIConversation(persona) {
    return state.conversations.find(
      (c) => c.type === 'direct' && c.otherUser && c.otherUser.isBot && c.otherUser.aiPersona === persona
    ) || null;
  }

  function openAIConversation(persona) {
    const conv = findAIConversation(persona);
    if (!conv) {
      utils.showToast('AI chat not ready yet — please refresh once.', 'error');
      return;
    }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    openConversation(conv.id);
    utils.showToast(persona === 'girl' ? 'Switched to Ananya (Girl AI) 💖' : 'Switched to Aarav (Boy AI) 😎');
  }

  function toggleSwitchAI() {
    const active = getConversation(state.activeConvId);
    const currentPersona = active && active.type === 'direct' && active.otherUser && active.otherUser.isBot
      ? active.otherUser.aiPersona
      : null;
    const nextPersona = currentPersona === 'girl' ? 'boy' : 'girl';
    openAIConversation(nextPersona);
  }

  function syncAIToolbar(conv) {
    const bar = document.getElementById('ai-toolbar');
    if (!bar) return;
    const isAIChat = Boolean(conv && conv.type === 'direct' && conv.otherUser && conv.otherUser.isBot);
    bar.classList.toggle('hidden', !isAIChat);
    if (!isAIChat) return;
    const persona = conv.otherUser.aiPersona === 'girl' ? 'girl' : 'boy';
    document.getElementById('ai-pick-girl').classList.toggle('active', persona === 'girl');
    document.getElementById('ai-pick-boy').classList.toggle('active', persona === 'boy');
    syncAIVoiceButtons();
  }

  function syncAIVoiceButtons() {
    const speedBtn = document.getElementById('ai-voice-speed-btn');
    const autoBtn = document.getElementById('ai-auto-voice-btn');
    if (speedBtn) speedBtn.textContent = `⚡ ${state.aiVoiceRate}x`;
    if (autoBtn) {
      autoBtn.textContent = state.aiAutoVoice ? '🔊 Auto On' : '🔇 Auto';
      autoBtn.classList.toggle('active', state.aiAutoVoice);
    }
  }

  function cycleAIVoiceSpeed() {
    let idx = AI_VOICE_SPEEDS.indexOf(state.aiVoiceRate);
    if (idx === -1) idx = 1;
    state.aiVoiceRate = AI_VOICE_SPEEDS[(idx + 1) % AI_VOICE_SPEEDS.length];
    localStorage.setItem(VOICE_RATE_KEY, String(state.aiVoiceRate));
    syncAIVoiceButtons();
    utils.showToast(`AI voice speed: ${state.aiVoiceRate}x`);
  }

  function toggleAIAutoVoice() {
    state.aiAutoVoice = !state.aiAutoVoice;
    localStorage.setItem(AUTO_VOICE_KEY, state.aiAutoVoice ? '1' : '0');
    syncAIVoiceButtons();
    utils.showToast(state.aiAutoVoice ? 'Auto Voice enabled — AI replies will speak automatically!' : 'Auto Voice turned off');
  }

  // ---------- MULTI-SELECT DELETE & CLEAR CHAT ----------
  function enterSelectMode() {
    if (!state.activeConvId) return;
    const msgs = (state.messagesByConv.get(state.activeConvId) || []).filter((m) => m.type !== 'system');
    if (msgs.length === 0) {
      utils.showToast('No messages to delete in this chat.');
      return;
    }
    state.selectMode = true;
    state.selectedMsgIds.clear();
    document.getElementById('select-bar').classList.remove('hidden');
    syncBlockedUI(getConversation(state.activeConvId));
    updateSelectBar();
    renderMessages(false);
  }

  function exitSelectMode() {
    state.selectMode = false;
    state.selectedMsgIds.clear();
    const bar = document.getElementById('select-bar');
    if (bar) bar.classList.add('hidden');
    if (state.activeConvId) {
      syncBlockedUI(getConversation(state.activeConvId));
      renderMessages(false);
    }
  }

  function toggleSelectAllMessages() {
    const msgs = (state.messagesByConv.get(state.activeConvId) || []).filter((m) => m.type !== 'system');
    if (state.selectedMsgIds.size >= msgs.length) {
      state.selectedMsgIds.clear();
    } else {
      msgs.forEach((m) => state.selectedMsgIds.add(m.id));
    }
    updateSelectBar();
    renderMessages(false);
  }

  function updateSelectBar() {
    const n = state.selectedMsgIds.size;
    const countEl = document.getElementById('select-count-text');
    const delBtn = document.getElementById('select-delete-btn');
    const allBtn = document.getElementById('select-all-btn');
    const total = (state.messagesByConv.get(state.activeConvId) || []).filter((m) => m.type !== 'system').length;
    if (countEl) countEl.textContent = `${n} selected`;
    if (delBtn) delBtn.disabled = n === 0;
    if (allBtn) allBtn.textContent = n >= total && total > 0 ? 'Unselect All' : 'Select All';
  }

  function openBulkDeleteModal() {
    const ids = Array.from(state.selectedMsgIds);
    if (ids.length === 0) return;
    const msgs = state.messagesByConv.get(state.activeConvId) || [];
    const allMine = ids.every((id) => {
      const m = msgs.find((x) => x.id === id);
      return m && m.senderId === state.user.id;
    });

    openModal(`Delete ${ids.length} message${ids.length > 1 ? 's' : ''}?`, `
      <p style="margin:0;color:var(--text-secondary);font-size:13.5px">Choose how you want to delete the selected message(s):</p>
      <div style="display:flex;flex-direction:column;gap:8px">
        ${allMine ? `<button type="button" class="btn-danger" id="bulk-del-everyone">Delete for Everyone</button>` : ''}
        <button type="button" class="btn-secondary" id="bulk-del-me">Delete for Me</button>
        <button type="button" class="btn-secondary" id="bulk-del-cancel" style="border-color:var(--border-strong);color:var(--text-secondary)">Cancel</button>
      </div>
    `);

    const runDelete = async (scope) => {
      try {
        await API.request(`/api/conversations/${state.activeConvId}/messages/bulk-delete`, {
          method: 'POST',
          body: { messageIds: ids, scope }
        });
        closeModal();
        exitSelectMode();
        utils.showToast(`Deleted ${ids.length} message${ids.length > 1 ? 's' : ''}`, 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    };

    document.getElementById('bulk-del-me').addEventListener('click', () => runDelete('me'));
    document.getElementById('bulk-del-cancel').addEventListener('click', closeModal);
    const evBtn = document.getElementById('bulk-del-everyone');
    if (evBtn) evBtn.addEventListener('click', () => runDelete('everyone'));
  }

  function openClearChatModal(conv) {
    if (!conv) return;
    openModal(`Clear chat with ${conv.name}?`, `
      <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">
        This will permanently clear <b>all messages</b> in this chat from your screen. The chat itself will remain in your chat list.
      </p>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px">
        <button type="button" class="btn-secondary" id="clear-chat-cancel">Cancel</button>
        <button type="button" class="btn-danger" id="clear-chat-confirm">Clear All Messages</button>
      </div>
    `);
    document.getElementById('clear-chat-cancel').addEventListener('click', closeModal);
    document.getElementById('clear-chat-confirm').addEventListener('click', async () => {
      try {
        await API.request(`/api/conversations/${conv.id}/clear`, { method: 'POST' });
        closeModal();
        utils.showToast('All messages cleared!', 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });
  }

  // ---------- AI SWITCH & NATURAL VOICE ENGINE ----------
  function scoreVoice(voice, persona) {
    const name = (voice.name || '').toLowerCase();
    const lang = (voice.lang || '').toLowerCase();
    let score = 0;

    // Strongly prefer natural / neural / online voices over robotic SAPI voices
    if (name.includes('natural')) score += 60;
    if (name.includes('online')) score += 35;
    if (name.includes('google')) score += 45;
    if (name.includes('neural')) score += 50;

    // Language affinity for Hinglish/Indian English
    if (lang === 'en-in') score += 35;
    else if (lang === 'hi-in') score += 32;
    else if (lang.startsWith('en-gb') || lang.startsWith('en-us')) score += 18;

    // Persona match
    const femaleHints = /female|swara|neerja|heera|kalpana|veena|aria|jenny|sonia|libby|samantha|zira|eva|natasha|aditi|raveena|priya|hindi/;
    const maleHints = /male|madhur|prabhat|hemant|ravi|rishi|guy|ryan|andrew|brian|christopher|david|mark|daniel|alex|george/;

    if (persona === 'girl') {
      if (femaleHints.test(name)) score += 30;
      if (maleHints.test(name) && !femaleHints.test(name)) score -= 40;
    } else {
      if (maleHints.test(name)) score += 30;
      if (femaleHints.test(name) && !maleHints.test(name)) score -= 40;
    }

    return score;
  }

  function getBestVoiceForPersona(persona) {
    const voices = state.cachedVoices.length ? state.cachedVoices : (window.speechSynthesis?.getVoices() || []);
    if (voices.length === 0) return null;
    const savedName = persona === 'girl' ? state.aiGirlVoiceName : state.aiBoyVoiceName;
    if (savedName) {
      const exact = voices.find((v) => v.name === savedName);
      if (exact) return exact;
    }
    const ranked = voices
      .slice()
      .sort((a, b) => scoreVoice(b, persona) - scoreVoice(a, persona));
    return ranked[0] || null;
  }

  function normalizeForSpeech(rawText) {
    let s = String(rawText || '')
      .replace(/\*\*/g, '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/[•|]/g, ', ');

    // Smooth common Hinglish chat abbreviations so voice sounds natural
    const replacements = [
      [/\bgm\b/gi, 'good morning'],
      [/\bgn\b/gi, 'good night'],
      [/\bhlo\b/gi, 'hello'],
      [/\bhyy+\b/gi, 'hey'],
      [/\bhii+\b/gi, 'hi'],
      [/\bthx\b|\btysm\b/gi, 'thank you'],
      [/\bpls\b/gi, 'please'],
      [/\bchatx\b/gi, 'Chat X'],
      [/\b1\.5x\b/gi, '1.5 times'],
      [/\b2x\b/gi, '2 times'],
      [/\b1\.3x\b/gi, '1.3 times'],
      [/\s*\n+\s*/g, '. '],
      [/\.{2,}/g, '. '],
      [/\s{2,}/g, ' ']
    ];
    for (const [re, rep] of replacements) s = s.replace(re, rep);
    return s.trim();
  }

  function splitIntoSpeechChunks(text) {
    const parts = text.match(/[^.!?]+[.!?]*/g) || [text];
    const chunks = [];
    let current = '';
    for (const p of parts) {
      const trimmed = p.trim();
      if (!trimmed) continue;
      if ((current + ' ' + trimmed).length > 140 && current) {
        chunks.push(current);
        current = trimmed;
      } else {
        current = current ? `${current} ${trimmed}` : trimmed;
      }
    }
    if (current) chunks.push(current);
    return chunks;
  }

  function openAIVoiceSettingsModal() {
    const voices = state.cachedVoices.length ? state.cachedVoices : (window.speechSynthesis?.getVoices() || []);
    const girlRanked = voices.slice().sort((a, b) => scoreVoice(b, 'girl') - scoreVoice(a, 'girl'));
    const boyRanked = voices.slice().sort((a, b) => scoreVoice(b, 'boy') - scoreVoice(a, 'boy'));
    const bestGirl = getBestVoiceForPersona('girl');
    const bestBoy = getBestVoiceForPersona('boy');

    const optHtml = (list, selectedName) => list.map((v) =>
      `<option value="${utils.escapeHtml(v.name)}" ${v.name === selectedName ? 'selected' : ''}>${utils.escapeHtml(v.name)} (${utils.escapeHtml(v.lang)})</option>`
    ).join('');

    openModal('AI Voice Settings', `
      <div class="voice-tip">
        💡 <b>Best Quality Tip:</b> Microsoft Edge mein <b>Microsoft Swara Online (Natural)</b> &amp; <b>Madhur Online (Natural)</b>, aur Chrome mein <b>Google हिन्दी</b> sabse natural insaan jaisi voice dete hain!
      </div>
      <label class="field">
        <span>Ananya (Girl AI) Voice</span>
        <div class="voice-row-actions">
          <select id="vs-girl-select" class="voice-select">${optHtml(girlRanked, bestGirl ? bestGirl.name : '')}</select>
          <button type="button" class="btn-secondary" style="padding:8px 12px;font-size:12.5px" id="vs-test-girl">▶ Test</button>
        </div>
      </label>
      <label class="field">
        <span>Aarav (Boy AI) Voice</span>
        <div class="voice-row-actions">
          <select id="vs-boy-select" class="voice-select">${optHtml(boyRanked, bestBoy ? bestBoy.name : '')}</select>
          <button type="button" class="btn-secondary" style="padding:8px 12px;font-size:12.5px" id="vs-test-boy">▶ Test</button>
        </div>
      </label>
      <label class="field">
        <span>Speaking Speed: <strong id="vs-rate-val">${state.aiVoiceRate}x</strong></span>
        <input type="range" id="vs-rate-slider" class="voice-range" min="0.8" max="1.8" step="0.05" value="${state.aiVoiceRate}" />
      </label>
      <label class="check-row">
        <input type="checkbox" id="vs-auto-check" ${state.aiAutoVoice ? 'checked' : ''} />
        <span>Auto-play AI voice whenever a reply arrives</span>
      </label>
      <button type="button" class="btn-primary btn-block" id="vs-save-btn">Save Voice Settings</button>
    `);

    const slider = document.getElementById('vs-rate-slider');
    slider.addEventListener('input', () => {
      document.getElementById('vs-rate-val').textContent = `${Number(slider.value).toFixed(2).replace(/\.00$/, '')}x`;
    });

    document.getElementById('vs-test-girl').addEventListener('click', () => {
      state.aiGirlVoiceName = document.getElementById('vs-girl-select').value;
      state.aiVoiceRate = Number(slider.value);
      speakAIText('Hey! Main Ananya hoon, aapki friendly AI dost. Ab meri voice kaisi lag rahi hai?', 'girl', null);
    });
    document.getElementById('vs-test-boy').addEventListener('click', () => {
      state.aiBoyVoiceName = document.getElementById('vs-boy-select').value;
      state.aiVoiceRate = Number(slider.value);
      speakAIText('Yo bro! Main Aarav hoon. Ab bol, voice ekdum clear aur natural lag rahi hai na?', 'boy', null);
    });
    document.getElementById('vs-save-btn').addEventListener('click', () => {
      state.aiGirlVoiceName = document.getElementById('vs-girl-select').value;
      state.aiBoyVoiceName = document.getElementById('vs-boy-select').value;
      state.aiVoiceRate = Number(slider.value) || 1.15;
      state.aiAutoVoice = document.getElementById('vs-auto-check').checked;
      localStorage.setItem(GIRL_VOICE_KEY, state.aiGirlVoiceName);
      localStorage.setItem(BOY_VOICE_KEY, state.aiBoyVoiceName);
      localStorage.setItem(VOICE_RATE_KEY, String(state.aiVoiceRate));
      localStorage.setItem(AUTO_VOICE_KEY, state.aiAutoVoice ? '1' : '0');
      syncAIVoiceButtons();
      closeModal();
      utils.showToast('AI Voice settings saved!', 'success');
    });
  }

  function speakAIText(rawText, persona, btnEl) {
    if (!('speechSynthesis' in window)) {
      utils.showToast('Voice playback is not supported in this browser.', 'error');
      return;
    }
    const synth = window.speechSynthesis;
    if (btnEl && btnEl.dataset.speaking === '1') {
      synth.cancel();
      btnEl.dataset.speaking = '0';
      btnEl.textContent = '🔊 Listen';
      return;
    }
    synth.cancel();
    document.querySelectorAll('.ai-speak-btn').forEach((b) => {
      b.dataset.speaking = '0';
      b.textContent = '🔊 Listen';
    });

    const clean = normalizeForSpeech(rawText);
    if (!clean) return;

    const chosenVoice = getBestVoiceForPersona(persona);
    const wantGirl = persona === 'girl';
    const isNatural = chosenVoice && /natural|online|google|neural/i.test(chosenVoice.name);
    const baseRate = Number(state.aiVoiceRate) || 1.15;
    const chunks = splitIntoSpeechChunks(clean);

    if (btnEl) {
      btnEl.dataset.speaking = '1';
      btnEl.textContent = '⏹ Stop';
    }

    let idx = 0;
    const speakNext = () => {
      if (idx >= chunks.length) {
        if (btnEl) { btnEl.dataset.speaking = '0'; btnEl.textContent = '🔊 Listen'; }
        return;
      }
      const utter = new SpeechSynthesisUtterance(chunks[idx++]);
      if (chosenVoice) {
        utter.voice = chosenVoice;
        utter.lang = chosenVoice.lang;
      } else {
        utter.lang = 'en-IN';
      }
      utter.rate = Math.min(2.0, Math.max(0.75, baseRate));
      // Keep pitch subtle so natural voices never sound distorted or robotic
      utter.pitch = isNatural ? (wantGirl ? 1.04 : 0.96) : (wantGirl ? 1.10 : 0.92);
      utter.onend = speakNext;
      utter.onerror = () => {
        if (btnEl) { btnEl.dataset.speaking = '0'; btnEl.textContent = '🔊 Listen'; }
      };
      synth.speak(utter);
    };

    synth.resume();
    speakNext();
  }

  // ---------- PWA DOWNLOAD / INSTALL APP ----------
  const INSTALL_FLAG_KEY = 'chatx_app_installed';

  function isAppInstalled() {
    if (localStorage.getItem(INSTALL_FLAG_KEY) === '1') return true;
    if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    if (window.navigator.standalone === true) return true;
    return false;
  }

  function syncInstallButton() {
    const btn = document.getElementById('install-app-btn');
    if (!btn) return;
    btn.classList.toggle('hidden', isAppInstalled());
  }

  function markAppInstalled() {
    localStorage.setItem(INSTALL_FLAG_KEY, '1');
    state.deferredInstallPrompt = null;
    syncInstallButton();
  }

  function registerPWA() {
    syncInstallButton();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      syncInstallButton();
    });
    window.addEventListener('appinstalled', () => {
      markAppInstalled();
      utils.showToast('ChatX App installed successfully! 🎉', 'success');
    });
  }

  async function handleInstallApp() {
    if (isAppInstalled()) {
      syncInstallButton();
      utils.showToast('ChatX App is already installed! ✅', 'success');
      return;
    }
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      const { outcome } = await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      if (outcome === 'accepted') {
        markAppInstalled();
        utils.showToast('Installing ChatX App...', 'success');
      }
      return;
    }
    openModal('Download / Install ChatX App', `
      <div style="text-align:center;display:flex;flex-direction:column;align-items:center;gap:12px">
        <img src="logos/logo-combo-e-text.svg" alt="ChatX" width="84" height="84" style="border-radius:20px" />
        <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">
          Install <b>ChatX</b> as a fast standalone app on your phone or PC:
        </p>
      </div>
      <div class="info-card">
        <div class="info-card-label">Windows / Mac (Chrome or Edge)</div>
        <div class="info-card-val">Address bar ke right side mein <b>Install ChatX</b> icon par click karo (ya Menu ⋮ → <b>Install ChatX</b>).</div>
      </div>
      <div class="info-card">
        <div class="info-card-label">Android (Chrome)</div>
        <div class="info-card-val">Top-right <b>⋮ Menu</b> → <b>Add to Home screen / Install app</b> dabao!</div>
      </div>
      <div class="info-card">
        <div class="info-card-label">iPhone / iPad (Safari)</div>
        <div class="info-card-val">Neeche <b>Share (□↑)</b> icon → <b>Add to Home Screen</b> choose karo!</div>
      </div>
      <button type="button" class="btn-primary btn-block" id="mark-installed-btn">✓ I've Downloaded / Installed It</button>
    `);
    document.getElementById('mark-installed-btn').addEventListener('click', () => {
      markAppInstalled();
      closeModal();
      utils.showToast('Done! Download button hidden now.', 'success');
    });
  }

  // ---------- FULLSCREEN DP VIEWER ----------
  function openAvatarViewer(userOrConv) {
    if (!userOrConv || !userOrConv.avatarUrl) return;
    document.getElementById('lightbox-img').src = userOrConv.avatarUrl;
    document.getElementById('lightbox-caption').textContent = `${userOrConv.name || 'Profile'} — DP`;
    document.getElementById('lightbox-download').href = userOrConv.avatarUrl;
    document.getElementById('lightbox').classList.remove('hidden');
  }

  // ---------- INTERACTIVE DP CROPPER (Drag + Zoom + Rotate) ----------
  function openDPCropperModal(file, onCropped) {
    const imgUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let scale = 1;
      let offsetX = 0;
      let offsetY = 0;
      let rotation = 0; // degrees (0, 90, 180, 270)
      let dragging = false;
      let lastX = 0;
      let lastY = 0;

      const STAGE = 280;
      const MASK_INSET = 14;
      const CROP_SIZE = STAGE - MASK_INSET * 2; // 252px circular area

      openModal('Crop Profile Photo (DP)', `
        <div class="crop-wrap">
          <div class="crop-stage" id="crop-stage">
            <canvas id="crop-canvas" width="${STAGE}" height="${STAGE}"></canvas>
            <div class="crop-circle-mask"></div>
          </div>
          <div class="crop-hint">Drag photo to adjust • Use slider or scroll to zoom</div>
          <div class="crop-controls">
            <label class="field">
              <span>Zoom: <strong id="crop-zoom-val">1.0x</strong></span>
              <input type="range" id="crop-zoom-slider" class="voice-range" min="1" max="3" step="0.02" value="1" />
            </label>
            <div class="crop-btn-row">
              <button type="button" class="btn-secondary" style="padding:7px 14px;font-size:12.5px" id="crop-rotate-btn">↻ Rotate 90°</button>
              <button type="button" class="btn-secondary" style="padding:7px 14px;font-size:12.5px" id="crop-reset-btn">Reset</button>
            </div>
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
              <button type="button" class="btn-secondary" id="crop-cancel-btn">Cancel</button>
              <button type="button" class="btn-primary" id="crop-apply-btn">✓ Crop &amp; Use Photo</button>
            </div>
          </div>
        </div>
      `);

      const canvas = document.getElementById('crop-canvas');
      const stage = document.getElementById('crop-stage');
      const ctx = canvas.getContext('2d');
      const zoomSlider = document.getElementById('crop-zoom-slider');

      const getBaseScale = () => {
        const swapped = rotation % 180 !== 0;
        const w = swapped ? img.height : img.width;
        const h = swapped ? img.width : img.height;
        return Math.max(CROP_SIZE / w, CROP_SIZE / h);
      };

      const draw = () => {
        ctx.fillStyle = '#070612';
        ctx.fillRect(0, 0, STAGE, STAGE);
        const effScale = getBaseScale() * scale;
        ctx.save();
        ctx.translate(STAGE / 2 + offsetX, STAGE / 2 + offsetY);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.drawImage(img, (-img.width * effScale) / 2, (-img.height * effScale) / 2, img.width * effScale, img.height * effScale);
        ctx.restore();
      };

      draw();

      stage.addEventListener('pointerdown', (e) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        stage.setPointerCapture(e.pointerId);
      });
      stage.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        offsetX += e.clientX - lastX;
        offsetY += e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        draw();
      });
      const endDrag = () => { dragging = false; };
      stage.addEventListener('pointerup', endDrag);
      stage.addEventListener('pointercancel', endDrag);

      stage.addEventListener('wheel', (e) => {
        e.preventDefault();
        scale = Math.max(1, Math.min(3, scale - e.deltaY * 0.002));
        zoomSlider.value = scale.toFixed(2);
        document.getElementById('crop-zoom-val').textContent = `${scale.toFixed(1)}x`;
        draw();
      }, { passive: false });

      zoomSlider.addEventListener('input', () => {
        scale = Number(zoomSlider.value) || 1;
        document.getElementById('crop-zoom-val').textContent = `${scale.toFixed(1)}x`;
        draw();
      });

      document.getElementById('crop-rotate-btn').addEventListener('click', () => {
        rotation = (rotation + 90) % 360;
        offsetX = 0;
        offsetY = 0;
        draw();
      });

      document.getElementById('crop-reset-btn').addEventListener('click', () => {
        scale = 1; offsetX = 0; offsetY = 0; rotation = 0;
        zoomSlider.value = '1';
        document.getElementById('crop-zoom-val').textContent = '1.0x';
        draw();
      });

      document.getElementById('crop-cancel-btn').addEventListener('click', () => {
        URL.revokeObjectURL(imgUrl);
        openProfileModal();
      });

      document.getElementById('crop-apply-btn').addEventListener('click', () => {
        // Export crisp 512x512 PNG from exact circular crop area
        const OUT = 512;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = OUT;
        outCanvas.height = OUT;
        const octx = outCanvas.getContext('2d');
        const ratio = OUT / CROP_SIZE;
        const effScale = getBaseScale() * scale * ratio;

        octx.fillStyle = '#070612';
        octx.fillRect(0, 0, OUT, OUT);
        octx.save();
        octx.translate(OUT / 2 + offsetX * ratio, OUT / 2 + offsetY * ratio);
        octx.rotate((rotation * Math.PI) / 180);
        octx.drawImage(img, (-img.width * effScale) / 2, (-img.height * effScale) / 2, img.width * effScale, img.height * effScale);
        octx.restore();

        outCanvas.toBlob((blob) => {
          URL.revokeObjectURL(imgUrl);
          if (blob && typeof onCropped === 'function') onCropped(blob);
        }, 'image/png', 0.94);
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(imgUrl);
      utils.showToast('Could not read that image file.', 'error');
    };
    img.src = imgUrl;
  }

  // ---------- MEDIA VISIBILITY TOGGLE ----------
  async function toggleMediaVisibility(conv) {
    if (!conv) return;
    const nextHidden = !conv.mediaHidden;
    try {
      const res = await API.request(`/api/conversations/${conv.id}`, {
        method: 'PATCH',
        body: { mediaHidden: nextHidden }
      });
      if (res.conversation) {
        upsertConversation(res.conversation);
      }
      if (!nextHidden) {
        state.revealedMediaIds.clear();
      }
      if (state.activeConvId === conv.id) renderMessages(false);
      if (!document.getElementById('info-drawer').classList.contains('hidden')) renderInfoDrawer();
      utils.showToast(nextHidden ? 'Media Visibility turned OFF — media hidden until tapped.' : 'Media Visibility turned ON — all media visible!', 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  // ---------- UNIQUE ID, QR CODE & SCANNER ----------
  let activeScanStream = null;
  let scanLoopTimer = null;

  function stopQRScanner() {
    clearInterval(scanLoopTimer);
    scanLoopTimer = null;
    if (activeScanStream) {
      activeScanStream.getTracks().forEach((t) => t.stop());
      activeScanStream = null;
    }
  }

  function buildUserQRPayload(u) {
    const id = String((u && u.chatxId) || '').toUpperCase();
    const url = `${window.location.origin}/?connect=${encodeURIComponent(id)}`;
    // Keep within QR v4 Byte-mode capacity (78 bytes)
    return url.length <= 74 ? url : `CHATX:${id}`;
  }

  function extractChatXId(raw) {
    const text = String(raw || '').trim();
    if (!text) return '';
    try {
      const parsed = new URL(text);
      const param = parsed.searchParams.get('connect');
      if (param) return param.trim().toUpperCase();
    } catch {}
    const m = text.toUpperCase().match(/CX-[A-Z0-9]{4,10}/);
    if (m) return m[0];
    return text.toUpperCase().replace(/^CHATX[:/]+/i, '');
  }

  async function copyTextWithToast(text, label) {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      utils.showToast(label || 'Copied!', 'success');
    } catch {
      utils.showToast(`ID: ${text}`);
    }
  }

  function downloadUserQR(canvas, u) {
    if (!canvas) return;
    const out = document.createElement('canvas');
    out.width = canvas.width + 48;
    out.height = canvas.height + 96;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 24, 24);
    ctx.fillStyle = '#0b141a';
    ctx.font = '700 18px Inter, Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(u.name || 'ChatX User', out.width / 2, canvas.height + 54);
    ctx.fillStyle = '#008069';
    ctx.font = '700 15px monospace';
    ctx.fillText(u.chatxId || '', out.width / 2, canvas.height + 78);

    const a = document.createElement('a');
    a.href = out.toDataURL('image/png');
    a.download = `${(u.chatxId || 'chatx-qr').toLowerCase()}.png`;
    a.click();
    utils.showToast('QR code saved as PNG!', 'success');
  }

  async function shareUserLink(u) {
    const link = `${window.location.origin}/?connect=${encodeURIComponent(u.chatxId || '')}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: `Connect with ${u.name} on ChatX`, text: `My ChatX ID: ${u.chatxId}`, url: link });
        return;
      } catch {}
    }
    copyTextWithToast(link, 'Invite link copied!');
  }

  function openUserQRModal(u) {
    if (!u) return;
    openModal(`${u.name}'s QR Code`, `
      <div class="qr-card">
        <div class="qr-frame"><canvas id="peer-qr-canvas"></canvas></div>
        <button type="button" class="chatx-id-pill" id="peer-copy-id-btn">${utils.escapeHtml(u.chatxId || '')} 📋</button>
        <div class="qr-actions-row">
          <button type="button" class="btn-primary" id="peer-save-qr-btn">⬇ Save QR</button>
          <button type="button" class="btn-secondary" id="peer-share-qr-btn">🔗 Share Link</button>
        </div>
      </div>
    `);
    const canvas = document.getElementById('peer-qr-canvas');
    if (window.ChatX.QR && canvas) {
      try { window.ChatX.QR.renderToCanvas(canvas, buildUserQRPayload(u), { size: 200, margin: 3 }); } catch {}
    }
    document.getElementById('peer-copy-id-btn').addEventListener('click', () => copyTextWithToast(u.chatxId || '', `Copied ID: ${u.chatxId}`));
    document.getElementById('peer-save-qr-btn').addEventListener('click', () => downloadUserQR(canvas, u));
    document.getElementById('peer-share-qr-btn').addEventListener('click', () => shareUserLink(u));
  }

  async function connectByChatXId(rawInput) {
    const id = extractChatXId(rawInput);
    if (!id) {
      utils.showToast('Please enter a valid ChatX ID (e.g. CX-7K4M9P)', 'error');
      return;
    }
    try {
      const { user } = await API.request(`/api/users/lookup/${encodeURIComponent(id)}`);
      stopQRScanner();
      await initiateConnectWithUser(user);
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  async function initiateConnectWithUser(targetUser) {
    if (!targetUser) return;
    // Check if already connected locally
    const existingConv = state.conversations.find(
      (c) => c.type === 'direct' && c.otherUser && c.otherUser.id === targetUser.id
    );
    if (existingConv || targetUser.isBot) {
      if (existingConv) {
        closeModal();
        openConversation(existingConv.id);
        return;
      }
      try {
        const { conversation } = await API.request('/api/conversations/direct', {
          method: 'POST',
          body: { userId: targetUser.id }
        });
        upsertConversation(conversation);
        closeModal();
        openConversation(conversation.id);
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
      return;
    }

    // Check existing pending requests
    const outPending = (state.requests.outgoing || []).find((r) => r.toUserId === targetUser.id);
    if (outPending) {
      utils.showToast(`Request already sent to ${targetUser.name}. Waiting for approval.`);
      return;
    }
    const inPending = (state.requests.incoming || []).find((r) => r.fromUserId === targetUser.id);
    if (inPending) {
      closeModal();
      openModal(`Accept request from ${targetUser.name}?`, `
        <p style="margin:0;color:var(--text-secondary);font-size:13.5px">${utils.escapeHtml(targetUser.name)} has already sent you a chat request!</p>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:8px">
          <button type="button" class="btn-danger" id="quick-req-decline">Decline</button>
          <button type="button" class="btn-primary" id="quick-req-accept">Accept &amp; Chat</button>
        </div>
      `);
      document.getElementById('quick-req-decline').addEventListener('click', () => respondRequest(inPending.id, false));
      document.getElementById('quick-req-accept').addEventListener('click', () => respondRequest(inPending.id, true));
      return;
    }

    // Open send chat request confirmation modal with optional note
    openModal(`Send Chat Request to ${targetUser.name}`, `
      <div class="info-hero" style="padding-bottom:8px;border:none">
        ${utils.avatarHtml(targetUser, 'avatar-md')}
        <h4 style="margin:2px 0 0">${utils.escapeHtml(targetUser.name)}</h4>
        <p>${utils.escapeHtml(targetUser.chatxId || '')}</p>
      </div>
      <p style="margin:0;color:var(--text-secondary);font-size:13px;text-align:center;line-height:1.5">
        Before connecting, a request will be sent. You can chat only after <b>${utils.escapeHtml(targetUser.name)}</b> accepts it.
      </p>
      <label class="field">
        <span>Intro Message (optional)</span>
        <input type="text" id="send-req-note" placeholder="Hi! Let's connect on ChatX 😊" maxlength="160" />
      </label>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
        <button type="button" class="btn-secondary" id="send-req-cancel">Cancel</button>
        <button type="button" class="btn-primary" id="send-req-confirm">Send Request</button>
      </div>
    `);
    document.getElementById('send-req-cancel').addEventListener('click', closeModal);
    document.getElementById('send-req-confirm').addEventListener('click', async () => {
      const note = document.getElementById('send-req-note').value.trim();
      const btn = document.getElementById('send-req-confirm');
      btn.disabled = true;
      btn.textContent = 'Sending...';
      try {
        const res = await API.request('/api/requests', {
          method: 'POST',
          body: { targetUserId: targetUser.id, message: note }
        });
        closeModal();
        if (res.connected && res.conversation) {
          upsertConversation(res.conversation);
          openConversation(res.conversation.id);
        } else if (res.status === 'already_sent') {
          utils.showToast(`Request already sent to ${targetUser.name}.`);
        } else if (res.status === 'incoming_pending') {
          utils.showToast(`${targetUser.name} already sent you a request — open Requests tab!`);
        } else {
          utils.showToast(`Chat request sent to ${targetUser.name}!`, 'success');
        }
        loadRequests();
      } catch (err) {
        utils.showToast(err.message, 'error');
        btn.disabled = false;
        btn.textContent = 'Send Request';
      }
    });
  }

  async function respondRequest(requestId, accept) {
    try {
      if (accept) {
        const res = await API.request(`/api/requests/${requestId}/accept`, { method: 'POST' });
        closeModal();
        await loadRequests();
        if (res.conversation) {
          upsertConversation(res.conversation);
          openConversation(res.conversation.id);
        }
        utils.showToast('Request accepted! You are now connected 🎉', 'success');
      } else {
        await API.request(`/api/requests/${requestId}/decline`, { method: 'POST' });
        closeModal();
        await loadRequests();
        utils.showToast('Request declined.');
      }
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  async function cancelOutgoingRequest(requestId) {
    try {
      await API.request(`/api/requests/${requestId}`, { method: 'DELETE' });
      await loadRequests();
      utils.showToast('Request cancelled.');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  function renderRequestsList() {
    const incoming = state.requests.incoming || [];
    const outgoing = state.requests.outgoing || [];
    const badge = document.getElementById('rail-req-badge');
    if (badge) {
      badge.textContent = incoming.length > 99 ? '99+' : String(incoming.length);
      badge.classList.toggle('hidden', incoming.length === 0);
    }

    const listEl = document.getElementById('requests-list');
    if (!listEl) return;

    let html = '';
    if (incoming.length > 0) {
      html += `<div class="list-section-label">Incoming Requests (${incoming.length})</div>`;
      html += incoming.map((r) => `
        <div class="request-card">
          <div class="request-top">
            <div class="avatar-wrap">${utils.avatarHtml(r.user, 'avatar-sm')}${r.user.online ? '<span class="online-dot"></span>' : ''}</div>
            <div class="member-meta">
              <div class="member-name">${utils.escapeHtml(r.user.name)}</div>
              <div class="member-sub">${utils.escapeHtml(r.user.chatxId || '')} • ${utils.formatChatListTime(r.createdAt)}</div>
            </div>
          </div>
          ${r.message ? `<div class="request-note">${utils.escapeHtml(r.message)}</div>` : ''}
          <div class="request-actions">
            <button type="button" class="btn-primary" data-req-accept="${utils.escapeHtml(r.id)}">✓ Accept</button>
            <button type="button" class="btn-danger" data-req-decline="${utils.escapeHtml(r.id)}">✕ Decline</button>
          </div>
        </div>
      `).join('');
    }

    if (outgoing.length > 0) {
      html += `<div class="list-section-label">Sent Requests (${outgoing.length})</div>`;
      html += outgoing.map((r) => `
        <div class="request-card">
          <div class="request-top">
            ${utils.avatarHtml(r.user, 'avatar-sm')}
            <div class="member-meta">
              <div class="member-name">${utils.escapeHtml(r.user.name)}</div>
              <div class="member-sub">${utils.escapeHtml(r.user.chatxId || '')} • ${utils.formatChatListTime(r.createdAt)}</div>
            </div>
            <span class="req-status-pill">Pending</span>
          </div>
          <div class="request-actions">
            <button type="button" class="btn-secondary" data-req-cancel="${utils.escapeHtml(r.id)}">Cancel Request</button>
          </div>
        </div>
      `).join('');
    }

    if (!html) {
      html = `<div class="list-empty">No pending chat requests.<br/>Share your QR code or Unique ChatX ID to connect with friends!</div>`;
    }

    listEl.innerHTML = html;

    listEl.querySelectorAll('[data-req-accept]').forEach((b) => {
      b.addEventListener('click', () => respondRequest(b.getAttribute('data-req-accept'), true));
    });
    listEl.querySelectorAll('[data-req-decline]').forEach((b) => {
      b.addEventListener('click', () => respondRequest(b.getAttribute('data-req-decline'), false));
    });
    listEl.querySelectorAll('[data-req-cancel]').forEach((b) => {
      b.addEventListener('click', () => cancelOutgoingRequest(b.getAttribute('data-req-cancel')));
    });
  }

  async function openQRScannerModal() {
    stopQRScanner();
    const hasDetector = typeof window.BarcodeDetector !== 'undefined';
    openModal('Scan QR or Enter ID', `
      <div class="qr-scanner-viewport" id="qr-scanner-box">
        ${hasDetector
          ? `<video id="qr-cam-video" autoplay playsinline muted></video><div class="qr-scan-frame"></div>`
          : `<div class="qr-scan-msg">Camera QR auto-detect is available in Chrome / Edge / Android.<br/>Upload a QR photo or type the unique ID below!</div>`}
      </div>
      <div class="id-connect-box">
        <input type="text" id="scan-manual-id-input" placeholder="Paste ID (e.g. CX-7K4M9P)" maxlength="60" />
        <button type="button" class="btn-primary" style="padding:9px 14px;font-size:13px" id="scan-manual-go-btn">Connect</button>
      </div>
      ${hasDetector ? `
        <label class="wp-upload-card">
          <span>📁 Upload QR Image to Scan</span>
          <input type="file" id="qr-img-upload" accept="image/*" class="hidden" />
        </label>` : ''}
    `);

    document.getElementById('scan-manual-go-btn').addEventListener('click', () => {
      connectByChatXId(document.getElementById('scan-manual-id-input').value);
    });
    document.getElementById('scan-manual-id-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') connectByChatXId(e.target.value);
    });

    if (!hasDetector) return;

    let detector;
    try {
      detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch {
      return;
    }

    const imgInput = document.getElementById('qr-img-upload');
    if (imgInput) {
      imgInput.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          const bitmap = await createImageBitmap(file);
          const codes = await detector.detect(bitmap);
          if (codes.length > 0 && codes[0].rawValue) {
            await connectByChatXId(codes[0].rawValue);
          } else {
            utils.showToast('No QR code found in that image.', 'error');
          }
        } catch {
          utils.showToast('Could not read QR from image.', 'error');
        }
      });
    }

    // Start live camera scanner
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        activeScanStream = stream;
        const video = document.getElementById('qr-cam-video');
        if (!video) { stopQRScanner(); return; }
        video.srcObject = stream;
        scanLoopTimer = setInterval(async () => {
          if (!video || video.readyState < 2) return;
          try {
            const codes = await detector.detect(video);
            if (codes.length > 0 && codes[0].rawValue) {
              stopQRScanner();
              await connectByChatXId(codes[0].rawValue);
            }
          } catch {}
        }, 350);
      } catch {
        const box = document.getElementById('qr-scanner-box');
        if (box) box.innerHTML = `<div class="qr-scan-msg">Camera permission denied.<br/>Upload a QR photo or enter the ChatX ID below!</div>`;
      }
    }
  }

  function checkPendingConnectParam() {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('connect');
    if (!code) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    connectByChatXId(code);
  }

  // ---------- CHAT WALLPAPER PICKER & CUSTOM UPLOAD ----------
  function openWallpaperModal() {
    let draft = loadSavedWallpaper();

    const renderBody = () => {
      const customCard = draft.customUrl
        ? `
          <button type="button" class="wp-card ${draft.id === 'custom' ? 'selected' : ''}" data-wp-id="custom">
            <div class="wp-thumb" style="background-image:url('${utils.escapeHtml(draft.customUrl)}')">
              ${draft.id === 'custom' ? '<span class="wp-check">✓</span>' : ''}
            </div>
            <div class="wp-name">My Photo</div>
          </button>
        `
        : '';

      const presetsHtml = PRESET_WALLPAPERS.map((p) => `
        <button type="button" class="wp-card ${draft.id === p.id ? 'selected' : ''}" data-wp-id="${p.id}">
          <div class="wp-thumb ${p.doodle ? 'doodle' : ''}" style="background:${p.thumb}">
            ${draft.id === p.id ? '<span class="wp-check">✓</span>' : ''}
          </div>
          <div class="wp-name">${utils.escapeHtml(p.name)}</div>
        </button>
      `).join('');

      openModal('Chat Wallpaper', `
        <label class="wp-upload-card">
          <span>+ Upload Custom Wallpaper Photo</span>
          <input type="file" id="wp-upload-input" accept="image/*" class="hidden" />
        </label>
        <div class="wallpaper-grid">
          ${customCard}
          ${presetsHtml}
        </div>
        <label class="field">
          <span>Background Dim / Readability: <strong id="wp-dim-val">${Math.round((draft.dim || 0) * 100)}%</strong></span>
          <input type="range" id="wp-dim-slider" class="voice-range" min="0" max="0.7" step="0.05" value="${draft.dim || 0}" />
        </label>
        <label class="check-row">
          <input type="checkbox" id="wp-doodle-check" ${draft.showDoodle ? 'checked' : ''} />
          <span>Show Doodle Pattern overlay</span>
        </label>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
          <button type="button" class="btn-secondary" id="wp-reset-btn">Reset Default</button>
          <button type="button" class="btn-primary" id="wp-save-btn">Save Wallpaper</button>
        </div>
      `);

      document.querySelectorAll('.wp-card[data-wp-id]').forEach((card) => {
        card.addEventListener('click', () => {
          const id = card.getAttribute('data-wp-id');
          draft.id = id;
          const preset = PRESET_WALLPAPERS.find((p) => p.id === id);
          if (preset) draft.showDoodle = preset.doodle;
          applyWallpaper(draft);
          renderBody();
        });
      });

      document.getElementById('wp-upload-input').addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;
        try {
          utils.showToast('Uploading wallpaper...');
          const up = await API.uploadFile(file);
          draft.id = 'custom';
          draft.customUrl = up.url;
          draft.showDoodle = false;
          if (!draft.dim) draft.dim = 0.25;
          applyWallpaper(draft);
          renderBody();
          utils.showToast('Wallpaper preview updated!', 'success');
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });

      const dimSlider = document.getElementById('wp-dim-slider');
      dimSlider.addEventListener('input', () => {
        draft.dim = Number(dimSlider.value) || 0;
        document.getElementById('wp-dim-val').textContent = `${Math.round(draft.dim * 100)}%`;
        applyWallpaper(draft);
      });

      document.getElementById('wp-doodle-check').addEventListener('change', (e) => {
        draft.showDoodle = e.target.checked;
        applyWallpaper(draft);
      });

      document.getElementById('wp-reset-btn').addEventListener('click', () => {
        draft = { id: 'default', customUrl: draft.customUrl || '', showDoodle: true, dim: 0 };
        applyWallpaper(draft);
        renderBody();
      });

      document.getElementById('wp-save-btn').addEventListener('click', () => {
        localStorage.setItem(WALLPAPER_KEY, JSON.stringify(draft));
        applyWallpaper(draft);
        closeModal();
        utils.showToast('Wallpaper saved!', 'success');
      });
    };

    renderBody();
  }

  // ---------- ADMIN MODERATION DASHBOARD ----------
  async function openAdminPanelModal(activeTab = 'users') {
    try {
      const data = await API.request('/api/admin/overview');
      renderAdminModal(data, activeTab);
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  function renderAdminModal(data, activeTab) {
    const isMongo = data.storageMode === 'mongodb';
    const stats = data.stats || {};
    const users = data.users || [];
    const reports = data.reports || [];

    const usersHtml = users.length === 0
      ? `<div class="list-empty">No registered users yet.</div>`
      : users.map((u) => `
          <div class="admin-user-row ${u.isBanned ? 'banned' : ''}">
            <div class="avatar-wrap">${utils.avatarHtml(u, 'avatar-sm')}${u.online && !u.isBanned ? '<span class="online-dot"></span>' : ''}</div>
            <div class="member-meta">
              <div class="member-name">
                ${utils.escapeHtml(u.name)}
                ${u.isAdmin ? '<span class="admin-badge owner">Admin</span>' : ''}
                ${u.isBanned ? '<span class="admin-badge banned">Banned</span>' : ''}
              </div>
              <div class="member-sub">${utils.escapeHtml(u.chatxId || '')} • ${utils.escapeHtml(u.email || '')}</div>
            </div>
            ${!u.isAdmin ? `
              <div class="admin-user-actions">
                <button type="button" class="${u.isBanned ? 'btn-secondary' : 'btn-danger'}" data-admin-ban="${utils.escapeHtml(u.id)}" data-admin-ban-next="${u.isBanned ? '0' : '1'}" data-admin-name="${utils.escapeHtml(u.name)}">
                  ${u.isBanned ? 'Unban' : 'Ban'}
                </button>
                <button type="button" class="btn-danger" data-admin-del="${utils.escapeHtml(u.id)}" data-admin-name="${utils.escapeHtml(u.name)}">Delete</button>
              </div>
            ` : ''}
          </div>
        `).join('');

    const reportsHtml = reports.length === 0
      ? `<div class="list-empty">No user reports submitted. All clear! 🎉</div>`
      : reports.map((r) => `
          <div class="request-card">
            <div class="request-top">
              <div class="member-meta">
                <div class="member-name">${utils.escapeHtml(r.reporterName)} → <span style="color:var(--danger)">${utils.escapeHtml(r.targetName)}</span></div>
                <div class="member-sub">Reason: <b>${utils.escapeHtml(r.reason)}</b> • ${utils.formatDateLabel(r.createdAt)}, ${utils.formatTime(r.createdAt)}</div>
              </div>
              ${r.targetBanned ? '<span class="admin-badge banned">Banned</span>' : ''}
            </div>
            ${r.details ? `<div class="request-note">${utils.escapeHtml(r.details)}</div>` : ''}
            <div class="request-actions">
              ${r.targetUserId && !r.targetBanned ? `<button type="button" class="btn-danger" data-admin-ban="${utils.escapeHtml(r.targetUserId)}" data-admin-ban-next="1" data-admin-name="${utils.escapeHtml(r.targetName)}">Ban User</button>` : ''}
              ${r.targetUserId ? `<button type="button" class="btn-danger" data-admin-del="${utils.escapeHtml(r.targetUserId)}" data-admin-name="${utils.escapeHtml(r.targetName)}">Remove User</button>` : ''}
              <button type="button" class="btn-secondary" data-admin-dismiss="${utils.escapeHtml(r.id)}">Dismiss</button>
            </div>
          </div>
        `).join('');

    openModal('🛡️ Admin Panel — ChatX Moderation', `
      <div class="admin-storage-pill ${isMongo ? 'mongo' : 'json'}">
        ${isMongo ? '🟢 MongoDB Connected' : '🟡 Local JSON Mode (Add MONGODB_URI in .env for MongoDB)'}
      </div>
      <div class="admin-stats-grid">
        <div class="admin-stat-card"><div class="admin-stat-num">${stats.users || 0}</div><div class="admin-stat-label">Users</div></div>
        <div class="admin-stat-card"><div class="admin-stat-num danger">${stats.banned || 0}</div><div class="admin-stat-label">Banned</div></div>
        <div class="admin-stat-card"><div class="admin-stat-num">${stats.messages || 0}</div><div class="admin-stat-label">Messages</div></div>
        <div class="admin-stat-card"><div class="admin-stat-num">${stats.groups || 0}</div><div class="admin-stat-label">Groups</div></div>
        <div class="admin-stat-card"><div class="admin-stat-num danger">${stats.reports || 0}</div><div class="admin-stat-label">Reports</div></div>
      </div>
      <div class="admin-tabs">
        <button type="button" class="admin-tab-btn ${activeTab === 'users' ? 'active' : ''}" data-admintab="users">Users (${users.length})</button>
        <button type="button" class="admin-tab-btn ${activeTab === 'reports' ? 'active' : ''}" data-admintab="reports">Reports (${reports.length})</button>
      </div>
      <div style="max-height:320px;overflow-y:auto">
        ${activeTab === 'users' ? usersHtml : reportsHtml}
      </div>
    `);
    document.getElementById('modal-dialog').classList.add('wide');

    document.querySelectorAll('[data-admintab]').forEach((btn) => {
      btn.addEventListener('click', () => renderAdminModal(data, btn.getAttribute('data-admintab')));
    });

    document.querySelectorAll('[data-admin-ban]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.getAttribute('data-admin-ban');
        const nextBanned = btn.getAttribute('data-admin-ban-next') === '1';
        const name = btn.getAttribute('data-admin-name') || 'user';
        let reason = '';
        if (nextBanned) {
          reason = prompt(`Reason for banning ${name} from ChatX?`, 'Violated community rules') || 'Suspended by Admin';
        }
        try {
          const res = await API.request(`/api/admin/users/${uid}/ban`, {
            method: 'POST',
            body: { banned: nextBanned, reason }
          });
          utils.showToast(nextBanned ? `${name} banned from ChatX!` : `${name} unbanned!`, nextBanned ? 'info' : 'success');
          renderAdminModal(res.overview, activeTab);
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-admin-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const uid = btn.getAttribute('data-admin-del');
        const name = btn.getAttribute('data-admin-name') || 'user';
        if (!confirm(`Permanently DELETE "${name}" and their chats from ChatX? This cannot be undone.`)) return;
        try {
          const res = await API.request(`/api/admin/users/${uid}`, { method: 'DELETE' });
          utils.showToast(`${name} permanently removed from ChatX!`, 'success');
          loadConversations();
          loadUsers();
          renderAdminModal(res.overview, activeTab);
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });
    });

    document.querySelectorAll('[data-admin-dismiss]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const res = await API.request(`/api/admin/reports/${btn.getAttribute('data-admin-dismiss')}`, { method: 'DELETE' });
          utils.showToast('Report dismissed.');
          renderAdminModal(res.overview, activeTab);
        } catch (err) {
          utils.showToast(err.message, 'error');
        }
      });
    });
  }

  // ---------- BLOCK & REPORT HELPERS ----------
  function syncBlockedUI(conv) {
    const banner = document.getElementById('blocked-banner');
    const bannerText = document.getElementById('blocked-banner-text');
    const unblockBtn = document.getElementById('unblock-banner-btn');
    const composer = document.getElementById('chat-composer');
    if (!banner || !composer) return;
    if (state.selectMode) {
      banner.classList.add('hidden');
      composer.classList.add('hidden');
      return;
    }

    if (conv && conv.type === 'direct' && conv.blockedByMe) {
      banner.classList.remove('hidden');
      bannerText.textContent = `You blocked ${conv.name}. Unblock to send messages or call.`;
      unblockBtn.classList.remove('hidden');
      composer.classList.add('hidden');
    } else if (conv && conv.type === 'direct' && conv.blockedMe) {
      banner.classList.remove('hidden');
      bannerText.textContent = 'You cannot message or call this contact right now.';
      unblockBtn.classList.add('hidden');
      composer.classList.add('hidden');
    } else {
      banner.classList.add('hidden');
      composer.classList.remove('hidden');
    }
  }

  function openBlockConfirmModal(targetUser) {
    if (!targetUser) return;
    openModal(`Block ${targetUser.name}?`, `
      <p style="margin:0;color:var(--text-secondary);font-size:13.5px;line-height:1.55">
        Blocked contacts will no longer be able to call you or send you direct messages. You can unblock them anytime from Profile &gt; Blocked Contacts.
      </p>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px">
        <button type="button" class="btn-secondary" id="block-cancel-btn">Cancel</button>
        <button type="button" class="btn-danger" id="block-confirm-btn">Block Contact</button>
      </div>
    `);
    document.getElementById('block-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('block-confirm-btn').addEventListener('click', async () => {
      try {
        await API.request(`/api/users/${targetUser.id}/block`, { method: 'POST' });
        closeModal();
        utils.showToast(`${targetUser.name} blocked`, 'info');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });
  }

  async function unblockTargetUser(targetUser) {
    if (!targetUser) return;
    try {
      await API.request(`/api/users/${targetUser.id}/block`, { method: 'DELETE' });
      utils.showToast(`${targetUser.name} unblocked`, 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  function openReportModal(conv) {
    if (!conv) return;
    const isDirect = conv.type === 'direct' && conv.otherUser && !conv.otherUser.isBot;
    const reasons = [
      'Spam or Scam',
      'Harassment or Abuse',
      'Fake Account / Impersonation',
      'Inappropriate Content',
      'Other'
    ];
    openModal(`Report ${conv.name}`, `
      <p style="margin:0;color:var(--text-secondary);font-size:13px">Why are you reporting this ${conv.type === 'group' ? 'group' : 'contact'}?</p>
      <div class="report-reasons">
        ${reasons.map((r, i) => `
          <label class="report-reason-opt">
            <input type="radio" name="report-reason" value="${utils.escapeHtml(r)}" ${i === 0 ? 'checked' : ''} />
            <span>${utils.escapeHtml(r)}</span>
          </label>
        `).join('')}
      </div>
      <label class="field">
        <span>Additional Details (optional)</span>
        <textarea id="report-details-input" rows="2" placeholder="Describe what happened..." maxlength="500"></textarea>
      </label>
      ${isDirect && !conv.blockedByMe ? `
        <label class="check-row">
          <input type="checkbox" id="report-also-block" checked />
          <span>Also block ${utils.escapeHtml(conv.name)}</span>
        </label>
      ` : ''}
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px">
        <button type="button" class="btn-secondary" id="report-cancel-btn">Cancel</button>
        <button type="button" class="btn-danger" id="report-submit-btn">Submit Report</button>
      </div>
    `);
    document.getElementById('report-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('report-submit-btn').addEventListener('click', async () => {
      const checked = document.querySelector('input[name="report-reason"]:checked');
      const reason = checked ? checked.value : 'Other';
      const details = document.getElementById('report-details-input').value.trim();
      const alsoBlockEl = document.getElementById('report-also-block');
      const alsoBlock = Boolean(alsoBlockEl && alsoBlockEl.checked);
      try {
        await API.request('/api/reports', {
          method: 'POST',
          body: {
            targetUserId: isDirect ? conv.otherUser.id : null,
            conversationId: conv.id,
            reason,
            details,
            alsoBlock
          }
        });
        closeModal();
        utils.showToast(alsoBlock ? `Reported & blocked ${conv.name}` : `Report submitted. Thank you!`, 'success');
      } catch (err) {
        utils.showToast(err.message, 'error');
      }
    });
  }

  async function openBlockedUsersModal() {
    try {
      const { blocked } = await API.request('/api/users/blocked');
      const list = blocked || [];
      openModal(`Blocked Contacts (${list.length})`, list.length === 0
        ? '<div class="list-empty">You have not blocked anyone.</div>'
        : `<div class="pick-user-list">
            ${list.map((u) => `
              <div class="member-row">
                ${utils.avatarHtml(u, 'avatar-sm')}
                <div class="member-meta">
                  <div class="member-name">${utils.escapeHtml(u.name)}</div>
                  <div class="member-sub">${utils.escapeHtml(u.chatxId || 'CX-USER')}</div>
                </div>
                <button type="button" class="btn-secondary" style="padding:5px 12px;font-size:12px" data-unblock-id="${utils.escapeHtml(u.id)}" data-unblock-name="${utils.escapeHtml(u.name)}">Unblock</button>
              </div>
            `).join('')}
          </div>`
      );
      document.querySelectorAll('[data-unblock-id]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          await unblockTargetUser({ id: btn.getAttribute('data-unblock-id'), name: btn.getAttribute('data-unblock-name') });
          openBlockedUsersModal();
        });
      });
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }

  async function handleStatusReply(targetUser, statusItem, replyText) {
    const existingConv = state.conversations.find(
      (c) => c.type === 'direct' && c.otherUser && c.otherUser.id === targetUser.id
    );
    if (!existingConv && !targetUser.isBot) {
      await initiateConnectWithUser(targetUser);
      return;
    }
    try {
      const { conversation } = await API.request('/api/conversations/direct', {
        method: 'POST',
        body: { userId: targetUser.id }
      });
      upsertConversation(conversation);
      await openConversation(conversation.id);
      const label = statusItem.type === 'text'
        ? `Status reply ("${statusItem.text.slice(0, 40)}${statusItem.text.length > 40 ? '...' : ''}"):\n${replyText}`
        : `Status reply:\n${replyText}`;
      state.socket.emit('message:send', {
        conversationId: conversation.id,
        type: 'text',
        text: label
      });
      utils.showToast(`Replied to ${targetUser.name}'s status`, 'success');
    } catch (err) {
      utils.showToast(err.message, 'error');
    }
  }
})();
