const { MONGODB_URI, MONGODB_DB_NAME } = require('./config');

const COLLECTIONS = [
  'users',
  'conversations',
  'messages',
  'statuses',
  'calls',
  'reports',
  'friendRequests'
];

class MongoAdapter {
  constructor() {
    this.client = null;
    this.db = null;
    this.connected = false;
    this.syncing = false;
    this.pendingSync = false;
  }

  async connect() {
    if (!MONGODB_URI) {
      return false;
    }
    let MongoClient;
    try {
      ({ MongoClient } = require('mongodb'));
    } catch {
      console.warn('[mongo] "mongodb" package not installed yet. Run "npm install" to enable MongoDB.');
      return false;
    }

    try {
      this.client = new MongoClient(MONGODB_URI, {
        serverSelectionTimeoutMS: 6000
      });
      await this.client.connect();
      this.db = this.client.db(MONGODB_DB_NAME);
      this.connected = true;
      console.log(`[mongo] Connected to MongoDB database "${MONGODB_DB_NAME}"`);
      return true;
    } catch (err) {
      console.error('[mongo] Failed to connect to MongoDB, falling back to local JSON:', err.message);
      this.connected = false;
      this.client = null;
      this.db = null;
      return false;
    }
  }

  async loadAll() {
    if (!this.connected || !this.db) return null;
    const out = {};
    let totalDocs = 0;
    for (const colName of COLLECTIONS) {
      const docs = await this.db.collection(colName).find({}).toArray();
      out[colName] = docs.map((d) => {
        const copy = { ...d };
        delete copy._id;
        return copy;
      });
      totalDocs += docs.length;
    }
    return { data: out, totalDocs };
  }

  async syncAll(dbState) {
    if (!this.connected || !this.db) return;
    if (this.syncing) {
      this.pendingSync = true;
      return;
    }
    this.syncing = true;
    try {
      for (const colName of COLLECTIONS) {
        const list = Array.isArray(dbState[colName]) ? dbState[colName] : [];
        const col = this.db.collection(colName);
        if (list.length === 0) {
          await col.deleteMany({});
          continue;
        }
        const ids = list.map((item) => item.id).filter(Boolean);
        const ops = list
          .filter((item) => item && item.id)
          .map((item) => ({
            replaceOne: {
              filter: { _id: item.id },
              replacement: { ...item, _id: item.id },
              upsert: true
            }
          }));
        if (ops.length > 0) {
          await col.bulkWrite(ops, { ordered: false });
        }
        await col.deleteMany({ _id: { $nin: ids } });
      }
    } catch (err) {
      console.error('[mongo] Sync failed:', err.message);
    } finally {
      this.syncing = false;
      if (this.pendingSync) {
        this.pendingSync = false;
        this.syncAll(dbState);
      }
    }
  }

  async close() {
    if (this.client) {
      try { await this.client.close(); } catch {}
      this.client = null;
      this.db = null;
      this.connected = false;
    }
  }
}

module.exports = { MongoAdapter, COLLECTIONS };
