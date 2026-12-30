const path = require('path');
const http = require('http');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const { Server } = require('socket.io');

const {
  PUBLIC_DIR,
  UPLOAD_DIR,
  PORT,
  MAX_UPLOAD_BYTES,
  ensureDirs
} = require('./config');

const {
  AI_GIRL_ID,
  AI_BOY_ID,
  isAIUserId,
  getAIProfile,
  generateAIReply
} = require('./ai');

const {
  Store,
  verifyPassword,
  createToken,
  verifyToken
} = require('./store');

ensureDirs();
const store = new Store();

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 2 * 1024 * 1024,
  cors: { origin: true, credentials: true }
});

app.use(express.json({ limit: '2mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

const INLINE_SAFE_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.mp4', '.webm', '.mov', '.ogg', '.mp3', '.wav', '.m4a', '.aac'
]);

app.use('/uploads', (req, res, next) => {
  const ext = path.extname(req.path || '').toLowerCase();
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  if (!INLINE_SAFE_EXT.has(ext)) {
    res.setHeader('Content-Disposition', 'attachment');
  }
  next();
}, express.static(UPLOAD_DIR));

app.use(express.static(PUBLIC_DIR));

const ALLOWED_UPLOAD_EXT = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.webp',
  '.mp4', '.webm', '.mov',
  '.ogg', '.mp3', '.wav', '.m4a', '.aac',
  '.pdf', '.txt', '.csv', '.doc', '.docx', '.xls', '.xlsx', '.ppt', '.pptx', '.zip'
]);

const MIME_EXT_MAP = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'application/pdf': '.pdf',
  'text/plain': '.txt',
  'text/csv': '.csv'
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const mappedExt = MIME_EXT_MAP[(file.mimetype || '').split(';')[0].trim()];
    const ext = ALLOWED_UPLOAD_EXT.has(rawExt) ? rawExt : (mappedExt || '.bin');
    cb(null, `${crypto.randomUUID()}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase();
    const mimeBase = (file.mimetype || '').split(';')[0].trim();
    if (ALLOWED_UPLOAD_EXT.has(rawExt) || MIME_EXT_MAP[mimeBase]) {
      cb(null, true);
    } else {
      cb(new Error('File type not supported. Please share an image, video, audio, PDF, or office document.'));
    }
  }
});

const onlineSockets = new Map();
const activeCalls = new Map();

function getOnlineUserIds() {
  return new Set(onlineSockets.keys());
}

function isUserOnline(userId) {
  return isAIUserId(userId) || (onlineSockets.has(userId) && onlineSockets.get(userId).size > 0);
}

function emitToUser(userId, event, data) {
  io.to(`user:${userId}`).emit(event, data);
}

function emitConversationUpdate(conv) {
  if (!conv) return;
  const onlineIds = getOnlineUserIds();
  for (const memberId of conv.members) {
    emitToUser(memberId, 'conversation:updated', store.serializeConversation(conv, memberId, onlineIds));
  }
}

function serializeCallState(call) {
  const participants = [];
  for (const [uid, info] of call.participants.entries()) {
    participants.push({
      userId: uid,
      user: store.sanitizeUser(store.getUserById(uid)),
      muted: Boolean(info.muted),
      videoOff: Boolean(info.videoOff),
      screenSharing: Boolean(info.screenSharing),
      joinedAt: info.joinedAt
    });
  }
  return {
    id: call.id,
    conversationId: call.conversationId,
    initiatorId: call.initiatorId,
    callType: call.callType,
    isGroup: call.isGroup,
    startedAt: call.startedAt,
    connectedAt: call.connectedAt || null,
    participants,
    invited: Array.from(call.invited)
  };
}

function requireAuth(req, res, next) {
  const auth = req.headers.authorization || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const payload = verifyToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Unauthorized. Please log in again.' });
  }
  const user = store.getUserById(payload.sub);
  if (!user) {
    return res.status(401).json({ error: 'Account not found or removed.' });
  }
  if (user.isBanned) {
    return res.status(403).json({ error: `Your account has been banned from ChatX. Reason: ${user.banReason || 'Policy violation'}` });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  if (!store.isAdminUser(req.user)) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

function buildStatusesPayload(viewerId) {
  const active = store.getActiveStatuses();
  const grouped = new Map();
  for (const s of active) {
    if (!grouped.has(s.userId)) {
      const owner = store.getUserById(s.userId);
      if (!owner) continue;
      grouped.set(s.userId, {
        user: store.sanitizeUser(owner),
        isOwn: s.userId === viewerId,
        items: [],
        hasUnviewed: false,
        latestAt: 0
      });
    }
    const entry = grouped.get(s.userId);
    const viewedByMe = s.userId === viewerId || (s.viewers || []).some((v) => v.userId === viewerId);
    const viewersDetailed = s.userId === viewerId
      ? (s.viewers || []).map((v) => ({
          user: store.sanitizeUser(store.getUserById(v.userId)),
          viewedAt: v.viewedAt
        })).filter((v) => v.user)
      : [];
    entry.items.push({
      id: s.id,
      userId: s.userId,
      type: s.type,
      text: s.text,
      bgColor: s.bgColor,
      mediaUrl: s.mediaUrl,
      mimeType: s.mimeType,
      caption: s.caption,
      createdAt: s.createdAt,
      expiresAt: s.expiresAt,
      viewedByMe,
      viewerCount: (s.viewers || []).length,
      viewers: viewersDetailed
    });
    if (!viewedByMe) entry.hasUnviewed = true;
    if (s.createdAt > entry.latestAt) entry.latestAt = s.createdAt;
  }

  const allGroups = Array.from(grouped.values());
  const own = allGroups.find((g) => g.isOwn) || null;
  const others = allGroups
    .filter((g) => !g.isOwn)
    .sort((a, b) => {
      if (a.hasUnviewed !== b.hasUnviewed) return a.hasUnviewed ? -1 : 1;
      return b.latestAt - a.latestAt;
    });
  return { own, others };
}

function broadcastStatuses() {
  for (const userId of onlineSockets.keys()) {
    emitToUser(userId, 'status:updated', buildStatusesPayload(userId));
  }
}

function maybeTriggerBotReply(conv, senderMsg) {
  if (!conv || isAIUserId(senderMsg.senderId)) return;
  const senderId = senderMsg.senderId;
  const senderUser = store.getUserById(senderId);
  const senderName = senderUser ? senderUser.name : 'Dost';

  const replyingAIs = [];
  if (conv.type === 'direct') {
    const aiId = conv.members.find((id) => isAIUserId(id));
    if (aiId) replyingAIs.push(aiId);
  } else if (conv.type === 'group' && senderMsg.text) {
    const lower = senderMsg.text.toLowerCase();
    if (conv.members.includes(AI_GIRL_ID) && /\bananya\b/.test(lower)) replyingAIs.push(AI_GIRL_ID);
    if (conv.members.includes(AI_BOY_ID) && /\baarav\b/.test(lower)) replyingAIs.push(AI_BOY_ID);
  }

  for (let i = 0; i < replyingAIs.length; i++) {
    const aiId = replyingAIs[i];
    const profile = getAIProfile(aiId);
    if (!profile) continue;
    const baseDelay = i * 900;

    setTimeout(() => {
      const readIds = store.markConversationRead(conv.id, aiId);
      if (readIds.length > 0) {
        for (const m of conv.members) {
          emitToUser(m, 'message:receipt', {
            conversationId: conv.id,
            messageIds: readIds,
            readerId: aiId,
            type: 'read'
          });
        }
      }
      for (const m of conv.members) {
        if (m !== aiId) {
          emitToUser(m, 'typing:update', {
            conversationId: conv.id,
            userId: aiId,
            userName: profile.shortName,
            isTyping: true
          });
        }
      }
    }, 380 + baseDelay);

    setTimeout(() => {
      for (const m of conv.members) {
        if (m !== aiId) {
          emitToUser(m, 'typing:update', {
            conversationId: conv.id,
            userId: aiId,
            userName: profile.shortName,
            isTyping: false
          });
        }
      }

      const reply = generateAIReply(aiId, senderMsg, senderName, conv.id);
      const deliveredTo = [aiId, ...conv.members.filter((m) => m !== aiId && isUserOnline(m))];
      const botMsg = store.createMessage({
        conversationId: conv.id,
        senderId: aiId,
        type: 'text',
        text: reply,
        deliveredTo
      });

      for (const m of conv.members) {
        if (!isAIUserId(m)) emitToUser(m, 'message:new', { message: botMsg });
      }
      emitConversationUpdate(conv);
    }, 1350 + baseDelay);
  }
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, storage: store.storageMode, uptime: Math.round(process.uptime()) });
});

// ---------- AUTH ROUTES ----------
app.post('/api/auth/register', (req, res) => {
  const { name, email, password } = req.body || {};
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');

  if (cleanName.length < 2 || cleanName.length > 60) {
    return res.status(400).json({ error: 'Name must be between 2 and 60 characters.' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (rawPassword.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters long.' });
  }
  if (store.getUserByEmail(cleanEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists. Please log in.' });
  }

  const user = store.createUser({ name: cleanName, email: cleanEmail, password: rawPassword });
  const token = createToken(user.id);
  const safeUser = store.sanitizeUser(user, true);
  io.emit('directory:updated');
  res.status(201).json({ token, user: safeUser });
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  const rawPassword = String(password || '');

  if (!cleanEmail || !rawPassword) {
    return res.status(400).json({ error: 'Please enter both email and password.' });
  }

  const user = store.getUserByEmail(cleanEmail);
  if (!user || user.isBot || !verifyPassword(rawPassword, user.salt, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (user.isBanned) {
    return res.status(403).json({ error: `Your account has been banned from ChatX. Reason: ${user.banReason || 'Policy violation'}` });
  }

  const token = createToken(user.id);
  res.json({ token, user: store.sanitizeUser(user, true) });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: store.sanitizeUser(req.user, true) });
});

// ---------- USER ROUTES ----------
app.get('/api/users', requireAuth, (req, res) => {
  const onlineIds = getOnlineUserIds();
  const users = store.listPublicUsers(req.user.id).map((u) => ({
    ...u,
    online: u.isBot || onlineIds.has(u.id)
  }));
  res.json({ users });
});

app.get('/api/users/lookup/:chatxId', requireAuth, (req, res) => {
  const raw = decodeURIComponent(req.params.chatxId || '').trim();
  const target = store.getUserByChatXId(raw);
  if (!target) {
    return res.status(404).json({ error: `No user found with ID "${raw.toUpperCase()}".` });
  }
  if (target.id === req.user.id) {
    return res.status(400).json({ error: 'That is your own ChatX ID!' });
  }
  const safe = store.sanitizeUser(target);
  res.json({ user: { ...safe, online: isUserOnline(target.id) } });
});

app.patch('/api/users/me', requireAuth, (req, res) => {
  const { name, about, avatarColor, avatarUrl } = req.body || {};
  const patch = {};
  if (typeof name === 'string') {
    const t = name.trim();
    if (t.length < 2) return res.status(400).json({ error: 'Name must be at least 2 characters.' });
    patch.name = t;
  }
  if (typeof about === 'string') patch.about = about;
  if (typeof avatarColor === 'string') patch.avatarColor = avatarColor;
  if (typeof avatarUrl === 'string' && (avatarUrl === '' || avatarUrl.startsWith('/uploads/'))) {
    patch.avatarUrl = avatarUrl;
  }
  const updated = store.updateUser(req.user.id, patch);
  const safePublic = store.sanitizeUser(updated, false);
  const safeSelf = store.sanitizeUser(updated, true);
  io.emit('user:updated', { user: safePublic });
  res.json({ user: safeSelf });
});

// ---------- BLOCK & REPORT ROUTES ----------
app.get('/api/users/blocked', requireAuth, (req, res) => {
  res.json({ blocked: store.getBlockedUsers(req.user.id) });
});

app.post('/api/users/:id/block', requireAuth, (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot block yourself.' });
  }
  const target = store.getUserById(targetId);
  if (!target) {
    return res.status(404).json({ error: 'User not found.' });
  }
  store.blockUser(req.user.id, targetId);
  const direct = store.db.conversations.find(
    (c) => c.type === 'direct' && c.members.includes(req.user.id) && c.members.includes(targetId)
  );
  if (direct) emitConversationUpdate(direct);
  res.json({ ok: true, blocked: store.getBlockedUsers(req.user.id) });
});

app.delete('/api/users/:id/block', requireAuth, (req, res) => {
  const targetId = req.params.id;
  store.unblockUser(req.user.id, targetId);
  const direct = store.db.conversations.find(
    (c) => c.type === 'direct' && c.members.includes(req.user.id) && c.members.includes(targetId)
  );
  if (direct) emitConversationUpdate(direct);
  res.json({ ok: true, blocked: store.getBlockedUsers(req.user.id) });
});

app.post('/api/reports', requireAuth, (req, res) => {
  const { targetUserId, conversationId, reason, details, alsoBlock } = req.body || {};
  const cleanReason = String(reason || '').trim();
  if (!cleanReason) {
    return res.status(400).json({ error: 'Please select a reason for reporting.' });
  }
  if (targetUserId && targetUserId === req.user.id) {
    return res.status(400).json({ error: 'You cannot report yourself.' });
  }
  const report = store.createReport({
    reporterId: req.user.id,
    targetUserId: targetUserId || null,
    conversationId: conversationId || null,
    reason: cleanReason,
    details: details || ''
  });
  if (alsoBlock && targetUserId && store.getUserById(targetUserId)) {
    store.blockUser(req.user.id, targetUserId);
    const direct = store.db.conversations.find(
      (c) => c.type === 'direct' && c.members.includes(req.user.id) && c.members.includes(targetUserId)
    );
    if (direct) emitConversationUpdate(direct);
  }
  res.status(201).json({ ok: true, reportId: report.id });
});

// ---------- UPLOAD ROUTE ----------
app.post('/api/upload', requireAuth, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message || 'Upload failed.' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No file selected.' });
    }
    const url = `/uploads/${req.file.filename}`;
    res.json({
      url,
      fileName: req.file.originalname,
      fileSize: req.file.size,
      mimeType: req.file.mimetype
    });
  });
});

// ---------- FRIEND / CHAT REQUEST ROUTES ----------
function emitRequestsUpdate(userId) {
  emitToUser(userId, 'requests:updated', store.getRequestsForUser(userId, getOnlineUserIds()));
}

app.get('/api/requests', requireAuth, (req, res) => {
  res.json(store.getRequestsForUser(req.user.id, getOnlineUserIds()));
});

app.post('/api/requests', requireAuth, (req, res) => {
  const { targetUserId, message = '' } = req.body || {};
  const target = store.getUserById(targetUserId);
  if (!target || target.id === req.user.id) {
    return res.status(400).json({ error: 'Invalid user selected.' });
  }
  if (store.isBlocked(req.user.id, target.id) || store.isBlocked(target.id, req.user.id)) {
    return res.status(403).json({ error: 'Cannot send request to this user.' });
  }

  // Personal AIs connect instantly without request
  if (isAIUserId(target.id)) {
    const conv = store.getOrCreateDirectConversation(req.user.id, target.id);
    emitConversationUpdate(conv);
    return res.json({
      connected: true,
      conversation: store.serializeConversation(conv, req.user.id, getOnlineUserIds())
    });
  }

  // Existing DM conversation opens directly
  const existingConv = store.getDirectConversation(req.user.id, target.id);
  if (existingConv) {
    return res.json({
      connected: true,
      conversation: store.serializeConversation(existingConv, req.user.id, getOnlineUserIds())
    });
  }

  // Check if a pending request already exists in either direction
  const pending = store.findPendingRequest(req.user.id, target.id);
  if (pending) {
    if (pending.fromUserId === req.user.id) {
      return res.json({ status: 'already_sent', request: pending });
    }
    return res.json({ status: 'incoming_pending', request: pending, fromName: target.name });
  }

  const created = store.createFriendRequest({
    fromUserId: req.user.id,
    toUserId: target.id,
    message
  });

  emitRequestsUpdate(req.user.id);
  emitRequestsUpdate(target.id);
  emitToUser(target.id, 'request:incoming', {
    request: {
      ...created,
      user: { ...store.sanitizeUser(req.user), online: true }
    }
  });

  res.status(201).json({ status: 'sent', request: created, targetName: target.name });
});

app.post('/api/requests/:id/accept', requireAuth, (req, res) => {
  const result = store.respondFriendRequest(req.params.id, req.user.id, true);
  if (!result) {
    return res.status(404).json({ error: 'Request not found or already handled.' });
  }
  const { request, conversation } = result;
  emitConversationUpdate(conversation);
  emitRequestsUpdate(request.fromUserId);
  emitRequestsUpdate(request.toUserId);

  const acceptor = store.getUserById(req.user.id);
  emitToUser(request.fromUserId, 'request:accepted', {
    requestId: request.id,
    userName: acceptor ? acceptor.name : 'User',
    conversationId: conversation.id
  });

  res.json({
    ok: true,
    conversation: store.serializeConversation(conversation, req.user.id, getOnlineUserIds())
  });
});

app.post('/api/requests/:id/decline', requireAuth, (req, res) => {
  const result = store.respondFriendRequest(req.params.id, req.user.id, false);
  if (!result) {
    return res.status(404).json({ error: 'Request not found or already handled.' });
  }
  const { request } = result;
  emitRequestsUpdate(request.fromUserId);
  emitRequestsUpdate(request.toUserId);

  const decliner = store.getUserById(req.user.id);
  emitToUser(request.fromUserId, 'request:declined', {
    requestId: request.id,
    userName: decliner ? decliner.name : 'User'
  });

  res.json({ ok: true });
});

app.delete('/api/requests/:id', requireAuth, (req, res) => {
  const removed = store.cancelFriendRequest(req.params.id, req.user.id);
  if (!removed) {
    return res.status(404).json({ error: 'Pending request not found.' });
  }
  emitRequestsUpdate(removed.fromUserId);
  emitRequestsUpdate(removed.toUserId);
  res.json({ ok: true });
});

// ---------- CONVERSATION ROUTES ----------
app.get('/api/conversations', requireAuth, (req, res) => {
  const onlineIds = getOnlineUserIds();
  const conversations = store.getConversationsForUser(req.user.id, onlineIds);
  res.json({ conversations });
});

app.post('/api/conversations/direct', requireAuth, (req, res) => {
  const { userId } = req.body || {};
  const target = store.getUserById(userId);
  if (!target || target.id === req.user.id) {
    return res.status(400).json({ error: 'Invalid user selected.' });
  }
  // If already connected OR chatting with personal AI, open directly
  const existing = store.getDirectConversation(req.user.id, target.id);
  if (existing || isAIUserId(target.id)) {
    const conv = existing || store.getOrCreateDirectConversation(req.user.id, target.id);
    emitConversationUpdate(conv);
    return res.json({
      conversation: store.serializeConversation(conv, req.user.id, getOnlineUserIds())
    });
  }
  // Otherwise require friend/chat request approval first!
  const pending = store.findPendingRequest(req.user.id, target.id);
  if (pending) {
    return res.status(409).json({
      error: pending.fromUserId === req.user.id
        ? `Request already sent to ${target.name}. Waiting for approval.`
        : `${target.name} has already sent you a request! Check the Requests tab to Accept.`,
      requiresRequest: true,
      requestStatus: pending.fromUserId === req.user.id ? 'already_sent' : 'incoming_pending',
      requestId: pending.id
    });
  }
  return res.status(403).json({
    error: `Send a chat request to ${target.name} first. You can chat once they accept.`,
    requiresRequest: true,
    requestStatus: 'none'
  });
});

app.post('/api/conversations/group', requireAuth, (req, res) => {
  const { name, description, memberIds, avatarColor, avatarUrl } = req.body || {};
  const cleanName = String(name || '').trim();
  if (cleanName.length < 2) {
    return res.status(400).json({ error: 'Group name must be at least 2 characters.' });
  }
  const members = Array.isArray(memberIds) ? memberIds.filter((id) => typeof id === 'string') : [];
  if (members.length < 1) {
    return res.status(400).json({ error: 'Please select at least 1 member for the group.' });
  }

  const safeAvatarUrl = typeof avatarUrl === 'string' && avatarUrl.startsWith('/uploads/') ? avatarUrl : '';
  const { conv, sysMsg } = store.createGroupConversation({
    name: cleanName,
    description: description || '',
    members,
    creatorId: req.user.id,
    avatarColor,
    avatarUrl: safeAvatarUrl
  });

  emitConversationUpdate(conv);
  for (const m of conv.members) {
    emitToUser(m, 'message:new', { message: sysMsg });
  }
  res.status(201).json({
    conversation: store.serializeConversation(conv, req.user.id, getOnlineUserIds())
  });
});

app.patch('/api/conversations/:id', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  const { name, description, avatarUrl, pinned, muted, mediaHidden } = req.body || {};
  if (typeof pinned === 'boolean') {
    conv.pinnedBy = conv.pinnedBy || [];
    if (pinned && !conv.pinnedBy.includes(req.user.id)) conv.pinnedBy.push(req.user.id);
    if (!pinned) conv.pinnedBy = conv.pinnedBy.filter((id) => id !== req.user.id);
  }
  if (typeof muted === 'boolean') {
    conv.mutedBy = conv.mutedBy || [];
    if (muted && !conv.mutedBy.includes(req.user.id)) conv.mutedBy.push(req.user.id);
    if (!muted) conv.mutedBy = conv.mutedBy.filter((id) => id !== req.user.id);
  }
  if (typeof mediaHidden === 'boolean') {
    conv.mediaHiddenBy = conv.mediaHiddenBy || [];
    if (mediaHidden && !conv.mediaHiddenBy.includes(req.user.id)) conv.mediaHiddenBy.push(req.user.id);
    if (!mediaHidden) conv.mediaHiddenBy = conv.mediaHiddenBy.filter((id) => id !== req.user.id);
  }

  if (conv.type === 'group') {
    let changedInfo = false;
    if (typeof name === 'string' && name.trim().length >= 2) {
      conv.name = name.trim().slice(0, 60);
      changedInfo = true;
    }
    if (typeof description === 'string') {
      conv.description = description.trim().slice(0, 220);
      changedInfo = true;
    }
    if (typeof avatarUrl === 'string' && (avatarUrl === '' || avatarUrl.startsWith('/uploads/'))) {
      conv.avatarUrl = avatarUrl;
      changedInfo = true;
    }
    if (changedInfo) {
      conv.updatedAt = Date.now();
      const sysMsg = store.createMessage({
        conversationId: conv.id,
        senderId: req.user.id,
        type: 'system',
        text: `${req.user.name} updated the group info`
      });
      for (const m of conv.members) emitToUser(m, 'message:new', { message: sysMsg });
    }
  }
  store.scheduleSave();
  emitConversationUpdate(conv);
  res.json({ conversation: store.serializeConversation(conv, req.user.id, getOnlineUserIds()) });
});

app.post('/api/conversations/:id/members', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || conv.type !== 'group' || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Group not found.' });
  }
  const { memberIds } = req.body || {};
  const toAdd = (Array.isArray(memberIds) ? memberIds : []).filter(
    (id) => !conv.members.includes(id) && store.getUserById(id)
  );
  if (toAdd.length === 0) {
    return res.status(400).json({ error: 'No new valid members to add.' });
  }
  conv.members.push(...toAdd);
  conv.updatedAt = Date.now();
  const names = toAdd.map((id) => store.getUserById(id).name).join(', ');
  const sysMsg = store.createMessage({
    conversationId: conv.id,
    senderId: req.user.id,
    type: 'system',
    text: `${req.user.name} added ${names}`
  });
  store.saveNow();
  emitConversationUpdate(conv);
  for (const m of conv.members) emitToUser(m, 'message:new', { message: sysMsg });
  res.json({ conversation: store.serializeConversation(conv, req.user.id, getOnlineUserIds()) });
});

app.delete('/api/conversations/:id/members/:memberId', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || conv.type !== 'group' || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Group not found.' });
  }
  const targetId = req.params.memberId;
  const isSelf = targetId === req.user.id;
  const isAdmin = (conv.admins || []).includes(req.user.id);
  if (!isSelf && !isAdmin) {
    return res.status(403).json({ error: 'Only group admins can remove members.' });
  }
  if (!conv.members.includes(targetId)) {
    return res.status(404).json({ error: 'Member not in group.' });
  }
  const targetUser = store.getUserById(targetId);
  conv.members = conv.members.filter((id) => id !== targetId);
  conv.admins = (conv.admins || []).filter((id) => id !== targetId);
  if (conv.admins.length === 0 && conv.members.length > 0) {
    conv.admins.push(conv.members[0]);
  }
  conv.updatedAt = Date.now();

  const sysMsg = store.createMessage({
    conversationId: conv.id,
    senderId: req.user.id,
    type: 'system',
    text: isSelf
      ? `${req.user.name} left the group`
      : `${req.user.name} removed ${targetUser ? targetUser.name : 'a member'}`
  });
  store.saveNow();
  emitToUser(targetId, 'conversation:removed', { conversationId: conv.id });
  emitConversationUpdate(conv);
  for (const m of conv.members) emitToUser(m, 'message:new', { message: sysMsg });
  res.json({ ok: true });
});

app.post('/api/conversations/:id/admins/:memberId', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || conv.type !== 'group' || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Group not found.' });
  }
  if (!(conv.admins || []).includes(req.user.id)) {
    return res.status(403).json({ error: 'Only admins can update admin roles.' });
  }
  const targetId = req.params.memberId;
  if (!conv.members.includes(targetId)) {
    return res.status(404).json({ error: 'Member not in group.' });
  }
  conv.admins = conv.admins || [];
  if (!conv.admins.includes(targetId)) {
    conv.admins.push(targetId);
    const targetUser = store.getUserById(targetId);
    const sysMsg = store.createMessage({
      conversationId: conv.id,
      senderId: req.user.id,
      type: 'system',
      text: `${req.user.name} made ${targetUser ? targetUser.name : 'member'} an admin`
    });
    for (const m of conv.members) emitToUser(m, 'message:new', { message: sysMsg });
  }
  store.scheduleSave();
  emitConversationUpdate(conv);
  res.json({ conversation: store.serializeConversation(conv, req.user.id, getOnlineUserIds()) });
});

// ---------- MESSAGE ROUTES ----------
app.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  const messages = store.getMessagesForConversation(conv.id, req.user.id, 250);
  res.json({ messages });
});

app.post('/api/conversations/:id/clear', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  const cleared = store.clearConversationMessages(conv.id, req.user.id);
  emitToUser(req.user.id, 'conversation:cleared', { conversationId: conv.id });
  emitToUser(req.user.id, 'conversation:updated', store.serializeConversation(conv, req.user.id, getOnlineUserIds()));
  res.json({ ok: true, cleared });
});

app.post('/api/conversations/:id/messages/bulk-delete', requireAuth, (req, res) => {
  const conv = store.getConversationById(req.params.id);
  if (!conv || !conv.members.includes(req.user.id)) {
    return res.status(404).json({ error: 'Conversation not found.' });
  }
  const { messageIds, scope = 'me' } = req.body || {};
  const ids = Array.isArray(messageIds) ? messageIds.filter((x) => typeof x === 'string') : [];
  if (ids.length === 0) {
    return res.status(400).json({ error: 'No messages selected.' });
  }

  let changed = 0;
  for (const id of ids) {
    const msg = store.getMessageById(id);
    if (!msg || msg.conversationId !== conv.id) continue;
    if (scope === 'everyone' && msg.senderId === req.user.id) {
      msg.deletedForAll = true;
      msg.text = '';
      msg.mediaUrl = '';
      msg.fileName = '';
      msg.reactions = {};
      changed++;
      for (const m of conv.members) {
        emitToUser(m, 'message:updated', { message: msg });
      }
    } else {
      if (!Array.isArray(msg.deletedFor)) msg.deletedFor = [];
      if (!msg.deletedFor.includes(req.user.id)) {
        msg.deletedFor.push(req.user.id);
        changed++;
      }
      emitToUser(req.user.id, 'message:removed', { conversationId: conv.id, messageId: msg.id });
    }
  }
  if (changed > 0) {
    store.saveNow();
    emitConversationUpdate(conv);
  }
  res.json({ ok: true, deletedCount: changed });
});

// ---------- STATUS / STORIES ROUTES ----------
app.get('/api/statuses', requireAuth, (req, res) => {
  res.json(buildStatusesPayload(req.user.id));
});

app.post('/api/statuses', requireAuth, (req, res) => {
  const { type, text, bgColor, mediaUrl, mimeType, caption } = req.body || {};
  const cleanType = type === 'image' || type === 'video' ? type : 'text';
  if (cleanType === 'text' && !String(text || '').trim()) {
    return res.status(400).json({ error: 'Please write something for your status.' });
  }
  if ((cleanType === 'image' || cleanType === 'video') && !(typeof mediaUrl === 'string' && mediaUrl.startsWith('/uploads/'))) {
    return res.status(400).json({ error: 'Please upload a photo or video first.' });
  }
  const status = store.createStatus({
    userId: req.user.id,
    type: cleanType,
    text: String(text || '').trim(),
    bgColor: bgColor || '',
    mediaUrl: cleanType === 'text' ? '' : mediaUrl,
    mimeType: mimeType || '',
    caption: String(caption || '').trim()
  });
  broadcastStatuses();
  res.status(201).json({ status });
});

app.post('/api/statuses/:id/view', requireAuth, (req, res) => {
  const status = store.recordStatusView(req.params.id, req.user.id);
  if (!status) return res.status(404).json({ error: 'Status not found.' });
  emitToUser(status.userId, 'status:updated', buildStatusesPayload(status.userId));
  res.json({ ok: true });
});

app.delete('/api/statuses/:id', requireAuth, (req, res) => {
  const ok = store.deleteStatus(req.params.id, req.user.id);
  if (!ok) return res.status(404).json({ error: 'Status not found.' });
  broadcastStatuses();
  res.json({ ok: true });
});

// ---------- ADMIN MODERATION ROUTES ----------
app.get('/api/admin/overview', requireAuth, requireAdmin, (req, res) => {
  res.json(store.getAdminOverview(getOnlineUserIds()));
});

app.post('/api/admin/users/:id/ban', requireAuth, requireAdmin, (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot ban your own admin account.' });
  }
  const { banned = true, reason = '' } = req.body || {};
  const updated = store.setUserBanned(targetId, banned, reason);
  if (!updated) {
    return res.status(404).json({ error: 'User not found.' });
  }
  if (updated.isBanned) {
    emitToUser(targetId, 'account:banned', { reason: updated.banReason || 'Suspended by Admin' });
    const sockets = onlineSockets.get(targetId);
    if (sockets) {
      for (const sid of Array.from(sockets)) {
        const s = io.sockets.sockets.get(sid);
        if (s) s.disconnect(true);
      }
    }
  }
  io.emit('directory:updated');
  res.json({ ok: true, overview: store.getAdminOverview(getOnlineUserIds()) });
});

app.delete('/api/admin/users/:id', requireAuth, requireAdmin, (req, res) => {
  const targetId = req.params.id;
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own admin account.' });
  }
  const result = store.deleteUserCompletely(targetId);
  if (!result) {
    return res.status(404).json({ error: 'User not found.' });
  }
  emitToUser(targetId, 'account:deleted', {});
  const sockets = onlineSockets.get(targetId);
  if (sockets) {
    for (const sid of Array.from(sockets)) {
      const s = io.sockets.sockets.get(sid);
      if (s) s.disconnect(true);
    }
  }
  for (const convId of result.removedDirectConvIds) {
    io.emit('conversation:removed', { conversationId: convId });
  }
  for (const gid of result.affectedGroupIds) {
    const g = store.getConversationById(gid);
    if (g) emitConversationUpdate(g);
  }
  io.emit('directory:updated');
  broadcastStatuses();
  res.json({ ok: true, overview: store.getAdminOverview(getOnlineUserIds()) });
});

app.delete('/api/admin/reports/:id', requireAuth, requireAdmin, (req, res) => {
  store.deleteReport(req.params.id);
  res.json({ ok: true, overview: store.getAdminOverview(getOnlineUserIds()) });
});

// ---------- CALL LOGS ----------
app.get('/api/calls', requireAuth, (req, res) => {
  res.json({ calls: store.getCallLogsForUser(req.user.id) });
});

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) return next();
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

// ---------- SOCKET.IO REAL-TIME ENGINE ----------
io.use((socket, next) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  const payload = verifyToken(token);
  if (!payload) return next(new Error('Unauthorized'));
  const user = store.getUserById(payload.sub);
  if (!user) return next(new Error('User not found'));
  if (user.isBanned) return next(new Error('Account banned'));
  socket.userId = user.id;
  socket.user = user;
  next();
});

function finalizeCall(callId, reason = 'ended') {
  const call = activeCalls.get(callId);
  if (!call) return;
  activeCalls.delete(callId);

  const endedAt = Date.now();
  const duration = call.connectedAt ? Math.max(1, Math.round((endedAt - call.connectedAt) / 1000)) : 0;
  let status = 'completed';
  if (!call.connectedAt) {
    status = reason === 'declined' ? 'declined' : (reason === 'cancelled' ? 'cancelled' : 'missed');
  }

  const allParticipants = Array.from(new Set([
    call.initiatorId,
    ...Array.from(call.participants.keys()),
    ...Array.from(call.invited)
  ]));

  const log = store.createCallLog({
    id: call.id,
    conversationId: call.conversationId,
    initiatorId: call.initiatorId,
    callType: call.callType,
    isGroup: call.isGroup,
    participants: Array.from(new Set([call.initiatorId, ...Array.from(call.participants.keys())])),
    status,
    startedAt: call.startedAt,
    endedAt,
    duration
  });

  const conv = store.getConversationById(call.conversationId);
  if (conv) {
    const label = call.isGroup
      ? `Group ${call.callType} call`
      : `${call.callType === 'video' ? 'Video' : 'Voice'} call`;
    const msg = store.createMessage({
      conversationId: conv.id,
      senderId: call.initiatorId,
      type: 'call',
      text: label,
      duration,
      meta: {
        callType: call.callType,
        isGroup: call.isGroup,
        status,
        participantCount: log.participants.length
      },
      deliveredTo: conv.members.filter((m) => isUserOnline(m))
    });
    for (const m of conv.members) {
      emitToUser(m, 'message:new', { message: msg });
      emitToUser(m, 'call:ended', { callId, reason, status, duration, conversationId: conv.id });
      emitToUser(m, 'calls:updated', { calls: store.getCallLogsForUser(m) });
    }
    emitConversationUpdate(conv);
  } else {
    for (const uid of allParticipants) {
      emitToUser(uid, 'call:ended', { callId, reason, status, duration });
    }
  }
}

io.on('connection', (socket) => {
  const userId = socket.userId;
  const user = store.getUserById(userId);
  socket.join(`user:${userId}`);

  if (!onlineSockets.has(userId)) {
    onlineSockets.set(userId, new Set());
  }
  const wasOffline = onlineSockets.get(userId).size === 0;
  onlineSockets.get(userId).add(socket.id);

  if (wasOffline) {
    io.emit('presence:update', { userId, online: true, lastSeen: Date.now() });
  }

  const deliveredMap = store.markMessagesDelivered(userId);
  for (const [convId, messageIds] of deliveredMap.entries()) {
    const conv = store.getConversationById(convId);
    if (!conv) continue;
    for (const m of conv.members) {
      if (m !== userId) {
        emitToUser(m, 'message:receipt', {
          conversationId: convId,
          messageIds,
          readerId: userId,
          type: 'delivered'
        });
      }
    }
  }

  socket.emit('presence:snapshot', { onlineUserIds: Array.from(getOnlineUserIds()) });

  socket.on('message:send', (payload, ack) => {
    try {
      const {
        conversationId,
        type = 'text',
        text = '',
        mediaUrl = '',
        fileName = '',
        fileSize = 0,
        mimeType = '',
        duration = 0,
        replyToId = null,
        meta = null,
        clientTempId = null
      } = payload || {};

      const conv = store.getConversationById(conversationId);
      if (!conv || !conv.members.includes(userId)) {
        if (typeof ack === 'function') ack({ error: 'Conversation not found.' });
        return;
      }

      if (conv.type === 'direct') {
        const otherId = conv.members.find((m) => m !== userId);
        if (otherId && store.isBlocked(userId, otherId)) {
          if (typeof ack === 'function') ack({ error: 'You blocked this contact. Unblock them to send messages.' });
          return;
        }
        if (otherId && store.isBlocked(otherId, userId)) {
          if (typeof ack === 'function') ack({ error: 'Message could not be delivered.' });
          return;
        }
      }

      const safeType = ['text', 'image', 'video', 'audio', 'file', 'gif'].includes(type) ? type : 'text';
      const isValidGifUrl = safeType === 'gif' && typeof mediaUrl === 'string' && (
        (/^data:image\/svg\+xml;charset=utf-8,/.test(mediaUrl) && !/<script|onload|onerror|javascript:/i.test(decodeURIComponent(mediaUrl))) ||
        /^https:\/\/[^\s"'<>]+\.(gif|webp)(\?[^\s"'<>]*)?$/i.test(mediaUrl) ||
        mediaUrl.startsWith('/uploads/')
      );
      const safeMediaUrl = isValidGifUrl
        ? mediaUrl
        : (typeof mediaUrl === 'string' && mediaUrl.startsWith('/uploads/') ? mediaUrl : '');
      const cleanText = String(text || '').trim();
      if (safeType === 'text' && !cleanText) {
        if (typeof ack === 'function') ack({ error: 'Message cannot be empty.' });
        return;
      }
      if (safeType !== 'text' && !safeMediaUrl) {
        if (typeof ack === 'function') ack({ error: 'Media or GIF URL invalid.' });
        return;
      }

      const onlineRecipients = conv.members.filter((m) => m !== userId && isUserOnline(m));
      const msg = store.createMessage({
        conversationId: conv.id,
        senderId: userId,
        type: safeType,
        text: cleanText,
        mediaUrl: safeMediaUrl,
        fileName,
        fileSize,
        mimeType,
        duration,
        replyToId,
        meta,
        deliveredTo: [userId, ...onlineRecipients]
      });

      for (const memberId of conv.members) {
        emitToUser(memberId, 'message:new', { message: msg, clientTempId: memberId === userId ? clientTempId : null });
      }
      emitConversationUpdate(conv);
      maybeTriggerBotReply(conv, msg);

      if (typeof ack === 'function') ack({ ok: true, message: msg });
    } catch (err) {
      if (typeof ack === 'function') ack({ error: err.message || 'Failed to send message.' });
    }
  });

  socket.on('message:read', ({ conversationId } = {}) => {
    const conv = store.getConversationById(conversationId);
    if (!conv || !conv.members.includes(userId)) return;
    const updatedIds = store.markConversationRead(conv.id, userId);
    if (updatedIds.length > 0) {
      for (const memberId of conv.members) {
        emitToUser(memberId, 'message:receipt', {
          conversationId: conv.id,
          messageIds: updatedIds,
          readerId: userId,
          type: 'read'
        });
      }
      emitConversationUpdate(conv);
    }
  });

  socket.on('message:react', ({ messageId, emoji } = {}) => {
    const msg = store.getMessageById(messageId);
    if (!msg) return;
    const conv = store.getConversationById(msg.conversationId);
    if (!conv || !conv.members.includes(userId)) return;
    const cleanEmoji = String(emoji || '').trim().slice(0, 12);
    if (!cleanEmoji) return;

    msg.reactions = msg.reactions || {};
    if (msg.reactions[userId] === cleanEmoji) {
      delete msg.reactions[userId];
    } else {
      msg.reactions[userId] = cleanEmoji;
    }
    store.scheduleSave();

    for (const memberId of conv.members) {
      emitToUser(memberId, 'message:updated', { message: msg });
    }
  });

  socket.on('message:delete', ({ messageId, scope = 'me' } = {}) => {
    const msg = store.getMessageById(messageId);
    if (!msg) return;
    const conv = store.getConversationById(msg.conversationId);
    if (!conv || !conv.members.includes(userId)) return;

    if (scope === 'everyone' && msg.senderId === userId) {
      msg.deletedForAll = true;
      msg.text = '';
      msg.mediaUrl = '';
      msg.fileName = '';
      msg.reactions = {};
      store.scheduleSave();
      for (const memberId of conv.members) {
        emitToUser(memberId, 'message:updated', { message: msg });
      }
      emitConversationUpdate(conv);
    } else {
      msg.deletedFor = msg.deletedFor || [];
      if (!msg.deletedFor.includes(userId)) msg.deletedFor.push(userId);
      store.scheduleSave();
      emitToUser(userId, 'message:removed', { conversationId: conv.id, messageId: msg.id });
      emitToUser(userId, 'conversation:updated', store.serializeConversation(conv, userId, getOnlineUserIds()));
    }
  });

  socket.on('typing:start', ({ conversationId } = {}) => {
    const conv = store.getConversationById(conversationId);
    if (!conv || !conv.members.includes(userId)) return;
    for (const memberId of conv.members) {
      if (memberId !== userId) {
        if (conv.type === 'direct' && (store.isBlocked(userId, memberId) || store.isBlocked(memberId, userId))) continue;
        emitToUser(memberId, 'typing:update', {
          conversationId: conv.id,
          userId,
          userName: user ? user.name : 'Someone',
          isTyping: true
        });
      }
    }
  });

  socket.on('typing:stop', ({ conversationId } = {}) => {
    const conv = store.getConversationById(conversationId);
    if (!conv || !conv.members.includes(userId)) return;
    for (const memberId of conv.members) {
      if (memberId !== userId) {
        emitToUser(memberId, 'typing:update', {
          conversationId: conv.id,
          userId,
          userName: user ? user.name : 'Someone',
          isTyping: false
        });
      }
    }
  });

  socket.on('call:start', ({ conversationId, callType = 'voice', muted = false, videoOff = false } = {}, ack) => {
    const conv = store.getConversationById(conversationId);
    if (!conv || !conv.members.includes(userId)) {
      if (typeof ack === 'function') ack({ error: 'Conversation not found.' });
      return;
    }

    if (conv.type === 'direct') {
      const otherId = conv.members.find((m) => m !== userId);
      if (otherId && (store.isBlocked(userId, otherId) || store.isBlocked(otherId, userId))) {
        if (typeof ack === 'function') ack({ error: 'Cannot call this contact because of a block.' });
        return;
      }
    }

    const targets = conv.members.filter((id) => id !== userId && !isAIUserId(id));
    const callId = crypto.randomUUID();
    const isGroup = conv.type === 'group';
    const call = {
      id: callId,
      conversationId: conv.id,
      initiatorId: userId,
      callType: callType === 'video' ? 'video' : 'voice',
      isGroup,
      startedAt: Date.now(),
      connectedAt: null,
      participants: new Map([
        [userId, { muted: Boolean(muted), videoOff: callType !== 'video' || Boolean(videoOff), screenSharing: false, joinedAt: Date.now() }]
      ]),
      invited: new Set(targets),
      declined: new Set()
    };
    activeCalls.set(callId, call);

    const state = serializeCallState(call);
    const callerSafe = store.sanitizeUser(store.getUserById(userId));
    for (const targetId of targets) {
      emitToUser(targetId, 'call:incoming', {
        call: state,
        caller: callerSafe,
        conversationName: isGroup ? conv.name : callerSafe.name,
        avatarColor: isGroup ? conv.avatarColor : callerSafe.avatarColor,
        avatarUrl: isGroup ? conv.avatarUrl : callerSafe.avatarUrl
      });
    }

    if (typeof ack === 'function') ack({ ok: true, call: state, targetsCount: targets.length, isBotCall: conv.members.some((id) => isAIUserId(id)) && !isGroup });
  });

  socket.on('call:join', ({ callId, muted = false, videoOff = false } = {}, ack) => {
    const call = activeCalls.get(callId);
    if (!call) {
      if (typeof ack === 'function') ack({ error: 'This call has already ended.' });
      return;
    }
    const existingPeerIds = Array.from(call.participants.keys()).filter((id) => id !== userId);
    call.participants.set(userId, {
      muted: Boolean(muted),
      videoOff: call.callType !== 'video' || Boolean(videoOff),
      screenSharing: false,
      joinedAt: Date.now()
    });
    call.invited.delete(userId);
    if (!call.connectedAt && call.participants.size >= 2) {
      call.connectedAt = Date.now();
    }

    const state = serializeCallState(call);
    for (const peerId of existingPeerIds) {
      emitToUser(peerId, 'call:peer-joined', { callId, userId, user: store.sanitizeUser(store.getUserById(userId)), call: state });
    }
    for (const pid of call.participants.keys()) {
      emitToUser(pid, 'call:state', { call: state });
    }

    if (typeof ack === 'function') ack({ ok: true, call: state, existingPeerIds });
  });

  socket.on('call:signal', ({ callId, targetUserId, signal } = {}) => {
    const call = activeCalls.get(callId);
    if (!call || !call.participants.has(userId) || !call.participants.has(targetUserId)) return;
    emitToUser(targetUserId, 'call:signal', { callId, fromUserId: userId, signal });
  });

  socket.on('call:media-state', ({ callId, muted, videoOff, screenSharing } = {}) => {
    const call = activeCalls.get(callId);
    if (!call || !call.participants.has(userId)) return;
    const entry = call.participants.get(userId);
    if (typeof muted === 'boolean') entry.muted = muted;
    if (typeof videoOff === 'boolean') entry.videoOff = videoOff;
    if (typeof screenSharing === 'boolean') entry.screenSharing = screenSharing;
    const state = serializeCallState(call);
    for (const pid of call.participants.keys()) {
      emitToUser(pid, 'call:state', { call: state });
    }
  });

  socket.on('call:invite', ({ callId, userIds } = {}) => {
    const call = activeCalls.get(callId);
    if (!call || !call.participants.has(userId)) return;
    const conv = store.getConversationById(call.conversationId);
    const callerSafe = store.sanitizeUser(store.getUserById(userId));
    const list = (Array.isArray(userIds) ? userIds : []).filter(
      (id) => !isAIUserId(id) && !call.participants.has(id) && store.getUserById(id)
    );
    if (list.length === 0) return;
    call.isGroup = true;
    const state = serializeCallState(call);
    for (const targetId of list) {
      call.invited.add(targetId);
      emitToUser(targetId, 'call:incoming', {
        call: { ...state, isGroup: true },
        caller: callerSafe,
        conversationName: conv && conv.type === 'group' ? conv.name : `${callerSafe.name} & Group`,
        avatarColor: conv ? conv.avatarColor : callerSafe.avatarColor,
        avatarUrl: conv ? conv.avatarUrl : callerSafe.avatarUrl
      });
    }
    const updated = serializeCallState(call);
    for (const pid of call.participants.keys()) {
      emitToUser(pid, 'call:state', { call: updated });
    }
  });

  socket.on('call:decline', ({ callId } = {}) => {
    const call = activeCalls.get(callId);
    if (!call) return;
    call.declined.add(userId);
    call.invited.delete(userId);
    emitToUser(call.initiatorId, 'call:peer-declined', {
      callId,
      userId,
      userName: user ? user.name : 'User'
    });
    if (!call.isGroup && call.participants.size <= 1 && call.invited.size === 0) {
      finalizeCall(callId, 'declined');
    }
  });

  socket.on('call:leave', ({ callId } = {}) => {
    const call = activeCalls.get(callId);
    if (!call) return;
    call.participants.delete(userId);
    const remaining = Array.from(call.participants.keys());
    for (const pid of remaining) {
      emitToUser(pid, 'call:peer-left', { callId, userId });
    }
    if (remaining.length === 0) {
      finalizeCall(callId, call.connectedAt ? 'ended' : 'cancelled');
    } else if (!call.isGroup && remaining.length === 1 && call.invited.size === 0) {
      finalizeCall(callId, call.connectedAt ? 'ended' : 'cancelled');
    } else {
      const state = serializeCallState(call);
      for (const pid of remaining) {
        emitToUser(pid, 'call:state', { call: state });
      }
    }
  });

  socket.on('disconnect', () => {
    const set = onlineSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        onlineSockets.delete(userId);
        const now = Date.now();
        store.updateUser(userId, { lastSeen: now });
        io.emit('presence:update', { userId, online: false, lastSeen: now });

        for (const [callId, call] of Array.from(activeCalls.entries())) {
          if (call.participants.has(userId)) {
            call.participants.delete(userId);
            const remaining = Array.from(call.participants.keys());
            for (const pid of remaining) {
              emitToUser(pid, 'call:peer-left', { callId, userId });
            }
            if (remaining.length === 0 || (!call.isGroup && remaining.length === 1 && call.invited.size === 0)) {
              finalizeCall(callId, call.connectedAt ? 'ended' : 'cancelled');
            }
          }
        }
      }
    }
  });
});

process.on('SIGINT', async () => {
  store.saveNow();
  if (store.mongo) await store.mongo.close();
  process.exit(0);
});
process.on('SIGTERM', async () => {
  store.saveNow();
  if (store.mongo) await store.mongo.close();
  process.exit(0);
});

async function startServer() {
  await store.initMongo();
  server.listen(PORT, () => {
    const modeLabel = store.storageMode === 'mongodb' ? 'MongoDB Atlas/Local' : 'Local JSON (data/db.json)';
    console.log(`\n  ChatX server running at http://localhost:${PORT}`);
    console.log(`  Storage: ${modeLabel}\n`);
  });
}

startServer();
