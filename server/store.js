const fs = require('fs');
const crypto = require('crypto');
const {
  DB_FILE,
  TOKEN_TTL_MS,
  STATUS_TTL_MS,
  LEGACY_BOT_USER_ID,
  ADMIN_EMAIL,
  AVATAR_COLORS,
  ensureDirs,
  getSecret
} = require('./config');

const { AI_PROFILES } = require('./ai');
const { MongoAdapter } = require('./mongo');

const SECRET = getSecret();

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPassword(password, salt, expectedHash) {
  if (!salt || !expectedHash) return false;
  try {
    const derived = crypto.scryptSync(String(password), salt, 64);
    const expected = Buffer.from(expectedHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64UrlEncode(input) {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function base64UrlDecode(input) {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

function createToken(userId) {
  const payload = {
    sub: userId,
    exp: Date.now() + TOKEN_TTL_MS,
    iat: Date.now()
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', SECRET)
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SECRET)
    .update(body)
    .digest('base64url');
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(base64UrlDecode(body));
    if (!payload.sub || !payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function pickColor(seed) {
  let hash = 0;
  const str = String(seed || '');
  for (let i = 0; i < str.length; i++) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

function createEmptyDB() {
  return {
    users: [],
    conversations: [],
    messages: [],
    statuses: [],
    calls: [],
    reports: [],
    friendRequests: []
  };
}

function generateChatXId(existingUsers = []) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const used = new Set(existingUsers.map((u) => (u.chatxId || '').toUpperCase()));
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = 'CX-';
    for (let i = 0; i < 6; i++) {
      code += chars[crypto.randomInt(0, chars.length)];
    }
    if (!used.has(code)) return code;
  }
  return `CX-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

class Store {
  constructor() {
    ensureDirs();
    this.mongo = new MongoAdapter();
    this.storageMode = 'json';
    this.db = this._load();
    this._saveTimer = null;
    this._ensureAIUsers();
    this._ensureChatXIds();
    this._cleanupExpiredStatuses();
  }

  async initMongo() {
    const ok = await this.mongo.connect();
    if (!ok) {
      this.storageMode = 'json';
      return false;
    }
    this.storageMode = 'mongodb';
    const loaded = await this.mongo.loadAll();
    if (loaded && loaded.totalDocs > 0) {
      this.db = {
        users: Array.isArray(loaded.data.users) ? loaded.data.users : [],
        conversations: Array.isArray(loaded.data.conversations) ? loaded.data.conversations : [],
        messages: Array.isArray(loaded.data.messages) ? loaded.data.messages : [],
        statuses: Array.isArray(loaded.data.statuses) ? loaded.data.statuses : [],
        calls: Array.isArray(loaded.data.calls) ? loaded.data.calls : [],
        reports: Array.isArray(loaded.data.reports) ? loaded.data.reports : [],
        friendRequests: Array.isArray(loaded.data.friendRequests) ? loaded.data.friendRequests : []
      };
      this._ensureAIUsers();
      this._ensureChatXIds();
      this._cleanupExpiredStatuses();
      console.log(`[mongo] Loaded ${loaded.totalDocs} documents from MongoDB.`);
    } else {
      console.log('[mongo] MongoDB is empty — migrating existing local data to MongoDB...');
      await this.mongo.syncAll(this.db);
      console.log('[mongo] Initial migration complete!');
    }
    return true;
  }

  _load() {
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw);
        return {
          users: Array.isArray(parsed.users) ? parsed.users : [],
          conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
          messages: Array.isArray(parsed.messages) ? parsed.messages : [],
          statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
          calls: Array.isArray(parsed.calls) ? parsed.calls : [],
          reports: Array.isArray(parsed.reports) ? parsed.reports : [],
          friendRequests: Array.isArray(parsed.friendRequests) ? parsed.friendRequests : []
        };
      }
    } catch (err) {
      console.error('[store] Failed to load db.json, starting fresh:', err.message);
    }
    return createEmptyDB();
  }

  saveNow() {
    try {
      const tmp = `${DB_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.db, null, 2), 'utf8');
      fs.renameSync(tmp, DB_FILE);
    } catch (err) {
      console.error('[store] Failed to save db.json:', err.message);
    }
    if (this.mongo && this.mongo.connected) {
      this.mongo.syncAll(this.db);
    }
  }

  scheduleSave() {
    if (this._saveTimer) return;
    this._saveTimer = setTimeout(() => {
      this._saveTimer = null;
      this.saveNow();
    }, 120);
  }

  _ensureAIUsers() {
    let changed = false;

    // Remove legacy single ChatX Assistant bot cleanly
    if (this.db.users.some((u) => u.id === LEGACY_BOT_USER_ID)) {
      this.db.users = this.db.users.filter((u) => u.id !== LEGACY_BOT_USER_ID);
      const legacyConvIds = new Set(
        this.db.conversations
          .filter((c) => c.type === 'direct' && c.members.includes(LEGACY_BOT_USER_ID))
          .map((c) => c.id)
      );
      this.db.conversations = this.db.conversations.filter((c) => !legacyConvIds.has(c.id));
      this.db.messages = this.db.messages.filter((m) => !legacyConvIds.has(m.conversationId) && m.senderId !== LEGACY_BOT_USER_ID);
      this.db.statuses = this.db.statuses.filter((s) => s.userId !== LEGACY_BOT_USER_ID);
      changed = true;
    }

    // Ensure both Girl AI (Ananya) and Boy AI (Aarav) exist
    this._cleanupExpiredStatuses();
    for (const profile of AI_PROFILES) {
      let bot = this.db.users.find((u) => u.id === profile.id);
      if (!bot) {
        const { salt, hash } = hashPassword(crypto.randomBytes(24).toString('hex'));
        bot = {
          id: profile.id,
          name: profile.name,
          email: profile.email,
          about: profile.about,
          avatarColor: profile.avatarColor,
          avatarUrl: profile.avatarUrl,
          isBot: true,
          aiPersona: profile.aiPersona,
          salt,
          passwordHash: hash,
          lastSeen: Date.now(),
          createdAt: Date.now()
        };
        this.db.users.unshift(bot);
        changed = true;
      } else {
        bot.name = profile.name;
        bot.about = profile.about;
        bot.avatarColor = profile.avatarColor;
        bot.aiPersona = profile.aiPersona;
        bot.isBot = true;
      }

      const hasStatus = this.db.statuses.some((s) => s.userId === profile.id);
      if (!hasStatus) {
        this.db.statuses.push({
          id: crypto.randomUUID(),
          userId: profile.id,
          type: 'text',
          text: profile.welcomeStatus,
          bgColor: profile.aiPersona === 'girl'
            ? 'linear-gradient(135deg, #ec4899 0%, #9333ea 100%)'
            : 'linear-gradient(135deg, #2563eb 0%, #0891b2 100%)',
          mediaUrl: '',
          mimeType: '',
          caption: '',
          viewers: [],
          createdAt: Date.now(),
          expiresAt: Date.now() + STATUS_TTL_MS
        });
        changed = true;
      }
    }

    // Ensure every existing human user has welcome chats with both AIs
    const humans = this.db.users.filter((u) => !u.isBot);
    for (const human of humans) {
      if (this._ensureWelcomeChatsForUser(human)) {
        changed = true;
      }
    }

    if (changed) this.saveNow();
  }

  _ensureChatXIds() {
    let changed = false;
    for (const u of this.db.users) {
      if (u.id === 'chatx-ai-girl') {
        if (u.chatxId !== 'CX-ANANYA') { u.chatxId = 'CX-ANANYA'; changed = true; }
      } else if (u.id === 'chatx-ai-boy') {
        if (u.chatxId !== 'CX-AARAV') { u.chatxId = 'CX-AARAV'; changed = true; }
      } else if (!u.chatxId || typeof u.chatxId !== 'string') {
        u.chatxId = generateChatXId(this.db.users);
        changed = true;
      }
    }
    if (changed) this.saveNow();
  }

  _ensureWelcomeChatsForUser(user) {
    let createdAny = false;
    const firstName = String(user.name || 'dost').trim().split(/\s+/)[0] || 'dost';
    for (let i = 0; i < AI_PROFILES.length; i++) {
      const profile = AI_PROFILES[i];
      const existing = this.db.conversations.find(
        (c) =>
          c.type === 'direct' &&
          c.members.length === 2 &&
          c.members.includes(profile.id) &&
          c.members.includes(user.id)
      );
      if (!existing) {
        const now = Date.now() + (AI_PROFILES.length - i);
        const convId = crypto.randomUUID();
        this.db.conversations.push({
          id: convId,
          type: 'direct',
          name: '',
          description: '',
          avatarColor: profile.avatarColor,
          avatarUrl: '',
          members: [profile.id, user.id],
          admins: [],
          pinnedBy: [],
          mutedBy: [],
          createdBy: profile.id,
          createdAt: now,
          updatedAt: now
        });
        this.db.messages.push({
          id: crypto.randomUUID(),
          conversationId: convId,
          senderId: profile.id,
          type: 'text',
          text: profile.welcomeText(firstName),
          mediaUrl: '',
          fileName: '',
          fileSize: 0,
          mimeType: '',
          duration: 0,
          replyToId: null,
          reactions: {},
          deliveredTo: [profile.id, user.id],
          readBy: [profile.id],
          deletedFor: [],
          deletedForAll: false,
          createdAt: now
        });
        createdAny = true;
      }
    }
    return createdAny;
  }

  _cleanupExpiredStatuses() {
    const now = Date.now();
    const before = this.db.statuses.length;
    this.db.statuses = this.db.statuses.filter((s) => s.expiresAt > now);
    if (this.db.statuses.length !== before) {
      this.scheduleSave();
    }
  }

  isAdminUser(user) {
    if (!user || user.isBot) return false;
    if (ADMIN_EMAIL) {
      return (user.email || '').toLowerCase() === ADMIN_EMAIL;
    }
    // If ADMIN_EMAIL is not configured, grant Admin to the first registered human user
    const firstHuman = this.db.users
      .filter((u) => !u.isBot)
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))[0];
    return Boolean(firstHuman && firstHuman.id === user.id);
  }

  sanitizeUser(user, includePrivate = false) {
    if (!user) return null;
    const safe = {
      id: user.id,
      chatxId: user.chatxId || '',
      name: user.name,
      about: user.about || 'Hey there! I am using ChatX.',
      avatarColor: user.avatarColor || pickColor(user.id),
      avatarUrl: user.avatarUrl || '',
      isBot: Boolean(user.isBot),
      aiPersona: user.aiPersona || '',
      isBanned: Boolean(user.isBanned),
      lastSeen: user.lastSeen || user.createdAt || Date.now(),
      createdAt: user.createdAt || Date.now()
    };
    if (includePrivate) {
      safe.email = user.email;
      safe.isAdmin = this.isAdminUser(user);
      safe.banReason = user.banReason || '';
    }
    return safe;
  }

  getUserById(id) {
    return this.db.users.find((u) => u.id === id) || null;
  }

  getUserByEmail(email) {
    const normalized = String(email || '').trim().toLowerCase();
    return this.db.users.find((u) => u.email.toLowerCase() === normalized) || null;
  }

  getUserByChatXId(chatxId) {
    const normalized = String(chatxId || '').trim().toUpperCase().replace(/^CHATX[:/]+/i, '');
    if (!normalized) return null;
    return this.db.users.find((u) => (u.chatxId || '').toUpperCase() === normalized) || null;
  }

  listPublicUsers(excludeId) {
    return this.db.users
      .filter((u) => u.id !== excludeId && !u.isBanned)
      .map((u) => this.sanitizeUser(u));
  }

  // ---------- ADMIN: BAN / DELETE USERS & REPORTS ----------
  setUserBanned(userId, banned, reason = '') {
    const user = this.getUserById(userId);
    if (!user || user.isBot) return null;
    user.isBanned = Boolean(banned);
    user.banReason = user.isBanned ? String(reason || 'Suspended by Admin').trim().slice(0, 200) : '';
    user.bannedAt = user.isBanned ? Date.now() : null;
    this.saveNow();
    return user;
  }

  deleteUserCompletely(userId) {
    const user = this.getUserById(userId);
    if (!user || user.isBot) return null;

    // Remove user
    this.db.users = this.db.users.filter((u) => u.id !== userId);

    // Find & remove direct conversations with this user + their messages
    const directConvIds = new Set(
      this.db.conversations
        .filter((c) => c.type === 'direct' && c.members.includes(userId))
        .map((c) => c.id)
    );
    this.db.conversations = this.db.conversations.filter((c) => !directConvIds.has(c.id));
    this.db.messages = this.db.messages.filter((m) => !directConvIds.has(m.conversationId));

    // Remove user from group conversations
    const affectedGroupIds = [];
    for (const c of this.db.conversations) {
      if (c.type === 'group' && c.members.includes(userId)) {
        c.members = c.members.filter((id) => id !== userId);
        c.admins = (c.admins || []).filter((id) => id !== userId);
        if (c.admins.length === 0 && c.members.length > 0) c.admins.push(c.members[0]);
        affectedGroupIds.push(c.id);
      }
    }

    // Remove statuses, pending requests, block references
    this.db.statuses = this.db.statuses.filter((s) => s.userId !== userId);
    if (Array.isArray(this.db.friendRequests)) {
      this.db.friendRequests = this.db.friendRequests.filter(
        (r) => r.fromUserId !== userId && r.toUserId !== userId
      );
    }
    for (const u of this.db.users) {
      if (Array.isArray(u.blockedUsers)) {
        u.blockedUsers = u.blockedUsers.filter((id) => id !== userId);
      }
    }

    this.saveNow();
    return { deletedUser: user, removedDirectConvIds: Array.from(directConvIds), affectedGroupIds };
  }

  deleteReport(reportId) {
    if (!Array.isArray(this.db.reports)) return false;
    const before = this.db.reports.length;
    this.db.reports = this.db.reports.filter((r) => r.id !== reportId);
    if (this.db.reports.length !== before) {
      this.saveNow();
      return true;
    }
    return false;
  }

  getAdminOverview(onlineUserIds = new Set()) {
    const humans = this.db.users.filter((u) => !u.isBot);
    const reports = (this.db.reports || [])
      .slice()
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
      .map((r) => {
        const reporter = this.getUserById(r.reporterId);
        const target = r.targetUserId ? this.getUserById(r.targetUserId) : null;
        const conv = r.conversationId ? this.getConversationById(r.conversationId) : null;
        return {
          ...r,
          reporterName: reporter ? reporter.name : 'Deleted User',
          reporterChatXId: reporter ? reporter.chatxId : '',
          targetName: target ? target.name : (conv && conv.type === 'group' ? `${conv.name} (Group)` : 'Deleted User'),
          targetChatXId: target ? target.chatxId : '',
          targetBanned: target ? Boolean(target.isBanned) : false
        };
      });

    return {
      storageMode: this.storageMode,
      stats: {
        users: humans.length,
        banned: humans.filter((u) => u.isBanned).length,
        messages: this.db.messages.length,
        groups: this.db.conversations.filter((c) => c.type === 'group').length,
        reports: reports.length
      },
      users: humans.map((u) => ({
        ...this.sanitizeUser(u, true),
        online: onlineUserIds.has(u.id),
        isAdmin: this.isAdminUser(u)
      })),
      reports
    };
  }

  createUser({ name, email, password }) {
    const cleanName = String(name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const { salt, hash } = hashPassword(password);
    const id = crypto.randomUUID();
    const user = {
      id,
      chatxId: generateChatXId(this.db.users),
      name: cleanName,
      email: cleanEmail,
      about: 'Hey there! I am using ChatX.',
      avatarColor: pickColor(cleanEmail),
      avatarUrl: '',
      isBot: false,
      salt,
      passwordHash: hash,
      lastSeen: Date.now(),
      createdAt: Date.now()
    };
    this.db.users.push(user);
    this._ensureWelcomeChatsForUser(user);
    this.saveNow();
    return user;
  }

  updateUser(id, patch) {
    const user = this.getUserById(id);
    if (!user) return null;
    if (typeof patch.name === 'string' && patch.name.trim()) {
      user.name = patch.name.trim().slice(0, 60);
    }
    if (typeof patch.about === 'string') {
      user.about = patch.about.trim().slice(0, 160);
    }
    if (typeof patch.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(patch.avatarColor)) {
      user.avatarColor = patch.avatarColor;
    }
    if (typeof patch.avatarUrl === 'string') {
      user.avatarUrl = patch.avatarUrl;
    }
    if (typeof patch.lastSeen === 'number') {
      user.lastSeen = patch.lastSeen;
    }
    this.scheduleSave();
    return user;
  }

  getConversationById(id) {
    return this.db.conversations.find((c) => c.id === id) || null;
  }

  getDirectConversation(userA, userB) {
    return this.db.conversations.find(
      (c) =>
        c.type === 'direct' &&
        c.members.length === 2 &&
        c.members.includes(userA) &&
        c.members.includes(userB)
    ) || null;
  }

  getOrCreateDirectConversation(userA, userB) {
    let conv = this.getDirectConversation(userA, userB);
    if (!conv) {
      const now = Date.now();
      conv = {
        id: crypto.randomUUID(),
        type: 'direct',
        name: '',
        description: '',
        avatarColor: pickColor(userB),
        avatarUrl: '',
        members: [userA, userB],
        admins: [],
        pinnedBy: [],
        mutedBy: [],
        createdBy: userA,
        createdAt: now,
        updatedAt: now
      };
      this.db.conversations.push(conv);
      this.scheduleSave();
    }
    return conv;
  }

  createGroupConversation({ name, description, members, creatorId, avatarColor, avatarUrl }) {
    const uniqueMembers = Array.from(new Set([creatorId, ...members])).filter((id) =>
      this.db.users.some((u) => u.id === id)
    );
    const now = Date.now();
    const conv = {
      id: crypto.randomUUID(),
      type: 'group',
      name: String(name || 'New Group').trim().slice(0, 60),
      description: String(description || '').trim().slice(0, 220),
      avatarColor: avatarColor || pickColor(name + now),
      avatarUrl: avatarUrl || '',
      members: uniqueMembers,
      admins: [creatorId],
      pinnedBy: [],
      mutedBy: [],
      createdBy: creatorId,
      createdAt: now,
      updatedAt: now
    };
    this.db.conversations.push(conv);

    const creator = this.getUserById(creatorId);
    const sysMsg = this.createMessage({
      conversationId: conv.id,
      senderId: creatorId,
      type: 'system',
      text: `${creator ? creator.name : 'Someone'} created group "${conv.name}"`
    });

    this.saveNow();
    return { conv, sysMsg };
  }

  createMessage({
    conversationId,
    senderId,
    type = 'text',
    text = '',
    mediaUrl = '',
    fileName = '',
    fileSize = 0,
    mimeType = '',
    duration = 0,
    replyToId = null,
    meta = null,
    deliveredTo = null
  }) {
    const now = Date.now();
    const conv = this.getConversationById(conversationId);
    const msg = {
      id: crypto.randomUUID(),
      conversationId,
      senderId,
      type,
      text: String(text || '').slice(0, 4000),
      mediaUrl: mediaUrl || '',
      fileName: fileName ? String(fileName).slice(0, 180) : '',
      fileSize: Number(fileSize) || 0,
      mimeType: mimeType || '',
      duration: Number(duration) || 0,
      replyToId: replyToId || null,
      meta: meta || null,
      reactions: {},
      deliveredTo: Array.isArray(deliveredTo) ? Array.from(new Set([senderId, ...deliveredTo])) : [senderId],
      readBy: [senderId],
      deletedFor: [],
      deletedForAll: false,
      createdAt: now
    };
    this.db.messages.push(msg);
    if (conv) {
      conv.updatedAt = now;
    }
    this.scheduleSave();
    return msg;
  }

  getMessageById(id) {
    return this.db.messages.find((m) => m.id === id) || null;
  }

  getMessagesForConversation(conversationId, userId, limit = 150) {
    const list = this.db.messages
      .filter((m) => m.conversationId === conversationId && !(m.deletedFor || []).includes(userId))
      .sort((a, b) => a.createdAt - b.createdAt);
    return limit > 0 ? list.slice(-limit) : list;
  }

  clearConversationMessages(conversationId, userId) {
    const conv = this.getConversationById(conversationId);
    if (!conv || !conv.members.includes(userId)) return 0;
    let count = 0;
    for (const msg of this.db.messages) {
      if (msg.conversationId !== conversationId) continue;
      if (!Array.isArray(msg.deletedFor)) msg.deletedFor = [];
      if (!msg.deletedFor.includes(userId)) {
        msg.deletedFor.push(userId);
        count++;
      }
    }
    if (count > 0) this.saveNow();
    return count;
  }

  getConversationsForUser(userId, onlineUserIds = new Set()) {
    const convs = this.db.conversations
      .filter((c) => c.members.includes(userId))
      .map((c) => this.serializeConversation(c, userId, onlineUserIds));

    convs.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const aTime = a.lastMessage ? a.lastMessage.createdAt : a.updatedAt;
      const bTime = b.lastMessage ? b.lastMessage.createdAt : b.updatedAt;
      return bTime - aTime;
    });
    return convs;
  }

  serializeConversation(conv, viewerId, onlineUserIds = new Set()) {
    const memberUsers = conv.members
      .map((id) => this.getUserById(id))
      .filter(Boolean)
      .map((u) => ({
        ...this.sanitizeUser(u),
        online: u.isBot || onlineUserIds.has(u.id)
      }));

    const visibleMessages = this.db.messages
      .filter((m) => m.conversationId === conv.id && !(m.deletedFor || []).includes(viewerId))
      .sort((a, b) => a.createdAt - b.createdAt);

    const lastMessage = visibleMessages.length > 0 ? visibleMessages[visibleMessages.length - 1] : null;
    const unreadCount = visibleMessages.filter(
      (m) => m.type !== 'system' && m.senderId !== viewerId && !(m.readBy || []).includes(viewerId)
    ).length;

    let displayName = conv.name;
    let displayAvatarColor = conv.avatarColor;
    let displayAvatarUrl = conv.avatarUrl;
    let otherUser = null;

    if (conv.type === 'direct') {
      const otherId = conv.members.find((id) => id !== viewerId) || viewerId;
      otherUser = memberUsers.find((u) => u.id === otherId) || null;
      if (otherUser) {
        displayName = otherUser.name;
        displayAvatarColor = otherUser.avatarColor;
        displayAvatarUrl = otherUser.avatarUrl;
      }
    }

    return {
      id: conv.id,
      type: conv.type,
      name: displayName,
      description: conv.description || '',
      avatarColor: displayAvatarColor,
      avatarUrl: displayAvatarUrl,
      members: conv.members,
      memberUsers,
      admins: conv.admins || [],
      otherUser,
      isPinned: (conv.pinnedBy || []).includes(viewerId),
      isMuted: (conv.mutedBy || []).includes(viewerId),
      mediaHidden: (conv.mediaHiddenBy || []).includes(viewerId),
      blockedByMe: conv.type === 'direct' && otherUser ? this.isBlocked(viewerId, otherUser.id) : false,
      blockedMe: conv.type === 'direct' && otherUser ? this.isBlocked(otherUser.id, viewerId) : false,
      unreadCount,
      lastMessage,
      createdBy: conv.createdBy,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt
    };
  }

  markMessagesDelivered(recipientId) {
    const updatedByConv = new Map();
    for (const msg of this.db.messages) {
      if (msg.senderId === recipientId) continue;
      const conv = this.getConversationById(msg.conversationId);
      if (!conv || !conv.members.includes(recipientId)) continue;
      if (!Array.isArray(msg.deliveredTo)) msg.deliveredTo = [msg.senderId];
      if (!msg.deliveredTo.includes(recipientId)) {
        msg.deliveredTo.push(recipientId);
        if (!updatedByConv.has(msg.conversationId)) {
          updatedByConv.set(msg.conversationId, []);
        }
        updatedByConv.get(msg.conversationId).push(msg.id);
      }
    }
    if (updatedByConv.size > 0) this.scheduleSave();
    return updatedByConv;
  }

  markConversationRead(conversationId, readerId) {
    const conv = this.getConversationById(conversationId);
    if (!conv || !conv.members.includes(readerId)) return [];
    const updatedIds = [];
    for (const msg of this.db.messages) {
      if (msg.conversationId !== conversationId) continue;
      if (msg.senderId === readerId) continue;
      let changed = false;
      if (!Array.isArray(msg.deliveredTo)) msg.deliveredTo = [msg.senderId];
      if (!msg.deliveredTo.includes(readerId)) {
        msg.deliveredTo.push(readerId);
        changed = true;
      }
      if (!Array.isArray(msg.readBy)) msg.readBy = [msg.senderId];
      if (!msg.readBy.includes(readerId)) {
        msg.readBy.push(readerId);
        changed = true;
      }
      if (changed) updatedIds.push(msg.id);
    }
    if (updatedIds.length > 0) this.scheduleSave();
    return updatedIds;
  }

  createStatus({ userId, type = 'text', text = '', bgColor = '', mediaUrl = '', mimeType = '', caption = '' }) {
    this._cleanupExpiredStatuses();
    const now = Date.now();
    const status = {
      id: crypto.randomUUID(),
      userId,
      type,
      text: String(text || '').slice(0, 700),
      bgColor: bgColor || 'linear-gradient(135deg, #00a884 0%, #064e3b 100%)',
      mediaUrl: mediaUrl || '',
      mimeType: mimeType || '',
      caption: String(caption || '').slice(0, 260),
      viewers: [],
      createdAt: now,
      expiresAt: now + STATUS_TTL_MS
    };
    this.db.statuses.push(status);
    this.scheduleSave();
    return status;
  }

  getActiveStatuses() {
    this._cleanupExpiredStatuses();
    return this.db.statuses
      .slice()
      .sort((a, b) => a.createdAt - b.createdAt);
  }

  recordStatusView(statusId, viewerId) {
    const status = this.db.statuses.find((s) => s.id === statusId);
    if (!status) return null;
    if (status.userId !== viewerId) {
      if (!Array.isArray(status.viewers)) status.viewers = [];
      const existing = status.viewers.find((v) => v.userId === viewerId);
      if (!existing) {
        status.viewers.push({ userId: viewerId, viewedAt: Date.now() });
        this.scheduleSave();
      }
    }
    return status;
  }

  isBlocked(blockerId, targetId) {
    const u = this.getUserById(blockerId);
    return Boolean(u && Array.isArray(u.blockedUsers) && u.blockedUsers.includes(targetId));
  }

  blockUser(blockerId, targetId) {
    const u = this.getUserById(blockerId);
    if (!u) return false;
    if (!Array.isArray(u.blockedUsers)) u.blockedUsers = [];
    if (!u.blockedUsers.includes(targetId)) {
      u.blockedUsers.push(targetId);
      this.scheduleSave();
    }
    return true;
  }

  unblockUser(blockerId, targetId) {
    const u = this.getUserById(blockerId);
    if (!u || !Array.isArray(u.blockedUsers)) return false;
    u.blockedUsers = u.blockedUsers.filter((id) => id !== targetId);
    this.scheduleSave();
    return true;
  }

  getBlockedUsers(userId) {
    const u = this.getUserById(userId);
    if (!u || !Array.isArray(u.blockedUsers)) return [];
    return u.blockedUsers
      .map((id) => this.getUserById(id))
      .filter(Boolean)
      .map((b) => this.sanitizeUser(b));
  }

  // ---------- FRIEND / CHAT REQUESTS ----------
  findPendingRequest(userA, userB) {
    if (!Array.isArray(this.db.friendRequests)) this.db.friendRequests = [];
    return this.db.friendRequests.find(
      (r) =>
        r.status === 'pending' &&
        ((r.fromUserId === userA && r.toUserId === userB) ||
         (r.fromUserId === userB && r.toUserId === userA))
    ) || null;
  }

  getRequestById(id) {
    if (!Array.isArray(this.db.friendRequests)) this.db.friendRequests = [];
    return this.db.friendRequests.find((r) => r.id === id) || null;
  }

  createFriendRequest({ fromUserId, toUserId, message = '' }) {
    if (!Array.isArray(this.db.friendRequests)) this.db.friendRequests = [];
    const now = Date.now();
    const req = {
      id: crypto.randomUUID(),
      fromUserId,
      toUserId,
      status: 'pending',
      message: String(message || '').trim().slice(0, 180),
      createdAt: now,
      updatedAt: now
    };
    this.db.friendRequests.push(req);
    this.saveNow();
    return req;
  }

  respondFriendRequest(requestId, actorId, accept) {
    const req = this.getRequestById(requestId);
    if (!req || req.status !== 'pending' || req.toUserId !== actorId) return null;
    req.status = accept ? 'accepted' : 'declined';
    req.updatedAt = Date.now();
    let conv = null;
    if (accept) {
      conv = this.getOrCreateDirectConversation(req.fromUserId, req.toUserId);
      const fromUser = this.getUserById(req.fromUserId);
      const toUser = this.getUserById(req.toUserId);
      this.createMessage({
        conversationId: conv.id,
        senderId: req.toUserId,
        type: 'system',
        text: `${toUser ? toUser.name : 'User'} accepted ${fromUser ? fromUser.name : 'User'}'s chat request. Say hi! 👋`
      });
    }
    this.saveNow();
    return { request: req, conversation: conv };
  }

  cancelFriendRequest(requestId, actorId) {
    if (!Array.isArray(this.db.friendRequests)) return null;
    const idx = this.db.friendRequests.findIndex(
      (r) => r.id === requestId && r.status === 'pending' && r.fromUserId === actorId
    );
    if (idx === -1) return null;
    const [removed] = this.db.friendRequests.splice(idx, 1);
    this.saveNow();
    return removed;
  }

  getRequestsForUser(userId, onlineUserIds = new Set()) {
    if (!Array.isArray(this.db.friendRequests)) this.db.friendRequests = [];
    const incoming = [];
    const outgoing = [];
    for (const r of this.db.friendRequests) {
      if (r.status !== 'pending') continue;
      if (r.toUserId === userId) {
        const u = this.getUserById(r.fromUserId);
        if (!u) continue;
        incoming.push({
          ...r,
          user: { ...this.sanitizeUser(u), online: u.isBot || onlineUserIds.has(u.id) }
        });
      } else if (r.fromUserId === userId) {
        const u = this.getUserById(r.toUserId);
        if (!u) continue;
        outgoing.push({
          ...r,
          user: { ...this.sanitizeUser(u), online: u.isBot || onlineUserIds.has(u.id) }
        });
      }
    }
    incoming.sort((a, b) => b.createdAt - a.createdAt);
    outgoing.sort((a, b) => b.createdAt - a.createdAt);
    return { incoming, outgoing };
  }

  createReport({ reporterId, targetUserId = null, conversationId = null, reason = 'Spam', details = '' }) {
    const report = {
      id: crypto.randomUUID(),
      reporterId,
      targetUserId: targetUserId || null,
      conversationId: conversationId || null,
      reason: String(reason || 'Other').trim().slice(0, 80),
      details: String(details || '').trim().slice(0, 600),
      createdAt: Date.now()
    };
    if (!Array.isArray(this.db.reports)) this.db.reports = [];
    this.db.reports.push(report);
    this.scheduleSave();
    return report;
  }

  deleteStatus(statusId, userId) {
    const idx = this.db.statuses.findIndex((s) => s.id === statusId && s.userId === userId);
    if (idx === -1) return false;
    this.db.statuses.splice(idx, 1);
    this.scheduleSave();
    return true;
  }

  createCallLog({
    id,
    conversationId,
    initiatorId,
    callType = 'voice',
    isGroup = false,
    participants = [],
    status = 'ended',
    startedAt = Date.now(),
    endedAt = Date.now(),
    duration = 0
  }) {
    const call = {
      id: id || crypto.randomUUID(),
      conversationId,
      initiatorId,
      callType: callType === 'video' ? 'video' : 'voice',
      isGroup: Boolean(isGroup),
      participants: Array.from(new Set(participants)),
      status,
      startedAt,
      endedAt,
      duration: Number(duration) || 0
    };
    this.db.calls.push(call);
    if (this.db.calls.length > 300) {
      this.db.calls = this.db.calls.slice(-300);
    }
    this.scheduleSave();
    return call;
  }

  getCallLogsForUser(userId) {
    return this.db.calls
      .filter((c) => {
        if (c.participants.includes(userId)) return true;
        const conv = this.getConversationById(c.conversationId);
        return conv && conv.members.includes(userId);
      })
      .sort((a, b) => b.startedAt - a.startedAt)
      .slice(0, 80)
      .map((c) => {
        const conv = this.getConversationById(c.conversationId);
        const initiator = this.getUserById(c.initiatorId);
        let peer = null;
        if (conv && conv.type === 'direct') {
          const peerId = conv.members.find((id) => id !== userId) || userId;
          peer = this.sanitizeUser(this.getUserById(peerId));
        }
        return {
          ...c,
          initiator: this.sanitizeUser(initiator),
          conversationName: conv
            ? conv.type === 'group'
              ? conv.name
              : peer
                ? peer.name
                : 'Chat'
            : 'Unknown',
          avatarColor: conv
            ? conv.type === 'group'
              ? conv.avatarColor
              : peer
                ? peer.avatarColor
                : '#00a884'
            : '#00a884',
          avatarUrl: conv
            ? conv.type === 'group'
              ? conv.avatarUrl
              : peer
                ? peer.avatarUrl
                : ''
            : '',
          direction: c.initiatorId === userId ? 'outgoing' : 'incoming'
        };
      });
  }
}

module.exports = {
  Store,
  verifyPassword,
  createToken,
  verifyToken,
  pickColor
};
