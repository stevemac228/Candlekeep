import { Router } from 'express';
import { DOMAINS, getFullState, inferOwned, upsertItem } from '../db.js';

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Upstream HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

let steamCache = { key: null, fetchedAt: 0, games: [] };

async function getSteamOwnedGames(apiKey, steamId) {
  const cacheKey = `${apiKey}:${steamId}`;
  if (steamCache.key === cacheKey && Date.now() - steamCache.fetchedAt < 5 * 60 * 1000) {
    return steamCache.games;
  }
  const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/?key=${encodeURIComponent(apiKey)}&steamid=${encodeURIComponent(steamId)}&include_appinfo=1&include_played_free_games=1&format=json`;
  const data = await fetchJsonWithTimeout(url);
  const games = data?.response?.games || [];
  steamCache = { key: cacheKey, fetchedAt: Date.now(), games };
  return games;
}

async function fetchSteamAppDetails(appid) {
  try {
    const data = await fetchJsonWithTimeout(`https://store.steampowered.com/api/appdetails?appids=${appid}`);
    const entry = data?.[String(appid)];
    if (!entry?.success || !entry.data) return null;
    const d = entry.data;
    const yearMatch = (d.release_date?.date || '').match(/\b(19|20)\d{2}\b/);
    return {
      creator: d.developers?.[0] || d.publishers?.[0] || null,
      year: yearMatch ? Number(yearMatch[0]) : null,
      score: d.metacritic?.score || null,
      coverUrl: d.header_image || `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
      genres: (d.genres || []).slice(0, 3).map(g => g.description)
    };
  } catch {
    return null;
  }
}

async function lookupMusic(q) {
  const url = `https://musicbrainz.org/ws/2/release-group?query=${encodeURIComponent(q)}&fmt=json&limit=5`;
  const data = await fetchJsonWithTimeout(url, {
    'User-Agent': 'DustCollector/4.0 (self-hosted-media-tracker)'
  });
  return (data['release-groups'] || []).map(rg => ({
    title: rg.title,
    creator: rg['artist-credit']?.[0]?.name || 'Unknown Artist',
    year: rg['first-release-date'] ? Number(rg['first-release-date'].slice(0, 4)) : null,
    format: 'Digital',
    coverUrl: rg.id ? `https://coverartarchive.org/release-group/${rg.id}/front-250` : null,
    genres: (rg.tags || []).slice(0, 3).map(t => t.name),
    source: 'MusicBrainz'
  }));
}

async function lookupBooks(q) {
  const url = `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&limit=5`;
  const data = await fetchJsonWithTimeout(url);
  return (data.docs || []).slice(0, 5).map(doc => ({
    title: doc.title,
    creator: doc.author_name?.[0] || 'Unknown Author',
    year: doc.first_publish_year || null,
    pages: doc.number_of_pages_median || 256,
    format: 'Paperback',
    coverUrl: doc.cover_i ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg` : null,
    genres: (doc.subject || []).slice(0, 3),
    source: 'Open Library'
  }));
}

async function lookupWatch(q) {
  const tmdbKey = process.env.TMDB_API_KEY;
  if (tmdbKey) {
    const url = `https://api.themoviedb.org/3/search/multi?api_key=${encodeURIComponent(tmdbKey)}&query=${encodeURIComponent(q)}`;
    const data = await fetchJsonWithTimeout(url);
    return (data.results || [])
      .filter(r => r.media_type === 'movie' || r.media_type === 'tv')
      .slice(0, 5)
      .map(r => ({
        title: r.title || r.name,
        creator: r.media_type === 'tv' ? 'TV Series' : 'Film',
        mediaType: r.media_type === 'tv' ? 'TV Show' : 'Movie',
        year: (r.release_date || r.first_air_date || '').slice(0, 4) ? Number((r.release_date || r.first_air_date).slice(0, 4)) : null,
        format: 'Digital',
        coverUrl: r.poster_path ? `https://image.tmdb.org/t/p/w342${r.poster_path}` : null,
        genres: [],
        source: 'TMDB'
      }));
  }

  try {
    const url = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(q)}&limit=5`;
    const data = await fetchJsonWithTimeout(url);
    return (data.data || []).map(a => ({
      title: a.title_english || a.title,
      creator: a.studios?.[0]?.name || 'Studio',
      mediaType: a.type === 'Movie' ? 'Movie' : 'TV Show',
      year: a.year || null,
      format: 'Digital',
      coverUrl: a.images?.jpg?.image_url || null,
      genres: (a.genres || []).slice(0, 3).map(g => g.name),
      source: 'Jikan (set TMDB_API_KEY in .env for live-action)'
    }));
  } catch {
    return [];
  }
}

async function lookupGames(q) {
  const steamKey = process.env.STEAM_API_KEY;
  const steamId = process.env.STEAM_ID;
  const rawgKey = process.env.RAWG_API_KEY;
  let hint = null;

  let steamMatch = null;
  if (steamKey && steamId) {
    try {
      const owned = await getSteamOwnedGames(steamKey, steamId);
      const qLower = q.toLowerCase();
      steamMatch =
        owned.find(g => String(g.appid) === q || (g.name || '').toLowerCase() === qLower) ||
        owned.find(g => (g.name || '').toLowerCase().includes(qLower));
    } catch (err) {
      hint = `Steam library lookup failed: ${err.message}`;
    }
  } else if (steamKey && !steamId) {
    hint = 'Set STEAM_ID=<your 17-digit SteamID64> in .env to pull your Steam playtime.';
  }

  if (steamMatch) {
    const hours = +((steamMatch.playtime_forever || 0) / 60).toFixed(1);
    const lastDate = steamMatch.rtime_last_played
      ? new Date(steamMatch.rtime_last_played * 1000).toISOString().slice(0, 10)
      : null;
    const details = await fetchSteamAppDetails(steamMatch.appid);
    return {
      hint,
      results: [{
        title: steamMatch.name,
        creator: details?.creator || 'Steam',
        year: details?.year || null,
        score: null,
        format: 'Steam',
        hours,
        lastDate,
        status: hours > 0 ? 'Playing' : 'Backlog',
        coverUrl: details?.coverUrl || `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${steamMatch.appid}/header.jpg`,
        genres: details?.genres?.length ? details.genres : ['PC'],
        source: `Steam Library (${hours}h)`
      }]
    };
  }

  if (rawgKey) {
    const url = `https://api.rawg.io/api/games?key=${encodeURIComponent(rawgKey)}&search=${encodeURIComponent(q)}&page_size=5`;
    const data = await fetchJsonWithTimeout(url);
    return {
      hint,
      results: (data.results || []).map(g => ({
        title: g.name,
        creator: 'Studio',
        year: g.released ? Number(g.released.slice(0, 4)) : null,
        score: null,
        format: 'Steam',
        coverUrl: g.background_image || null,
        genres: (g.genres || []).slice(0, 3).map(x => x.name),
        source: 'RAWG'
      }))
    };
  }

  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(q)}&l=english&cc=US`;
  const data = await fetchJsonWithTimeout(url);
  const first = data.items?.[0];
  const details = first ? await fetchSteamAppDetails(first.id) : null;

  return {
    hint,
    results: (data.items || []).slice(0, 5).map((g, idx) => ({
      title: g.name,
      creator: (idx === 0 && details?.creator) || 'Steam Release',
      year: (idx === 0 && details?.year) || null,
      score: null,
      format: 'Steam',
      coverUrl: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${g.id}/header.jpg`,
      genres: (idx === 0 && details?.genres?.length) ? details.genres : ['PC'],
      source: 'Steam Store'
    }))
  };
}

export function createLookupRouter(db) {
  const router = Router();

  // Sync owned Steam games using STEAM_API_KEY + STEAM_ID (imports new + updates playtime + enriches missing details)
  router.post('/games/sync-steam', async (req, res) => {
    const steamKey = process.env.STEAM_API_KEY;
    const steamId = req.body?.steamId || process.env.STEAM_ID;
    if (!steamKey) {
      return res.status(400).json({ error: 'STEAM_API_KEY is not configured in .env.' });
    }
    if (!steamId) {
      return res.status(400).json({ error: 'STEAM_ID (17-digit SteamID64) is required in .env.' });
    }

    try {
      steamCache.fetchedAt = 0;
      const owned = await getSteamOwnedGames(steamKey, steamId);
      const existingRows = db.prepare("SELECT * FROM items WHERE domain = 'games'").all();
      const byTitle = new Map();
      const byAppid = new Map();
      for (const r of existingRows) {
        byTitle.set(r.title.toLowerCase(), r);
        if (r.appid) byAppid.set(Number(r.appid), r);
      }

      const importNew = req.body?.importNew !== false;
      let updated = 0;
      let imported = 0;
      let detailsFetched = 0;

      // Collect items needing store details (limit to 15 per sync to respect Steam rate limits)
      const toEnrich = [];

      db.exec('BEGIN IMMEDIATE');
      try {
        for (const sg of owned) {
          const existing = byAppid.get(Number(sg.appid)) || byTitle.get((sg.name || '').toLowerCase());
          const hours = +((sg.playtime_forever || 0) / 60).toFixed(1);
          const lastDate = sg.rtime_last_played
            ? new Date(sg.rtime_last_played * 1000).toISOString().slice(0, 10)
            : (existing?.last_date || null);
          const coverUrl = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${sg.appid}/header.jpg`;

          if (existing) {
            const status = existing.status === 'Backlog' && hours > 0 ? 'Playing' : existing.status;
            upsertItem(db, 'games', {
              id: existing.id,
              title: existing.title,
              creator: existing.creator,
              year: existing.year,
              score: existing.score,
              format: existing.format,
              owned: inferOwned(existing.format, Boolean(existing.owned)),
              genres: JSON.parse(existing.genres || '[]'),
              palette: existing.palette,
              coverUrl: existing.cover_url || coverUrl,
              lastDate,
              hours,
              status,
              purchaseDate: existing.purchase_date,
              dlcs: JSON.parse(existing.dlcs || '[]'),
              beats: JSON.parse(existing.beats || '[]'),
              appid: sg.appid
            });
            updated += 1;
            if (!existing.year || existing.creator === 'Steam' || existing.creator === 'Unknown') {
              toEnrich.push({ id: existing.id, appid: sg.appid });
            }
          } else if (importNew) {
            const newId = `game::steam:${sg.appid}`;
            upsertItem(db, 'games', {
              id: newId,
              title: sg.name,
              creator: 'Steam',
              year: null,
              score: null,
              format: 'Steam',
              owned: true,
              genres: ['PC'],
              palette: sg.appid % 6,
              coverUrl,
              lastDate,
              hours,
              status: hours > 0 ? 'Playing' : 'Backlog',
              purchaseDate: null,
              dlcs: [],
              beats: [],
              appid: sg.appid
            });
            imported += 1;
            toEnrich.push({ id: newId, appid: sg.appid });
          }
        }
        db.exec('COMMIT');
      } catch (err) {
        db.exec('ROLLBACK');
        throw err;
      }

      for (const entry of toEnrich.slice(0, 15)) {
        const d = await fetchSteamAppDetails(entry.appid);
        if (d) {
          db.prepare(`
            UPDATE items SET
              creator = CASE WHEN creator IN ('Steam', 'Unknown', '') AND ? IS NOT NULL THEN ? ELSE creator END,
              year = COALESCE(year, ?),
              genres = CASE WHEN genres IN ('[]', '["PC"]') AND ? != '[]' THEN ? ELSE genres END,
              cover_url = COALESCE(cover_url, ?),
              updated_at = datetime('now')
            WHERE id = ?
          `).run(
            d.creator, d.creator,
            d.year,
            JSON.stringify(d.genres || []), JSON.stringify(d.genres || []),
            d.coverUrl,
            entry.id
          );
          detailsFetched += 1;
        }
      }

      res.json({ ok: true, ownedCount: owned.length, updated, imported, detailsFetched, state: getFullState(db) });
    } catch (err) {
      res.status(502).json({ error: `Steam sync failed: ${err.message}` });
    }
  });

  // Enrich existing Music items missing year, cover_url, or genres
  router.post('/music/enrich', async (_req, res) => {
    const rows = db.prepare("SELECT * FROM items WHERE domain = 'music' AND (year IS NULL OR year = 0 OR cover_url IS NULL OR cover_url = '' OR genres = '[]') LIMIT 12").all();
    let updated = 0;
    for (const r of rows) {
      try {
        const results = await lookupMusic(`${r.creator} ${r.title}`);
        const match = results[0];
        if (match) {
          db.prepare(`
            UPDATE items SET
              year = COALESCE(NULLIF(year, 0), ?),
              cover_url = COALESCE(NULLIF(cover_url, ''), ?),
              genres = CASE WHEN genres = '[]' AND ? != '[]' THEN ? ELSE genres END,
              updated_at = datetime('now')
            WHERE id = ?
          `).run(match.year || null, match.coverUrl || null, JSON.stringify(match.genres || []), JSON.stringify(match.genres || []), r.id);
          updated += 1;
        }
      } catch {
        // continue on individual failure
      }
    }
    res.json({ ok: true, checked: rows.length, updated, state: getFullState(db) });
  });

  // Enrich existing Watch items missing cover_url, year, or genres
  router.post('/watch/enrich', async (_req, res) => {
    const rows = db.prepare("SELECT * FROM items WHERE domain = 'watch' AND (year IS NULL OR year = 0 OR cover_url IS NULL OR cover_url = '' OR genres = '[]') LIMIT 15").all();
    let updated = 0;
    for (const r of rows) {
      try {
        const results = await lookupWatch(r.title);
        const match = results[0];
        if (match) {
          db.prepare(`
            UPDATE items SET
              year = COALESCE(NULLIF(year, 0), ?),
              cover_url = COALESCE(NULLIF(cover_url, ''), ?),
              genres = CASE WHEN genres = '[]' AND ? != '[]' THEN ? ELSE genres END,
              updated_at = datetime('now')
            WHERE id = ?
          `).run(match.year || null, match.coverUrl || null, JSON.stringify(match.genres || []), JSON.stringify(match.genres || []), r.id);
          updated += 1;
        }
      } catch {
        // continue
      }
    }
    res.json({ ok: true, checked: rows.length, updated, state: getFullState(db) });
  });

  // Enrich existing Books items missing year, pages, cover_url, or genres
  router.post('/books/enrich', async (_req, res) => {
    const rows = db.prepare("SELECT * FROM items WHERE domain = 'books' AND (year IS NULL OR pages IS NULL OR cover_url IS NULL OR cover_url = '' OR genres = '[]') LIMIT 15").all();
    let updated = 0;
    for (const r of rows) {
      try {
        const results = await lookupBooks(`${r.title} ${r.creator}`);
        const match = results[0];
        if (match) {
          db.prepare(`
            UPDATE items SET
              year = COALESCE(NULLIF(year, 0), ?),
              pages = COALESCE(pages, ?),
              cover_url = COALESCE(NULLIF(cover_url, ''), ?),
              genres = CASE WHEN genres = '[]' AND ? != '[]' THEN ? ELSE genres END,
              updated_at = datetime('now')
            WHERE id = ?
          `).run(match.year || null, match.pages || null, match.coverUrl || null, JSON.stringify(match.genres || []), JSON.stringify(match.genres || []), r.id);
          updated += 1;
        }
      } catch {
        // continue
      }
    }
    res.json({ ok: true, checked: rows.length, updated, state: getFullState(db) });
  });

  router.get('/:domain', async (req, res) => {
    const { domain } = req.params;
    const q = String(req.query.q || '').trim();

    if (!DOMAINS.includes(domain)) {
      return res.status(400).json({ error: `Invalid domain "${domain}"` });
    }
    if (!q) {
      return res.status(400).json({ error: 'Query parameter ?q= is required.' });
    }

    try {
      let results = [];
      let hint = null;
      if (domain === 'music') results = await lookupMusic(q);
      else if (domain === 'books') results = await lookupBooks(q);
      else if (domain === 'watch') results = await lookupWatch(q);
      else if (domain === 'games') {
        const out = await lookupGames(q);
        results = out.results;
        hint = out.hint;
      }

      res.json({ query: q, domain, results, hint });
    } catch (err) {
      res.status(502).json({
        query: q,
        domain,
        results: [],
        error: `Metadata lookup failed: ${err.message}`
      });
    }
  });

  return router;
}
