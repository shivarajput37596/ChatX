const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const ENV_FILE = path.join(ROOT_DIR, '.env');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const UPLOAD_DIR = path.join(ROOT_DIR, 'uploads');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const SECRET_FILE = path.join(DATA_DIR, '.secret');

// Lightweight zero-dependency .env loader
function loadEnvFile() {
  if (!fs.existsSync(ENV_FILE)) return;
  try {
    const content = fs.readFileSync(ENV_FILE, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && typeof process.env[key] === 'undefined') {
        process.env[key] = val;
      }
    }
  } catch (err) {
    console.warn('[config] Failed to read .env:', err.message);
  }
}

loadEnvFile();

function ensureDirs() {
  for (const dir of [DATA_DIR, UPLOAD_DIR]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }
}

function getSecret() {
  if (process.env.CHATX_SECRET && process.env.CHATX_SECRET.length >= 16) {
    return process.env.CHATX_SECRET;
  }
  ensureDirs();
  if (fs.existsSync(SECRET_FILE)) {
    const existing = fs.readFileSync(SECRET_FILE, 'utf8').trim();
    if (existing.length >= 32) return existing;
  }
  const generated = crypto.randomBytes(48).toString('hex');
  fs.writeFileSync(SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

const PORT = Number(process.env.PORT) || 3000;
const MONGODB_URI = (process.env.MONGODB_URI || '').trim();
const MONGODB_DB_NAME = (process.env.MONGODB_DB_NAME || 'chatx').trim();
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const STATUS_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const LEGACY_BOT_USER_ID = 'chatx-assistant-bot';

const AVATAR_COLORS = [
  '#00a884', '#2563eb', '#7c3aed', '#db2777', '#ea580c',
  '#0891b2', '#65a30d', '#dc2626', '#4f46e5', '#0d9488'
];

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  UPLOAD_DIR,
  PUBLIC_DIR,
  DB_FILE,
  PORT,
  MONGODB_URI,
  MONGODB_DB_NAME,
  ADMIN_EMAIL,
  MAX_UPLOAD_BYTES,
  TOKEN_TTL_MS,
  STATUS_TTL_MS,
  LEGACY_BOT_USER_ID,
  AVATAR_COLORS,
  ensureDirs,
  getSecret
};
