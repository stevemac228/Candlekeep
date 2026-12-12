import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SEED_DATA } from './seed.js';

export const DOMAINS = ['music', 'watch', 'books', 'games'];

const PHYSICAL_FORMATS = new Set([
  'Vinyl',
  'CD',
  '4K UHD',
  'Blu-ray',
  'Hardcover',
  'Paperback',
  'PS5 / Physical',
  'Switch Physical'
]);

export function inferOwned(format, explicitOwned) {
  if (typeof explicitOwned === 'boolean') return explicitOwned;
  return PHYSICAL_FORMATS.has(format);
}

export function initDatabase(dbPath) {
  const resolved = path.resolve(dbPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY,
      domain TEXT NOT NULL CHECK(domain IN ('music', 'watch', 'books', 'games')),
      title TEXT NOT NULL,
      creator TEXT NOT NULL,
      year INTEGER,
      score REAL,
      format TEXT,
      owned INTEGER NOT NULL DEFAULT 0,
      genres TEXT NOT NULL DEFAULT '[]',
      palette INTEGER NOT NULL DEFAULT 0,
      last_date TEXT,
      plays INTEGER DEFAULT 0,
      watches INTEGER DEFAULT 0,
      watch_dates TEXT DEFAULT '[]',
      media_type TEXT,
      progress TEXT,
      reads INTEGER DEFAULT 0,
      read_dates TEXT DEFAULT '[]',
      pages INTEGER,
      hours REAL DEFAULT 0,
      status TEXT,
      purchase_date TEXT,
      dlcs TEXT DEFAULT '[]',
      beats TEXT DEFAULT '[]',
      appid INTEGER,
      cover_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_items_domain ON items(domain);

    CREATE TABLE IF NOT EXISTS queue_items (
      id TEXT PRIMARY KEY,
      domain TEXT NOT NULL CHECK(domain IN ('music', 'watch', 'books', 'games')),
      title TEXT NOT NULL,
      creator TEXT NOT NULL,
      year INTEGER,
      critic_score REAL,
      pages INTEGER,
      media_type TEXT,
      format TEXT,
      note TEXT,
      cover_url TEXT,
      palette INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_queue_domain ON queue_items(domain);
  `);

  // Safe migrations for existing SQLite databases
  const itemCols = new Set(db.prepare('PRAGMA table_info(items)').all().map(c => c.name));
  if (!itemCols.has('beats')) db.exec("ALTER TABLE items ADD COLUMN beats TEXT DEFAULT '[]'");
  if (!itemCols.has('appid')) db.exec('ALTER TABLE items ADD COLUMN appid INTEGER');
  if (!itemCols.has('cover_url')) db.exec('ALTER TABLE items ADD COLUMN cover_url TEXT');

  const qCols = new Set(db.prepare('PRAGMA table_info(queue_items)').all().map(c => c.name));
  if (!qCols.has('cover_url')) db.exec('ALTER TABLE queue_items ADD COLUMN cover_url TEXT');

  return db;
}

function safeJsonParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

export function rowToItem(row) {
  const base = {
    id: row.id,
    title: row.title,
    creator: row.creator,
    year: row.year,
    score: row.score,
    format: row.format,
    owned: Boolean(row.owned),
    genres: safeJsonParse(row.genres, []),
    palette: row.palette ?? 0,
    coverUrl: row.cover_url || null,
    lastDate: row.last_date || null
  };

  if (row.domain === 'music') {
    base.plays = row.plays ?? 0;
  } else if (row.domain === 'watch') {
    base.mediaType = row.media_type || 'Movie';
    base.watches = row.watches ?? 0;
    base.watchDates = safeJsonParse(row.watch_dates, []);
    if (row.progress) base.progress = row.progress;
  } else if (row.domain === 'books') {
    base.pages = row.pages ?? 256;
    base.reads = row.reads ?? 0;
    base.readDates = safeJsonParse(row.read_dates, []);
  } else if (row.domain === 'games') {
    base.hours = row.hours ?? 0;
    base.status = row.status || 'Backlog';
    base.purchaseDate = row.purchase_date || null;
    base.dlcs = safeJsonParse(row.dlcs, []);
    base.beats = safeJsonParse(row.beats, []);
    if (row.appid) base.appid = row.appid;
  }

  return base;
}

export function rowToQueue(row) {
  const q = {
    id: row.id,
    title: row.title,
    creator: row.creator,
    year: row.year,
    format: row.format,
    note: row.note || '',
    palette: row.palette ?? 0
  };
  if (row.critic_score !== null && row.critic_score !== undefined) q.criticScore = row.critic_score;
  if (row.pages !== null && row.pages !== undefined) q.pages = row.pages;
  if (row.media_type) q.mediaType = row.media_type;
  if (row.cover_url) q.coverUrl = row.cover_url;
  return q;
}

export function upsertItem(db, domain, item) {
  const stmt = db.prepare(`
    INSERT INTO items (
      id, domain, title, creator, year, score, format, owned, genres, palette, cover_url, last_date,
      plays, watches, watch_dates, media_type, progress,
      reads, read_dates, pages,
      hours, status, purchase_date, dlcs, beats, appid, updated_at
    ) VALUES (
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?,
      ?, ?, ?,
      ?, ?, ?, ?, ?, ?, datetime('now')
    )
    ON CONFLICT(id) DO UPDATE SET
      domain = excluded.domain,
      title = excluded.title,
      creator = excluded.creator,
      year = excluded.year,
      score = excluded.score,
      format = excluded.format,
      owned = excluded.owned,
      genres = excluded.genres,
      palette = excluded.palette,
      cover_url = excluded.cover_url,
      last_date = excluded.last_date,
      plays = excluded.plays,
      watches = excluded.watches,
      watch_dates = excluded.watch_dates,
      media_type = excluded.media_type,
      progress = excluded.progress,
      reads = excluded.reads,
      read_dates = excluded.read_dates,
      pages = excluded.pages,
      hours = excluded.hours,
      status = excluded.status,
      purchase_date = excluded.purchase_date,
      dlcs = excluded.dlcs,
      beats = excluded.beats,
      appid = excluded.appid,
      updated_at = datetime('now')
  `);

  const owned = inferOwned(item.format, item.owned) ? 1 : 0;
  stmt.run(
    item.id,
    domain,
    item.title,
    item.creator || 'Unknown',
    item.year ?? null,
    item.score ?? null,
    item.format || 'Digital',
    owned,
    JSON.stringify(Array.isArray(item.genres) ? item.genres : []),
    item.palette ?? 0,
    item.coverUrl ?? null,
    item.lastDate ?? null,
    item.plays ?? 0,
    item.watches ?? 0,
    JSON.stringify(Array.isArray(item.watchDates) ? item.watchDates : []),
    item.mediaType ?? (domain === 'watch' ? 'Movie' : null),
    item.progress ?? null,
    item.reads ?? 0,
    JSON.stringify(Array.isArray(item.readDates) ? item.readDates : []),
    item.pages ?? null,
    item.hours ?? 0,
    item.status ?? (domain === 'games' ? 'Backlog' : null),
    item.purchaseDate ?? null,
    JSON.stringify(Array.isArray(item.dlcs) ? item.dlcs : []),
    JSON.stringify(Array.isArray(item.beats) ? item.beats : []),
    item.appid ?? null
  );
}

export function upsertQueueItem(db, domain, q) {
  const stmt = db.prepare(`
    INSERT INTO queue_items (
      id, domain, title, creator, year, critic_score, pages, media_type, format, note, cover_url, palette
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      domain = excluded.domain,
      title = excluded.title,
      creator = excluded.creator,
      year = excluded.year,
      critic_score = excluded.critic_score,
      pages = excluded.pages,
      media_type = excluded.media_type,
      format = excluded.format,
      note = excluded.note,
      cover_url = excluded.cover_url,
      palette = excluded.palette
  `);

  stmt.run(
    q.id,
    domain,
    q.title,
    q.creator || 'Unknown',
    q.year ?? null,
    q.criticScore ?? null,
    q.pages ?? null,
    q.mediaType ?? null,
    q.format || 'Digital',
    q.note || '',
    q.coverUrl ?? null,
    q.palette ?? 0
  );
}

export function seedIfEmpty(db) {
  const itemCount = db.prepare('SELECT COUNT(*) AS c FROM items').get().c;
  const queueCount = db.prepare('SELECT COUNT(*) AS c FROM queue_items').get().c;
  if (itemCount > 0 || queueCount > 0) return false;

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const domain of DOMAINS) {
      for (const item of SEED_DATA[domain].items) {
        upsertItem(db, domain, item);
      }
      for (const q of SEED_DATA[domain].queue) {
        upsertQueueItem(db, domain, q);
      }
    }
    db.exec('COMMIT');
    return true;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getFullState(db) {
  const state = {
    music: { items: [], queue: [] },
    watch: { items: [], queue: [] },
    books: { items: [], queue: [] },
    games: { items: [], queue: [] }
  };

  const itemRows = db.prepare('SELECT * FROM items ORDER BY rowid DESC').all();
  for (const row of itemRows) {
    if (state[row.domain]) {
      state[row.domain].items.push(rowToItem(row));
    }
  }

  const queueRows = db.prepare('SELECT * FROM queue_items ORDER BY rowid ASC').all();
  for (const row of queueRows) {
    if (state[row.domain]) {
      state[row.domain].queue.push(rowToQueue(row));
    }
  }

  return state;
}
