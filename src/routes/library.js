import { Router } from 'express';
import { DOMAINS, getFullState, inferOwned, rowToItem, rowToQueue, upsertItem, upsertQueueItem } from '../db.js';

function validateDomain(req, res, next) {
  const { domain } = req.params;
  if (!DOMAINS.includes(domain)) {
    return res.status(400).json({ error: `Invalid domain "${domain}". Expected one of: ${DOMAINS.join(', ')}` });
  }
  next();
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

export function createLibraryRouter(db) {
  const router = Router();

  router.get('/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      res.json({ ok: true, db: 'sqlite', timestamp: new Date().toISOString() });
    } catch (err) {
      res.status(500).json({ ok: false, error: err.message });
    }
  });

  router.get('/state', (_req, res) => {
    res.json(getFullState(db));
  });

  router.get('/:domain/items', validateDomain, (req, res) => {
    const rows = db.prepare('SELECT * FROM items WHERE domain = ? ORDER BY rowid DESC').all(req.params.domain);
    res.json({ items: rows.map(rowToItem) });
  });

  router.post('/:domain/items', validateDomain, (req, res) => {
    const { domain } = req.params;
    const body = req.body || {};
    if (!body.title || typeof body.title !== 'string') {
      return res.status(400).json({ error: 'Title is required.' });
    }

    const id = body.id || `${domain[0]}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const format = body.format || 'Digital';
    const hasScore = body.score !== undefined && body.score !== null && body.score !== '';
    const item = {
      id,
      title: body.title.trim(),
      creator: (body.creator || 'Unknown').trim(),
      year: body.year ? Number(body.year) : null,
      score: hasScore ? Math.min(100, Math.max(0, Number(body.score))) : null,
      format,
      owned: inferOwned(format, body.owned),
      genres: Array.isArray(body.genres) ? body.genres : [],
      coverUrl: body.coverUrl || null,
      palette: Number.isInteger(body.palette) ? body.palette : Math.floor(Math.random() * 6),
      lastDate: body.lastDate || null
    };

    if (domain === 'music') item.plays = Number(body.plays ?? 1);
    if (domain === 'watch') {
      item.mediaType = body.mediaType || 'Movie';
      item.watches = Number(body.watches ?? 1);
      item.watchDates = Array.isArray(body.watchDates) ? body.watchDates : (item.lastDate ? [item.lastDate] : []);
      if (body.progress) item.progress = body.progress;
    }
    if (domain === 'books') {
      item.pages = Number(body.pages ?? 256);
      item.reads = Number(body.reads ?? 1);
      item.readDates = Array.isArray(body.readDates) ? body.readDates : (item.lastDate ? [item.lastDate] : []);
    }
    if (domain === 'games') {
      item.hours = Number(body.hours ?? 0);
      item.status = body.status || 'Backlog';
      item.purchaseDate = body.purchaseDate || todayIso();
      item.lastDate = body.lastDate ?? null;
      item.dlcs = Array.isArray(body.dlcs) ? body.dlcs : [];
    }

    upsertItem(db, domain, item);
    const saved = db.prepare('SELECT * FROM items WHERE id = ? AND domain = ?').get(id, domain);
    res.status(201).json({ item: rowToItem(saved) });
  });

  router.patch('/:domain/items/:id', validateDomain, (req, res) => {
    const { domain, id } = req.params;
    const existingRow = db.prepare('SELECT * FROM items WHERE id = ? AND domain = ?').get(id, domain);
    if (!existingRow) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const existing = rowToItem(existingRow);
    const body = req.body || {};
    const format = body.format ?? existing.format;

    const updated = {
      ...existing,
      ...body,
      id,
      format,
      owned: body.format !== undefined ? inferOwned(format, body.owned) : (body.owned ?? existing.owned)
    };

    if (body.score === null || body.score === '') {
      updated.score = null;
    } else if (updated.score !== undefined && updated.score !== null) {
      updated.score = Math.min(100, Math.max(0, Number(updated.score)));
    }

    upsertItem(db, domain, updated);
    const saved = db.prepare('SELECT * FROM items WHERE id = ? AND domain = ?').get(id, domain);
    res.json({ item: rowToItem(saved) });
  });

  router.post('/:domain/items/:id/log', validateDomain, (req, res) => {
    const { domain, id } = req.params;
    const existingRow = db.prepare('SELECT * FROM items WHERE id = ? AND domain = ?').get(id, domain);
    if (!existingRow) {
      return res.status(404).json({ error: 'Item not found.' });
    }

    const item = rowToItem(existingRow);
    const dateStr = (req.body && req.body.date) || todayIso();

    if (domain === 'music') {
      item.plays = (item.plays || 0) + 1;
      item.lastDate = dateStr;
    } else if (domain === 'watch') {
      item.watches = (item.watches || 0) + 1;
      item.lastDate = dateStr;
      item.watchDates = [...(item.watchDates || []), dateStr];
    } else if (domain === 'books') {
      item.reads = (item.reads || 0) + 1;
      item.lastDate = dateStr;
      item.readDates = [...(item.readDates || []), dateStr];
    } else if (domain === 'games') {
      const addHours = req.body && typeof req.body.hours === 'number' ? req.body.hours : 1;
      item.hours = +((item.hours || 0) + addHours).toFixed(1);
      if (item.status === 'Backlog') item.status = 'Playing';
      item.lastDate = dateStr;
    }

    upsertItem(db, domain, item);
    const saved = db.prepare('SELECT * FROM items WHERE id = ? AND domain = ?').get(id, domain);
    res.json({ item: rowToItem(saved) });
  });

  router.delete('/:domain/items/:id', validateDomain, (req, res) => {
    const { domain, id } = req.params;
    const result = db.prepare('DELETE FROM items WHERE id = ? AND domain = ?').run(id, domain);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Item not found.' });
    }
    res.json({ deleted: true, id });
  });

  router.get('/:domain/queue', validateDomain, (req, res) => {
    const rows = db.prepare('SELECT * FROM queue_items WHERE domain = ? ORDER BY rowid ASC').all(req.params.domain);
    res.json({ queue: rows.map(rowToQueue) });
  });

  router.post('/:domain/queue', validateDomain, (req, res) => {
    const { domain } = req.params;
    const body = req.body || {};
    if (!body.title) {
      return res.status(400).json({ error: 'Title is required.' });
    }
    const q = {
      id: body.id || `${domain[0]}q-${Date.now()}`,
      title: body.title.trim(),
      creator: (body.creator || 'Unknown').trim(),
      year: body.year ? Number(body.year) : null,
      criticScore: body.criticScore ? Number(body.criticScore) : null,
      pages: body.pages ? Number(body.pages) : null,
      mediaType: body.mediaType || null,
      format: body.format || 'Digital',
      note: body.note || '',
      palette: Number.isInteger(body.palette) ? body.palette : Math.floor(Math.random() * 6)
    };
    upsertQueueItem(db, domain, q);
    const saved = db.prepare('SELECT * FROM queue_items WHERE id = ? AND domain = ?').get(q.id, domain);
    res.status(201).json({ queueItem: rowToQueue(saved) });
  });

  router.post('/:domain/queue/:id/promote', validateDomain, (req, res) => {
    const { domain, id } = req.params;
    const qRow = db.prepare('SELECT * FROM queue_items WHERE id = ? AND domain = ?').get(id, domain);
    if (!qRow) {
      return res.status(404).json({ error: 'Queue item not found.' });
    }

    const q = rowToQueue(qRow);
    const dateStr = (req.body && req.body.date) || todayIso();
    const newId = `promoted-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

    const newEntry = {
      id: newId,
      title: q.title,
      creator: q.creator,
      year: q.year,
      score: q.criticScore || 90,
      lastDate: dateStr,
      format: q.format,
      owned: inferOwned(q.format),
      genres: ['Curated Pick'],
      palette: q.palette ?? 0
    };

    if (domain === 'music') newEntry.plays = 1;
    if (domain === 'watch') {
      newEntry.mediaType = q.mediaType || 'Movie';
      newEntry.watches = 1;
      newEntry.watchDates = [dateStr];
    }
    if (domain === 'books') {
      newEntry.pages = q.pages || 320;
      newEntry.reads = 1;
      newEntry.readDates = [dateStr];
    }
    if (domain === 'games') {
      newEntry.hours = 1.5;
      newEntry.status = 'Playing';
      newEntry.purchaseDate = dateStr;
      newEntry.dlcs = [];
    }

    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare('DELETE FROM queue_items WHERE id = ? AND domain = ?').run(id, domain);
      upsertItem(db, domain, newEntry);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    const saved = db.prepare('SELECT * FROM items WHERE id = ? AND domain = ?').get(newId, domain);
    res.status(201).json({ promotedItem: rowToItem(saved), removedQueueId: id });
  });

  router.delete('/:domain/queue/:id', validateDomain, (req, res) => {
    const { domain, id } = req.params;
    const result = db.prepare('DELETE FROM queue_items WHERE id = ? AND domain = ?').run(id, domain);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Queue item not found.' });
    }
    res.json({ deleted: true, id });
  });

  return router;
}
