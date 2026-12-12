import { Router } from 'express';
import { DOMAINS, getFullState, inferOwned, upsertItem, upsertQueueItem } from '../db.js';

function normalizeImportedItem(domain, raw, idx) {
  const id = raw.id || raw.key || `imp-${domain[0]}-${Date.now()}-${idx}`;
  const format = raw.format || raw.platform || (Array.isArray(raw.platforms) ? raw.platforms[0] : null) || 'Digital';
  const genres = Array.isArray(raw.genres)
    ? raw.genres
    : (typeof raw.genre === 'string' ? raw.genre.split(',').map(s => s.trim()).filter(Boolean) : []);

  const item = {
    id,
    title: String(raw.title || raw.name || 'Untitled').trim(),
    creator: String(raw.creator || raw.artist || raw.author || raw.director || raw.developer || 'Unknown').trim(),
    year: raw.year ? Number(raw.year) : null,
    score: raw.personalRating !== undefined && raw.personalRating !== null
      ? Number(raw.personalRating)
      : (raw.score !== undefined && raw.score !== null ? Number(raw.score) : (raw.rating !== undefined ? Number(raw.rating) : null)),
    format,
    owned: inferOwned(format, raw.owned),
    genres,
    palette: Number.isInteger(raw.palette) ? raw.palette : (idx % 6),
    coverUrl: raw.coverUrl || raw.coverHeader || raw.coverVertical || raw.posterUrl || null,
    lastDate: raw.lastDate || raw.last_date || raw.lastPlayed || null
  };

  if (domain === 'music') {
    item.plays = Number(raw.plays ?? 1);
  } else if (domain === 'watch') {
    const rawType = (raw.mediaType || raw.media_type || raw.type || 'Movie').toLowerCase();
    item.mediaType = rawType === 'show' || rawType === 'tv' || rawType === 'tv show' ? 'TV Show' : 'Movie';

    let watchDates = [];
    if (Array.isArray(raw.watchDates)) {
      watchDates = raw.watchDates;
    } else if (Array.isArray(raw.watches)) {
      watchDates = raw.watches.map(w => (typeof w === 'string' ? w : (w.date || (w.watchedAt ? w.watchedAt.slice(0, 10) : null)))).filter(Boolean);
    }
    item.watchDates = watchDates;
    item.watches = typeof raw.watches === 'number' ? raw.watches : Math.max(watchDates.length, 1);
    if (!item.lastDate && watchDates.length) {
      item.lastDate = watchDates[watchDates.length - 1];
    }
    if (raw.progress) item.progress = raw.progress;
  } else if (domain === 'books') {
    item.pages = Number(raw.pages ?? 256);
    item.reads = Number(raw.reads ?? 1);
    item.readDates = Array.isArray(raw.readDates) ? raw.readDates : (item.lastDate ? [item.lastDate] : []);
  } else if (domain === 'games') {
    item.hours = Number(raw.hours ?? raw.hoursPlayed ?? 0);
    item.status = raw.status || 'Backlog';
    item.purchaseDate = raw.purchaseDate || raw.purchase_date || null;
    item.dlcs = Array.isArray(raw.dlcs) ? raw.dlcs : [];
    item.beats = Array.isArray(raw.beats) ? raw.beats : [];
    if (raw.appid) item.appid = Number(raw.appid);
  }

  return item;
}

/**
 * Convert a `dust-collector-suite-v1` backup payload into normalized { music, watch, books, games }.
 */
function parseSuiteV1Payload(payload) {
  const result = {
    music: { items: [], queue: [] },
    watch: { items: [], queue: [] },
    books: { items: [], queue: [] },
    games: { items: [], queue: [] }
  };

  // 1. Music (aoty + spinlist + dg + overrides + years)
  if (payload.music && typeof payload.music === 'object') {
    const m = payload.music;
    const overrides = m.overrides || {};
    const dg = m.dg || {};
    const years = m.years || {};
    const aoty = Array.isArray(m.aoty) ? m.aoty : [];

    result.music.items = aoty.map((entry, idx) => {
      const key = `${(entry.artist || '').toLowerCase()}::${(entry.title || '').toLowerCase()}`;
      const ov = overrides[key] || {};
      const dgEntry = dg[key] || (ov.dg ? dg[ov.dg] : null);
      const format = dgEntry?.formats?.[0] || 'Digital';
      const yr = entry.year || years[key] || null;
      return {
        id: `m-v1-${idx}-${Buffer.from(key).toString('base64url').slice(0, 10)}`,
        title: entry.title,
        creator: entry.artist || 'Unknown',
        year: yr ? Number(yr) : null,
        score: entry.score ?? null,
        plays: ov.plays ?? 1,
        lastDate: ov.lastDate || null,
        format,
        owned: Boolean(dgEntry) || inferOwned(format),
        genres: [],
        coverUrl: entry.coverUrl || dgEntry?.coverUrl || null,
        palette: idx % 6
      };
    });

    const spinlist = Array.isArray(m.spinlist) ? m.spinlist : [];
    result.music.queue = spinlist.map((q, idx) => ({
      id: `mq-v1-${idx}`,
      title: q.title,
      creator: q.artist || 'Unknown',
      year: q.year || null,
      criticScore: q.criticScore ?? null,
      format: 'Digital',
      note: q.note || '',
      coverUrl: q.coverUrl || null,
      palette: idx % 6
    }));
  }

  // 2. Watch (items object + watchlist array)
  if (payload.watch && typeof payload.watch === 'object') {
    const w = payload.watch;
    const itemsList = Array.isArray(w.items) ? w.items : Object.values(w.items || {});
    result.watch.items = itemsList;
    const watchlist = Array.isArray(w.watchlist) ? w.watchlist : Object.values(w.watchlist || {});
    result.watch.queue = watchlist.map((q, idx) => ({
      id: q.key || q.id || `wq-v1-${idx}`,
      title: q.title,
      creator: q.director || q.creator || 'Unknown',
      year: q.year || null,
      mediaType: q.type === 'show' ? 'TV Show' : 'Movie',
      format: 'Digital',
      note: q.genre || '',
      palette: idx % 6
    }));
  }

  // 3. Books (books object or array)
  if (payload.books && typeof payload.books === 'object') {
    const b = payload.books;
    const bookList = Array.isArray(b.books) ? b.books : Object.values(b.books || {});
    result.books.items = bookList;
    const tbr = Array.isArray(b.queue) ? b.queue : Object.values(b.queue || {});
    result.books.queue = tbr;
  }

  // 4. Games (games object with isDlc / parentKey nesting)
  if (payload.games && typeof payload.games === 'object') {
    const g = payload.games;
    const rawGames = Array.isArray(g.games) ? g.games : Object.values(g.games || {});
    const parents = new Map();
    const dlcs = [];

    for (const entry of rawGames) {
      if (entry.isDlc && entry.parentKey) {
        dlcs.push(entry);
      } else {
        const clone = { ...entry, dlcs: Array.isArray(entry.dlcs) ? [...entry.dlcs] : [] };
        parents.set(entry.key || entry.id, clone);
      }
    }

    for (const dlc of dlcs) {
      const parent = parents.get(dlc.parentKey);
      if (parent) {
        parent.dlcs.push({
          id: dlc.key || dlc.id || `dlc-${Date.now()}`,
          title: dlc.title,
          year: dlc.year || null,
          score: dlc.personalRating ?? dlc.score ?? null,
          status: dlc.status || 'Backlog',
          format: 'DLC'
        });
      }
    }

    result.games.items = Array.from(parents.values());
  }

  return result;
}

export function createBackupRouter(db) {
  const router = Router();

  router.get('/export', (_req, res) => {
    const state = getFullState(db);
    const snapshot = {
      version: 4,
      app: 'Dust Collector',
      exportedAt: new Date().toISOString(),
      domains: state
    };
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="dust-collector-backup-${dateStamp}.json"`);
    res.send(JSON.stringify(snapshot, null, 2));
  });

  router.post('/import', (req, res) => {
    const payload = req.body;
    if (!payload || typeof payload !== 'object') {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }

    const mode = payload.mode === 'replace' ? 'replace' : 'merge';
    const importedCounts = { items: 0, queue: 0 };

    let domainMap = {};
    if (payload.version === 'dust-collector-suite-v1' || (payload.music?.aoty || payload.games?.games || payload.books?.books)) {
      domainMap = parseSuiteV1Payload(payload);
    } else if (payload.domains && typeof payload.domains === 'object') {
      domainMap = payload.domains;
    } else if (DOMAINS.some(d => payload[d] && typeof payload[d] === 'object')) {
      for (const d of DOMAINS) {
        if (payload[d]) domainMap[d] = payload[d];
      }
    } else if (payload.domain && DOMAINS.includes(payload.domain)) {
      domainMap[payload.domain] = { items: payload.items || [], queue: payload.queue || [] };
    } else {
      return res.status(400).json({
        error: 'Unrecognized backup format. Expected unified v4, dust-collector-suite-v1, or legacy single-domain JSON.'
      });
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      if (mode === 'replace') {
        for (const d of Object.keys(domainMap)) {
          if (DOMAINS.includes(d)) {
            db.prepare('DELETE FROM items WHERE domain = ?').run(d);
            db.prepare('DELETE FROM queue_items WHERE domain = ?').run(d);
          }
        }
      }

      for (const domain of DOMAINS) {
        const block = domainMap[domain];
        if (!block) continue;

        const items = Array.isArray(block.items) ? block.items : [];
        items.forEach((raw, idx) => {
          const item = normalizeImportedItem(domain, raw, idx);
          upsertItem(db, domain, item);
          importedCounts.items += 1;
        });

        const queue = Array.isArray(block.queue) ? block.queue : [];
        queue.forEach((raw, idx) => {
          const q = {
            id: raw.id || raw.key || `imp-${domain[0]}q-${Date.now()}-${idx}`,
            title: String(raw.title || 'Untitled').trim(),
            creator: String(raw.creator || raw.artist || raw.director || 'Unknown').trim(),
            year: raw.year ? Number(raw.year) : null,
            criticScore: raw.criticScore ?? null,
            pages: raw.pages ?? null,
            mediaType: raw.mediaType ?? null,
            format: raw.format || 'Digital',
            note: raw.note || '',
            palette: Number.isInteger(raw.palette) ? raw.palette : (idx % 6)
          };
          upsertQueueItem(db, domain, q);
          importedCounts.queue += 1;
        });
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: `Import failed: ${err.message}` });
    }

    res.json({
      ok: true,
      mode,
      imported: importedCounts,
      state: getFullState(db)
    });
  });

  // Domain-specific imports from v3.8.5 (AOTY JSON, Trakt JSON, Goodreads/StoryGraph CSV)
  router.post('/import/aoty', (req, res) => {
    const raw = req.body;
    const list = Array.isArray(raw) ? raw : (Array.isArray(raw?.aoty) ? raw.aoty : []);
    if (!list.length) {
      return res.status(400).json({ error: 'Expected an array of AOTY albums or { aoty: [...] }.' });
    }
    let count = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      list.forEach((entry, idx) => {
        if (!entry.title) return;
        const id = entry.id || `aoty-${Date.now()}-${idx}`;
        upsertItem(db, 'music', normalizeImportedItem('music', { ...entry, id, creator: entry.artist || entry.creator }, idx));
        count += 1;
      });
      if (Array.isArray(raw?.spinlist)) {
        raw.spinlist.forEach((q, idx) => {
          upsertQueueItem(db, 'music', {
            id: q.id || `mq-aoty-${Date.now()}-${idx}`,
            title: q.title,
            creator: q.artist || q.creator || 'Unknown',
            year: q.year || null,
            criticScore: q.criticScore ?? null,
            format: q.format || 'Digital',
            note: q.note || '',
            coverUrl: q.coverUrl || null,
            palette: idx % 6
          });
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: err.message });
    }
    res.json({ ok: true, imported: count, state: getFullState(db) });
  });

  router.post('/import/trakt', (req, res) => {
    const list = Array.isArray(req.body) ? req.body : (Array.isArray(req.body?.items) ? req.body.items : []);
    if (!list.length) {
      return res.status(400).json({ error: 'Expected a Trakt JSON array (history, ratings, or watchlist).' });
    }
    let count = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      list.forEach((entry, idx) => {
        const media = entry.movie || entry.show || entry;
        const type = entry.show ? 'TV Show' : 'Movie';
        const title = media?.title;
        if (!title) return;
        const date = (entry.watched_at || entry.rated_at || entry.listed_at || '').slice(0, 10) || null;
        const score = entry.rating ? Number(entry.rating) * 10 : null;
        const id = entry.id || `trakt-${media.ids?.trakt || idx}-${Date.now()}`;
        if (entry.listed_at && !entry.watched_at && !entry.rated_at) {
          upsertQueueItem(db, 'watch', {
            id,
            title,
            creator: 'Trakt Watchlist',
            year: media.year || null,
            mediaType: type,
            format: 'Digital',
            note: '',
            palette: idx % 6
          });
        } else {
          upsertItem(db, 'watch', normalizeImportedItem('watch', {
            id,
            title,
            creator: 'Trakt',
            year: media.year || null,
            mediaType: type,
            score,
            lastDate: date,
            watchDates: date ? [date] : [],
            watches: 1,
            format: 'Digital'
          }, idx));
        }
        count += 1;
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: err.message });
    }
    res.json({ ok: true, imported: count, state: getFullState(db) });
  });

  router.post('/import/books', (req, res) => {
    const { csv, items } = req.body || {};
    let parsed = Array.isArray(items) ? items : [];
    if (!parsed.length && typeof csv === 'string' && csv.trim()) {
      const lines = csv.split(/\r?\n/).filter(Boolean);
      const parseLine = (line) => {
        const out = [];
        let cur = '';
        let inQ = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"') { inQ = !inQ; }
          else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; }
          else cur += ch;
        }
        out.push(cur.trim());
        return out;
      };
      const headers = parseLine(lines[0]).map(h => h.toLowerCase());
      for (let i = 1; i < lines.length; i++) {
        const cols = parseLine(lines[i]);
        const row = {};
        headers.forEach((h, idx) => { row[h] = cols[idx] || ''; });
        const title = row['title'];
        if (!title) continue;
        const author = row['author'] || row['authors'] || 'Unknown';
        const shelf = (row['exclusive shelf'] || row['read status'] || '').toLowerCase();
        const rawRating = Number(row['my rating'] || row['star rating'] || 0);
        const score = rawRating > 0 ? (rawRating <= 5 ? Math.round(rawRating * 20) : rawRating) : null;
        const dateRead = (row['date read'] || row['last date read'] || '').slice(0, 10) || null;
        const pages = Number(row['number of pages'] || 256) || 256;
        const year = Number(row['original publication year'] || row['year published'] || 0) || null;
        const format = row['binding'] || row['format'] || 'Paperback';
        parsed.push({ title, creator: author, year, pages, score, lastDate: dateRead, format, isQueue: shelf === 'to-read' });
      }
    }

    if (!parsed.length) {
      return res.status(400).json({ error: 'No books found in CSV or JSON payload.' });
    }

    let count = 0;
    db.exec('BEGIN IMMEDIATE');
    try {
      parsed.forEach((b, idx) => {
        const id = `book-imp-${Date.now()}-${idx}`;
        if (b.isQueue) {
          upsertQueueItem(db, 'books', {
            id,
            title: b.title,
            creator: b.creator,
            year: b.year,
            pages: b.pages,
            format: b.format || 'Paperback',
            note: 'Imported from TBR',
            palette: idx % 6
          });
        } else {
          upsertItem(db, 'books', normalizeImportedItem('books', { ...b, id }, idx));
        }
        count += 1;
      });
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      return res.status(500).json({ error: err.message });
    }
    res.json({ ok: true, imported: count, state: getFullState(db) });
  });

  return router;
}
