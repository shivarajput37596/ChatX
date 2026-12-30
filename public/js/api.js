window.ChatX = window.ChatX || {};

const TOKEN_KEY = 'chatx_token';
const THEME_KEY = 'chatx_theme';

const API = {
  getToken() {
    return localStorage.getItem(TOKEN_KEY) || '';
  },
  setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  },
  async request(path, options = {}) {
    const headers = Object.assign({}, options.headers || {});
    const token = API.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    if (!(options.body instanceof FormData) && options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const res = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body instanceof FormData
        ? options.body
        : (options.body ? JSON.stringify(options.body) : undefined)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 405) {
        throw new Error('Backend server chal nahi raha hai! VS Code Live Server ki jagah terminal mein "npm start" chalao aur http://localhost:3000 kholo.');
      }
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data;
  },
  async uploadFile(file, customName) {
    const fd = new FormData();
    if (customName) fd.append('file', file, customName);
    else fd.append('file', file);
    return API.request('/api/upload', { method: 'POST', body: fd });
  }
};

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function renderAvatarInto(el, userOrConv) {
  if (!el) return;
  const name = (userOrConv && (userOrConv.name || userOrConv.conversationName)) || '?';
  const color = (userOrConv && userOrConv.avatarColor) || '#00a884';
  const url = (userOrConv && userOrConv.avatarUrl) || '';
  el.style.background = color;
  if (url) {
    el.innerHTML = `<img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" />`;
  } else {
    el.textContent = getInitials(name);
  }
}

function avatarHtml(userOrConv, sizeClass = '') {
  const name = (userOrConv && (userOrConv.name || userOrConv.conversationName)) || '?';
  const color = (userOrConv && userOrConv.avatarColor) || '#00a884';
  const url = (userOrConv && userOrConv.avatarUrl) || '';
  const inner = url
    ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(name)}" />`
    : escapeHtml(getInitials(name));
  return `<div class="avatar ${sizeClass}" style="background:${escapeHtml(color)}">${inner}</div>`;
}

function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatChatListTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return formatTime(ts);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function formatDateLabel(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatLastSeen(ts) {
  if (!ts) return 'last seen recently';
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return `last seen today at ${formatTime(ts)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `last seen yesterday at ${formatTime(ts)}`;
  return `last seen ${d.toLocaleDateString([], { day: 'numeric', month: 'short' })} at ${formatTime(ts)}`;
}

function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

function initTheme() {
  const saved = localStorage.getItem(THEME_KEY) || 'dark';
  document.documentElement.setAttribute('data-theme', saved);
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_KEY, next);
  showToast(next === 'dark' ? 'Dark mode enabled' : 'Light mode enabled');
}

function colorForUserId(id) {
  const palette = ['#25d366', '#53bdeb', '#f59e0b', '#ec4899', '#a78bfa', '#fb923c', '#2dd4bf', '#60a5fa'];
  let h = 0;
  const str = String(id || '');
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
}

function playNotificationSound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {
    // autoplay may block before user gesture
  }
}

window.ChatX.API = API;
window.ChatX.utils = {
  escapeHtml,
  getInitials,
  renderAvatarInto,
  avatarHtml,
  formatTime,
  formatChatListTime,
  formatDateLabel,
  formatLastSeen,
  formatDuration,
  formatBytes,
  showToast,
  initTheme,
  toggleTheme,
  colorForUserId,
  playNotificationSound
};
