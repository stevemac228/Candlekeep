import { libraryApi, ApiError } from './api.js';

// =========================================================================
// STORE & UI STATE
// =========================================================================
let store = {
  music: { items: [], queue: [] },
  watch: { items: [], queue: [] },
  books: { items: [], queue: [] },
  games: { items: [], queue: [] }
};

const uiState = {
  domain: 'music',
  subtab: 'catalog',
  preset: 'all',
  search: '',
  sortBy: 'dust',
  sortDir: 'desc',
  formatFilter: 'all',
  minScore: 0,
  minYear: '',
  maxYear: '',
  collapsedDlcParents: new Set(),
  editingId: null,
  editingDlcs: [],
  editingWatchDates: [],
  qaGenres: [],
  qaExtra: {}
};

const domainMeta = {
  music: {
    name: 'Music',
    catalogLabel: 'AOTY Catalog',
    queueLabel: 'Spin List',
    enrichLabel: 'Enrich Missing Metadata',
    creatorLabel: 'Artist',
    countLabel: 'Plays',
    dateLabel: 'Last Played',
    formats: ['Vinyl', 'CD', 'Digital'],
    presets: [
      { id: 'all', label: 'All Albums' },
      { id: 'gems', label: 'Neglected 90+ Gems' },
      { id: 'shelf-dust', label: 'Physical Shelf Dust' },
      { id: 'single', label: '1 Play Only' },
      { id: 'owned', label: 'Owned (Vinyl / CD)' }
    ],
    drawerCards: [
      { title: '1. Import AOTY Ratings & Spin List', desc: 'Paste or upload JSON from your Album of the Year bookmarklet.', badge: 'SQLite', action: 'import-aoty', btnLabel: 'Import AOTY JSON' },
      { title: '2. MusicBrainz & Cover Art Enrichment', desc: 'Fills missing release years, genres, and cover art for existing albums.', badge: 'Auto-API', action: 'enrich-music', btnLabel: 'Enrich Existing Albums' }
    ]
  },
  watch: {
    name: 'Movies & TV',
    catalogLabel: 'Watched Catalog',
    queueLabel: 'Watchlist',
    enrichLabel: 'Enrich Missing Metadata',
    creatorLabel: 'Director / Creator',
    countLabel: 'Watches',
    dateLabel: 'Last Watched',
    formats: ['4K UHD', 'Blu-ray', 'Digital'],
    presets: [
      { id: 'all', label: 'All Movies & TV' },
      { id: 'gems', label: 'Rewatch 90+ Gems' },
      { id: 'shelf-dust', label: '4K / Blu-ray Shelf Dust' },
      { id: 'movies', label: 'Movies Only' },
      { id: 'shows', label: 'TV Shows Only' }
    ],
    drawerCards: [
      { title: '1. Trakt History & Ratings Sync', desc: 'Import Trakt history, ratings, or watchlist JSON files directly into SQLite.', badge: 'SQLite', action: 'import-trakt', btnLabel: 'Import Trakt JSON' },
      { title: '2. TMDB & Jikan Enrichment', desc: 'Fills missing posters, release years, and genres for existing movies & shows.', badge: 'Server Proxy', action: 'enrich-watch', btnLabel: 'Enrich Existing Watchlist' }
    ]
  },
  books: {
    name: 'Books',
    catalogLabel: 'Reading Library',
    queueLabel: 'TBR Queue',
    enrichLabel: 'Enrich Open Library',
    creatorLabel: 'Author',
    countLabel: 'Reads',
    dateLabel: 'Last Finished',
    formats: ['Hardcover', 'Paperback', 'E-book', 'Audiobook'],
    presets: [
      { id: 'all', label: 'All Books' },
      { id: 'gems', label: 'Reread 90+ Gems' },
      { id: 'shelf-dust', label: 'Hardcover / PB Shelf Dust' },
      { id: 'single', label: 'Single Read Only' },
      { id: 'owned', label: 'Physical Books' }
    ],
    drawerCards: [
      { title: '1. Goodreads / StoryGraph Import', desc: 'Import your Goodreads or StoryGraph CSV export directly into SQLite.', badge: 'SQLite', action: 'import-books', btnLabel: 'Import Books CSV' },
      { title: '2. Open Library Metadata API', desc: 'Fills missing page counts, publish years, and cover art for existing books.', badge: 'No Key Needed', action: 'enrich-books', btnLabel: 'Enrich Existing Books' }
    ]
  },
  games: {
    name: 'Video Games',
    catalogLabel: 'Game Library',
    queueLabel: 'Next Up Queue',
    enrichLabel: 'Sync Steam Library',
    creatorLabel: 'Developer',
    countLabel: 'Hours Played',
    dateLabel: 'Last Beat / Session',
    formats: ['Steam', 'PS5 / Physical', 'Switch Physical', 'GOG'],
    presets: [
      { id: 'all', label: 'All Games' },
      { id: 'unplayed', label: '0h Unplayed Backlog' },
      { id: 'playing', label: 'Currently Playing' },
      { id: 'beaten', label: 'Beaten / 100%' },
      { id: 'has-dlc', label: 'With Expansions / DLC' }
    ],
    drawerCards: [
      { title: '1. Steam Library Sync (Hours + New)', desc: 'Queries your Steam profile using STEAM_ID to import new games and update playtime.', badge: 'Steam API', action: 'sync-steam-all', btnLabel: 'Sync & Import Steam' },
      { title: '2. Update Existing Steam Hours', desc: 'Refreshes playtime hours and store metadata for existing Steam games.', badge: 'SQLite', action: 'sync-steam', btnLabel: 'Update Playtime' }
    ]
  }
};

// =========================================================================
// DUST SCORE & HELPERS
// =========================================================================
function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function daysAgo(dateStr) {
  if (!dateStr) return 999;
  const d = new Date(dateStr + 'T12:00:00');
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86400000));
}

function computeDustScore(domain, item) {
  if (domain === 'games') {
    const baseScore = item.score || 80;
    const hrs = item.hours || 0;
    const playFactor = 1 / Math.log2(hrs + 2);
    const statusBoost =
      item.status === 'Backlog' ? 1.25 :
      item.status === 'Playing' ? 1.1 :
      item.status === 'Online' ? 0.5 : 0.65;

    let purchaseAgeBoost = 1.0;
    if (item.purchaseDate) {
      const yearsOwned = Math.min(15, daysAgo(item.purchaseDate) / 365.25);
      if (hrs === 0) purchaseAgeBoost = 1 + (yearsOwned / 15) * 0.35;
      else if (hrs < 5) purchaseAgeBoost = 1 + (yearsOwned / 15) * 0.15;
      else purchaseAgeBoost = 1 + (yearsOwned / 15) * 0.06;
    }
    return Math.round(baseScore * playFactor * statusBoost * purchaseAgeBoost);
  }

  const count = domain === 'music' ? item.plays : (domain === 'watch' ? item.watches : item.reads);
  const dSince = daysAgo(item.lastDate);
  const playFactor = 1 / Math.log2((count || 0) + 2);
  const staleFactor = Math.min(dSince, 730) / 180;
  const ownBoost = item.owned ? 1.15 : 1.0;
  return Math.round((item.score || 80) * playFactor * (1 + staleFactor * 0.4) * ownBoost);
}

function renderCoverArt(seed, title, subtitle, aspect = 'square', paletteIdx = 0, coverUrl = null) {
  const palettes = [
    ['#1e293b', '#334155', '#7a8fa6', '#d4a259'],
    ['#27201c', '#44332a', '#d4a259', '#e2b879'],
    ['#18242b', '#223843', '#6096ba', '#a3cef1'],
    ['#231d2b', '#362c45', '#9d8df1', '#d4a259'],
    ['#1c2621', '#2b3d34', '#74a892', '#e5c185'],
    ['#291d1e', '#452c2e', '#c97b84', '#e8b4bc']
  ];
  const p = palettes[(paletteIdx || 0) % palettes.length];
  const initials = (title || '?').split(/[\s:–-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  const ratioClass = aspect === 'wide' ? 'w-16 h-9' : (aspect === 'poster' ? 'w-10 h-14' : 'w-11 h-11');
  if (coverUrl) {
    return `
      <div class="${ratioClass} relative overflow-hidden flex items-center justify-center select-none shrink-0 bg-canvas">
        <img src="${coverUrl}" alt="" loading="lazy" referrerpolicy="no-referrer"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
             class="w-full h-full object-cover" />
        <div style="display:none;background: linear-gradient(135deg, ${p[0]} 0%, ${p[1]} 65%, ${p[2]}55 100%);" class="w-full h-full items-center justify-center">
          <span class="font-serif font-semibold text-xs tracking-wider text-white/90">${initials}</span>
        </div>
      </div>
    `;
  }
  return `
    <div class="${ratioClass} relative overflow-hidden flex items-center justify-center select-none shrink-0"
         style="background: linear-gradient(135deg, ${p[0]} 0%, ${p[1]} 65%, ${p[2]}55 100%);">
      <svg viewBox="0 0 80 80" class="absolute inset-0 w-full h-full opacity-35" preserveAspectRatio="none">
        <circle cx="62" cy="18" r="28" fill="none" stroke="${p[3]}" stroke-width="1.5" />
        <circle cx="62" cy="18" r="16" fill="none" stroke="${p[2]}" stroke-width="1" />
        <path d="M0 68 L80 42 L80 80 L0 80 Z" fill="${p[0]}" opacity="0.6" />
      </svg>
      <span class="relative z-10 font-serif font-semibold text-xs tracking-wider text-white/90 drop-shadow">${initials}</span>
    </div>
  `;
}

function renderLargeCoverArt(title, paletteIdx = 0, coverUrl = null) {
  const palettes = [
    ['#1e293b', '#334155', '#7a8fa6', '#d4a259'],
    ['#27201c', '#44332a', '#d4a259', '#e2b879'],
    ['#18242b', '#223843', '#6096ba', '#a3cef1'],
    ['#231d2b', '#362c45', '#9d8df1', '#d4a259'],
    ['#1c2621', '#2b3d34', '#74a892', '#e5c185'],
    ['#291d1e', '#452c2e', '#c97b84', '#e8b4bc']
  ];
  const p = palettes[(paletteIdx || 0) % palettes.length];
  const initials = (title || '?').split(/[\s:–-]+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('');
  if (coverUrl) {
    return `
      <div class="w-full h-full relative flex items-center justify-center bg-canvas">
        <img src="${coverUrl}" alt="" loading="lazy" referrerpolicy="no-referrer"
             onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"
             class="w-full h-full object-cover" />
        <div style="display:none;background: linear-gradient(135deg, ${p[0]} 0%, ${p[1]} 60%, ${p[2]}66 100%);" class="w-full h-full items-center justify-center">
          <span class="font-serif text-lg font-semibold text-white">${initials}</span>
        </div>
      </div>
    `;
  }
  return `
    <div class="w-full h-full relative flex items-center justify-center"
         style="background: linear-gradient(135deg, ${p[0]} 0%, ${p[1]} 60%, ${p[2]}66 100%);">
      <svg viewBox="0 0 80 80" class="absolute inset-0 w-full h-full opacity-40">
        <circle cx="60" cy="20" r="26" fill="none" stroke="${p[3]}" stroke-width="1.5" />
        <circle cx="20" cy="65" r="22" fill="none" stroke="${p[2]}" stroke-width="1" />
      </svg>
      <span class="relative z-10 font-serif text-lg font-semibold text-white">${initials}</span>
    </div>
  `;
}

// =========================================================================
// STATUS / ERROR / TOAST FEEDBACK
// =========================================================================
function setServerStatus(online, text) {
  const dot = document.getElementById('server-status-dot');
  const label = document.getElementById('server-status-text');
  if (online) {
    dot.className = 'w-1.5 h-1.5 rounded-full bg-emerald-400';
    label.textContent = text || 'SQLite Online';
  } else {
    dot.className = 'w-1.5 h-1.5 rounded-full bg-red-400';
    label.textContent = text || 'Server Offline';
  }
}

function showErrorBanner(msg) {
  const el = document.getElementById('error-banner');
  document.getElementById('error-banner-text').textContent = msg;
  el.classList.remove('hidden');
  el.classList.add('flex');
}

function hideErrorBanner() {
  const el = document.getElementById('error-banner');
  el.classList.add('hidden');
  el.classList.remove('flex');
}

function showToast(msg) {
  const banner = document.getElementById('toast-banner');
  document.getElementById('toast-text').textContent = msg;
  banner.classList.remove('hidden');
  banner.classList.add('flex');
}

function handleApiError(err, fallbackMsg) {
  if (err instanceof ApiError && err.isNetworkError) {
    setServerStatus(false, 'Server Unreachable');
    showErrorBanner(err.message);
  } else {
    showErrorBanner(err?.message || fallbackMsg || 'Request failed.');
  }
}

function cloneStoreSnapshot() {
  return structuredClone(store);
}

// =========================================================================
// BADGES & FILTERING
// =========================================================================
function formatBadgeHtml(fmt, owned) {
  const isPhysical = ['Vinyl', 'CD', '4K UHD', 'Blu-ray', 'Hardcover', 'Paperback', 'PS5 / Physical', 'Switch Physical'].includes(fmt);
  if (isPhysical || owned) {
    return `<span class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-slateAccent/15 text-slateBright border border-slateAccent/35">${fmt}</span>`;
  }
  return `<span class="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-elevated text-neutral-400 border border-stroke">${fmt}</span>`;
}

function scoreBadgeHtml(score) {
  if (score === null || score === undefined) {
    return `<span class="font-mono text-xs text-neutral-500">—</span>`;
  }
  const cls = score >= 95
    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
    : score >= 88
      ? 'bg-slateAccent/15 text-slateBright border-slateAccent/35'
      : 'bg-elevated text-neutral-300 border-stroke';
  return `<span class="inline-flex items-center justify-center min-w-[2.25rem] px-2 py-0.5 rounded-md font-mono text-xs font-semibold border tabular-nums ${cls}">${score}</span>`;
}

function dustBadgeHtml(dust) {
  const cls = dust >= 170
    ? 'bg-amberDust/20 text-amberDust border-amberDust/45 shadow-sm'
    : dust >= 120
      ? 'bg-amberDust/10 text-amberDust/90 border-amberDust/25'
      : 'bg-elevated text-neutral-400 border-stroke';
  return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-mono text-xs font-semibold border tabular-nums ${cls}">${dust}</span>`;
}

function getProcessedItems() {
  const d = uiState.domain;
  const raw = store[d].items.map(item => ({
    ...item,
    dust: computeDustScore(d, item),
    daysSince: daysAgo(item.lastDate)
  }));

  return raw.filter(item => {
    if (uiState.formatFilter !== 'all' && item.format !== uiState.formatFilter) return false;
    if ((item.score || 0) < uiState.minScore) return false;
    if (uiState.minYear && item.year < Number(uiState.minYear)) return false;
    if (uiState.maxYear && item.year > Number(uiState.maxYear)) return false;

    const p = uiState.preset;
    if (d === 'music') {
      if (p === 'gems' && !(item.score >= 90 && item.daysSince > 730)) return false;
      if (p === 'shelf-dust' && !(item.owned && item.daysSince > 730)) return false;
      if (p === 'single' && item.plays !== 1) return false;
      if (p === 'owned' && !item.owned) return false;
    } else if (d === 'watch') {
      if (p === 'gems' && !(item.score >= 90 && item.daysSince > 730)) return false;
      if (p === 'shelf-dust' && !(item.owned && item.daysSince > 730)) return false;
      if (p === 'movies' && item.mediaType !== 'Movie') return false;
      if (p === 'shows' && item.mediaType !== 'TV Show') return false;
    } else if (d === 'books') {
      if (p === 'gems' && !(item.score >= 90 && item.daysSince > 730)) return false;
      if (p === 'shelf-dust' && !(item.owned && item.daysSince > 730)) return false;
      if (p === 'single' && item.reads !== 1) return false;
      if (p === 'owned' && !item.owned) return false;
    } else if (d === 'games') {
      if (p === 'unplayed' && item.hours > 0) return false;
      if (p === 'playing' && item.status !== 'Playing') return false;
      if (p === 'beaten' && !(item.status === 'Beaten' || item.status === '100%')) return false;
      if (p === 'has-dlc' && (!item.dlcs || item.dlcs.length === 0)) return false;
    }

    if (uiState.search.trim()) {
      const q = uiState.search.toLowerCase();
      const dlcText = (item.dlcs || []).map(x => x.title).join(' ');
      const hay = `${item.title} ${item.creator} ${item.format} ${(item.genres || []).join(' ')} ${dlcText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  }).sort((a, b) => {
    const dir = uiState.sortDir === 'asc' ? 1 : -1;
    let cmp = 0;
    switch (uiState.sortBy) {
      case 'score': cmp = (a.score ?? -1) - (b.score ?? -1); break;
      case 'stale': cmp = a.daysSince - b.daysSince; break;
      case 'count': {
        const ca = d === 'music' ? (a.plays || 0) : d === 'watch' ? (a.watches || 0) : d === 'books' ? (a.reads || 0) : (a.hours || 0);
        const cb = d === 'music' ? (b.plays || 0) : d === 'watch' ? (b.watches || 0) : d === 'books' ? (b.reads || 0) : (b.hours || 0);
        cmp = ca - cb;
        break;
      }
      case 'year': cmp = (a.year || 0) - (b.year || 0); break;
      case 'title': cmp = a.title.localeCompare(b.title); break;
      case 'format': cmp = (a.format || '').localeCompare(b.format || ''); break;
      case 'status': cmp = (a.status || '').localeCompare(b.status || ''); break;
      case 'purchaseDate': cmp = (a.purchaseDate || '').localeCompare(b.purchaseDate || ''); break;
      case 'dust':
      default: cmp = a.dust - b.dust; break;
    }
    return cmp * dir;
  });
}

// =========================================================================
// RENDERING
// =========================================================================
function renderKpis() {
  const d = uiState.domain;
  const all = store[d].items.map(i => ({ ...i, dust: computeDustScore(d, i), daysSince: daysAgo(i.lastDate) }));
  const highDust = all.filter(i => i.dust >= 150).length;

  let cards = [];
  if (d === 'music') {
    const physical = all.filter(i => i.owned).length;
    const totalPlays = all.reduce((s, i) => s + (i.plays || 0), 0);
    cards = [
      { label: 'Rated Albums', val: all.length, sub: `${store.music.queue.length} queued in Spin List`, accent: 'text-white' },
      { label: 'Physical Shelf', val: physical, sub: 'Vinyl LPs & Compact Discs', accent: 'text-slateBright' },
      { label: 'Total Album Runs', val: totalPlays, sub: 'Full consecutive listens', accent: 'text-neutral-200' },
      { label: 'High-Dust Gems', val: highDust, sub: 'Dust Score ≥ 150', accent: 'text-amberDust' }
    ];
  } else if (d === 'watch') {
    const physical = all.filter(i => i.owned).length;
    const totalWatches = all.reduce((s, i) => s + (i.watches || 0), 0);
    cards = [
      { label: 'Movies & Series', val: all.length, sub: `${store.watch.queue.length} on Watchlist`, accent: 'text-white' },
      { label: '4K & Blu-ray Shelf', val: physical, sub: 'Physical disc editions', accent: 'text-slateBright' },
      { label: 'Total Watches', val: totalWatches, sub: 'Including logged rewatches', accent: 'text-neutral-200' },
      { label: 'Rewatch Candidates', val: highDust, sub: 'Dust Score ≥ 150', accent: 'text-amberDust' }
    ];
  } else if (d === 'books') {
    const physical = all.filter(i => i.owned).length;
    const totalPages = all.reduce((s, i) => s + (i.pages || 0) * (i.reads || 1), 0);
    cards = [
      { label: 'Tracked Books', val: all.length, sub: `${store.books.queue.length} in TBR Queue`, accent: 'text-white' },
      { label: 'Hardcover / PB', val: physical, sub: 'Physical bookshelf copies', accent: 'text-slateBright' },
      { label: 'Pages Read', val: totalPages.toLocaleString(), sub: 'Across completed reads', accent: 'text-neutral-200' },
      { label: 'Shelf Dust Gems', val: highDust, sub: 'Dust Score ≥ 150', accent: 'text-amberDust' }
    ];
  } else {
    const totalHours = all.reduce((s, i) => s + (i.hours || 0), 0);
    const beaten = all.filter(i => i.status === 'Beaten' || i.status === '100%').length;
    const dlcCount = all.reduce((s, i) => s + (i.dlcs ? i.dlcs.length : 0), 0);
    cards = [
      { label: 'Base Games', val: all.length, sub: `+ ${dlcCount} nested expansions/DLC`, accent: 'text-white' },
      { label: 'Beaten / 100%', val: beaten, sub: 'Completed main stories', accent: 'text-emerald-300' },
      { label: 'Base Playtime', val: `${totalHours.toFixed(1)}h`, sub: 'Excludes DLC subrow totals', accent: 'text-slateBright' },
      { label: 'Aged Backlog Dust', val: highDust, sub: 'Weighted by Purchase Date', accent: 'text-amberDust' }
    ];
  }

  document.getElementById('kpi-strip').innerHTML = cards.map(c => `
    <div class="rounded-2xl bg-panel border border-stroke p-4 flex flex-col justify-between hover:border-strokeLight transition-colors">
      <div class="text-[11px] font-medium uppercase tracking-wider text-neutral-400">${c.label}</div>
      <div class="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-1.5 ${c.accent}">${c.val}</div>
      <div class="text-[11px] text-neutral-500 mt-1">${c.sub}</div>
    </div>
  `).join('');
}

function sortTh(label, sortKey, alignClass = '') {
  const active = uiState.sortBy === sortKey;
  const arrow = active ? (uiState.sortDir === 'asc' ? ' ↑' : ' ↓') : '';
  return `<th data-sort="${sortKey}" class="py-3 px-3 ${alignClass} cursor-pointer select-none hover:text-white transition-colors ${active ? 'text-slateBright' : ''}">${label}${arrow}</th>`;
}

function renderCatalog() {
  const d = uiState.domain;
  const items = getProcessedItems();
  const thead = document.getElementById('catalog-thead');
  const tbody = document.getElementById('catalog-tbody');
  const emptyEl = document.getElementById('catalog-empty');

  document.getElementById('results-counter').textContent = `Showing ${items.length} of ${store[d].items.length} items`;

  if (items.length === 0) {
    thead.innerHTML = '';
    tbody.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  if (d === 'music') {
    thead.innerHTML = `
      <tr>
        ${sortTh('Album &amp; Artist', 'title', 'px-4')}
        ${sortTh('Shelf / Format', 'format')}
        ${sortTh('AOTY Score', 'score', 'text-center')}
        ${sortTh('Full Plays', 'count', 'text-center')}
        ${sortTh('Last Listened', 'stale')}
        ${sortTh('Dust Score', 'dust', 'text-right')}
        <th class="py-3 px-4 text-right">Actions</th>
      </tr>
    `;
    tbody.innerHTML = items.map(item => `
      <tr class="hover:bg-hover/60 transition-colors group">
        <td class="py-3 px-4">
          <div class="flex items-center gap-3">
            <div class="rounded-lg overflow-hidden border border-strokeLight shadow-sm">
              ${renderCoverArt(item.id, item.title, item.creator, 'square', item.palette, item.coverUrl)}
            </div>
            <div>
              <div class="font-semibold text-white group-hover:text-slateBright transition-colors">${item.title}</div>
              <div class="text-xs text-neutral-400">${item.creator} · <span class="tabular-nums">${item.year || '—'}</span> · <span class="text-neutral-500">${(item.genres || []).join(', ')}</span></div>
            </div>
          </div>
        </td>
        <td class="py-3 px-3">${formatBadgeHtml(item.format, item.owned)}</td>
        <td class="py-3 px-3 text-center">${scoreBadgeHtml(item.score)}</td>
        <td class="py-3 px-3 text-center font-mono text-xs text-neutral-200 tabular-nums">${item.plays}x</td>
        <td class="py-3 px-3 text-xs">
          <div class="font-mono text-neutral-200 tabular-nums">${item.lastDate || '—'}</div>
          <div class="text-[11px] text-neutral-500 tabular-nums">${item.daysSince.toLocaleString()}d ago</div>
        </td>
        <td class="py-3 px-3 text-right">${dustBadgeHtml(item.dust)}</td>
        <td class="py-3 px-4 text-right whitespace-nowrap">
          <button data-action="edit" data-id="${item.id}" class="px-2.5 py-1 rounded-md text-[11px] font-medium bg-panel hover:bg-elevated text-slateBright border border-stroke">Edit</button>
        </td>
      </tr>
    `).join('');
  } else if (d === 'watch') {
    thead.innerHTML = `
      <tr>
        ${sortTh('Title &amp; Director / Creator', 'title', 'px-4')}
        <th class="py-3 px-3">Type</th>
        ${sortTh('Shelf / Format', 'format')}
        ${sortTh('Rating', 'score', 'text-center')}
        ${sortTh('Watches / Progress', 'count')}
        ${sortTh('Dust Score', 'dust', 'text-right')}
        <th class="py-3 px-4 text-right">Actions</th>
      </tr>
    `;
    tbody.innerHTML = items.map(item => {
      const typeBadge = item.mediaType === 'Movie'
        ? `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">Movie</span>`
        : `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">TV Show</span>`;
      return `
        <tr class="hover:bg-hover/60 transition-colors group">
          <td class="py-3 px-4">
            <div class="flex items-center gap-3">
              <div class="rounded-md overflow-hidden border border-strokeLight shadow-sm">
                ${renderCoverArt(item.id, item.title, item.creator, 'poster', item.palette, item.coverUrl)}
              </div>
              <div>
                <div class="font-semibold text-white group-hover:text-slateBright transition-colors">${item.title}</div>
                <div class="text-xs text-neutral-400">${item.creator} · <span class="tabular-nums">${item.year || '—'}</span> · <span class="text-neutral-500">${(item.genres || []).join(', ')}</span></div>
              </div>
            </div>
          </td>
          <td class="py-3 px-3">${typeBadge}</td>
          <td class="py-3 px-3">${formatBadgeHtml(item.format, item.owned)}</td>
          <td class="py-3 px-3 text-center">${scoreBadgeHtml(item.score)}</td>
          <td class="py-3 px-3 text-xs">
            <div class="flex items-center gap-2">
              <span class="font-mono text-neutral-200 tabular-nums">${item.watches}x</span>
              ${item.progress ? `<span class="px-1.5 py-0.2 rounded bg-elevated text-slateBright font-mono text-[10px] border border-stroke">${item.progress}</span>` : ''}
            </div>
          </td>
          <td class="py-3 px-3 text-right">${dustBadgeHtml(item.dust)}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button data-action="edit" data-id="${item.id}" class="px-2.5 py-1 rounded-md text-[11px] font-medium bg-panel hover:bg-elevated text-slateBright border border-stroke">Edit</button>
          </td>
        </tr>
      `;
    }).join('');
  } else if (d === 'books') {
    thead.innerHTML = `
      <tr>
        ${sortTh('Book &amp; Author', 'title', 'px-4')}
        ${sortTh('Format', 'format')}
        <th class="py-3 px-3 text-center">Pages</th>
        ${sortTh('Rating', 'score', 'text-center')}
        ${sortTh('Read / Reread Log', 'count')}
        ${sortTh('Dust Score', 'dust', 'text-right')}
        <th class="py-3 px-4 text-right">Actions</th>
      </tr>
    `;
    tbody.innerHTML = items.map(item => {
      const chips = (item.readDates || []).map(dt => `<span class="inline-block px-1.5 py-0.5 rounded bg-canvas border border-stroke font-mono text-[10px] text-neutral-300 tabular-nums">${dt}</span>`).join(' ');
      return `
        <tr class="hover:bg-hover/60 transition-colors group">
          <td class="py-3 px-4">
            <div class="flex items-center gap-3">
              <div class="rounded-md overflow-hidden border border-strokeLight shadow-sm">
                ${renderCoverArt(item.id, item.title, item.creator, 'poster', item.palette, item.coverUrl)}
              </div>
              <div>
                <div class="font-semibold text-white group-hover:text-slateBright transition-colors">${item.title}</div>
                <div class="text-xs text-neutral-400">${item.creator} · <span class="tabular-nums">${item.year || '—'}</span> · <span class="text-neutral-500">${(item.genres || []).join(', ')}</span></div>
              </div>
            </div>
          </td>
          <td class="py-3 px-3">${formatBadgeHtml(item.format, item.owned)}</td>
          <td class="py-3 px-3 text-center font-mono text-xs text-neutral-400 tabular-nums">${item.pages || 256}p</td>
          <td class="py-3 px-3 text-center">${scoreBadgeHtml(item.score)}</td>
          <td class="py-3 px-3 text-xs space-y-1">
            <div>
              <span class="font-mono text-neutral-200 tabular-nums">${item.reads}x read</span>
              <span class="text-[11px] text-neutral-500 tabular-nums ml-1.5">(${item.daysSince.toLocaleString()}d ago)</span>
            </div>
            <div class="flex flex-wrap gap-1">${chips}</div>
          </td>
          <td class="py-3 px-3 text-right">${dustBadgeHtml(item.dust)}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button data-action="edit" data-id="${item.id}" class="px-2.5 py-1 rounded-md text-[11px] font-medium bg-panel hover:bg-elevated text-slateBright border border-stroke">Edit</button>
          </td>
        </tr>
      `;
    }).join('');
  } else {
    thead.innerHTML = `
      <tr>
        ${sortTh('Game &amp; Expansions', 'title', 'px-4')}
        ${sortTh('Platform', 'format')}
        ${sortTh('Status', 'status')}
        ${sortTh('Rating', 'score', 'text-center')}
        ${sortTh('Playtime', 'count', 'text-right')}
        ${sortTh('Purchased', 'purchaseDate')}
        ${sortTh('Dust Score', 'dust', 'text-right')}
        <th class="py-3 px-4 text-right">Actions</th>
      </tr>
    `;
    const statusPill = (st) => {
      if (st === 'Beaten' || st === '100%') return `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${st}</span>`;
      if (st === 'Playing') return `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slateAccent/20 text-slateBright border border-slateAccent/40">Playing</span>`;
      return `<span class="px-2 py-0.5 rounded-md text-[11px] font-medium bg-elevated text-neutral-300 border border-stroke">${st}</span>`;
    };

    tbody.innerHTML = items.map(item => {
      const hasDlcs = item.dlcs && item.dlcs.length > 0;
      const isCollapsed = uiState.collapsedDlcParents.has(item.id);
      const toggleBtn = hasDlcs
        ? `<button data-action="toggle-dlc" data-id="${item.id}" class="mr-1.5 px-1.5 py-0.5 rounded bg-elevated hover:bg-hover border border-stroke font-mono text-[10px] text-slateBright" title="Toggle DLC expansions">${isCollapsed ? '+' : '-'} ${item.dlcs.length} DLC</button>`
        : '';

      const parentRow = `
        <tr class="hover:bg-hover/60 transition-colors group">
          <td class="py-3 px-4">
            <div class="flex items-center gap-3">
              <div class="rounded-md overflow-hidden border border-strokeLight shadow-sm">
                ${renderCoverArt(item.id, item.title, item.creator, 'wide', item.palette, item.coverUrl)}
              </div>
              <div>
                <div class="flex items-center flex-wrap gap-1">
                  ${toggleBtn}
                  <span class="font-semibold text-white group-hover:text-slateBright transition-colors">${item.title}</span>
                </div>
                <div class="text-xs text-neutral-400 mt-0.5">${item.creator} · <span class="tabular-nums">${item.year || '—'}</span> · <span class="text-neutral-500">${(item.genres || []).join(', ')}</span></div>
              </div>
            </div>
          </td>
          <td class="py-3 px-3">${formatBadgeHtml(item.format, item.owned)}</td>
          <td class="py-3 px-3">${statusPill(item.status)}</td>
          <td class="py-3 px-3 text-center">${scoreBadgeHtml(item.score)}</td>
          <td class="py-3 px-3 text-right font-mono text-xs font-semibold text-neutral-200 tabular-nums">${(item.hours || 0).toFixed(1)}h</td>
          <td class="py-3 px-3 text-xs">
            <div class="font-mono text-neutral-300 tabular-nums">${item.purchaseDate || '—'}</div>
            ${item.purchaseDate ? `<div class="text-[10px] text-neutral-500 tabular-nums">${(daysAgo(item.purchaseDate) / 365.25).toFixed(1)}y owned</div>` : ''}
          </td>
          <td class="py-3 px-3 text-right">${dustBadgeHtml(item.dust)}</td>
          <td class="py-3 px-4 text-right whitespace-nowrap">
            <button data-action="edit" data-id="${item.id}" class="px-2.5 py-1 rounded-md text-[11px] font-medium bg-panel hover:bg-elevated text-slateBright border border-stroke">Edit</button>
          </td>
        </tr>
      `;

      const dlcRows = (hasDlcs && !isCollapsed)
        ? item.dlcs.map(dlc => `
            <tr class="bg-canvas/55 hover:bg-hover/40 transition-colors text-xs">
              <td class="py-2.5 pl-12 pr-4">
                <div class="flex items-center gap-2 border-l-2 border-slateAccent/40 pl-3">
                  <span class="px-1.5 py-0.2 rounded bg-slateAccent/15 text-slateBright border border-slateAccent/30 font-mono text-[10px]">DLC</span>
                  <span class="font-medium text-neutral-200">${dlc.title}</span>
                  <span class="text-neutral-500 tabular-nums">(${dlc.year})</span>
                </div>
              </td>
              <td class="py-2.5 px-3 text-neutral-500">Expansion</td>
              <td class="py-2.5 px-3">${statusPill(dlc.status)}</td>
              <td class="py-2.5 px-3 text-center">${scoreBadgeHtml(dlc.score)}</td>
              <td class="py-2.5 px-3 text-right font-mono text-neutral-500">—</td>
              <td class="py-2.5 px-3 font-mono text-neutral-500">—</td>
              <td class="py-2.5 px-3 text-right font-mono text-neutral-500" title="DLC dust excluded from base game totals">—</td>
              <td class="py-2.5 px-4 text-right text-[11px] text-neutral-500">Grouped</td>
            </tr>
          `).join('')
        : '';

      return parentRow + dlcRows;
    }).join('');
  }
}

function renderTierList() {
  const d = uiState.domain;
  const items = getProcessedItems();

  let tierCandidates = [...items];
  if (d === 'games') {
    items.forEach(g => {
      (g.dlcs || []).forEach(dlc => {
        tierCandidates.push({
          ...dlc,
          creator: g.creator,
          owned: true,
          isDlcTile: true,
          daysSince: g.daysSince,
          palette: g.palette
        });
      });
    });
  }

  const legendEl = document.getElementById('tierlist-legend');
  if (d === 'games') {
    legendEl.innerHTML = `
      <span class="flex items-center gap-2"><span class="w-3.5 h-3.5 rounded border border-stroke bg-panel inline-block"></span> Standard / Active Game</span>
      <span class="flex items-center gap-2"><span class="w-3.5 h-3.5 rounded border border-red-500/50 bg-red-500/15 inline-block"></span> &gt;10 Years Since Last Beat</span>
      <span class="text-neutral-500 ml-auto font-mono text-[11px]">Includes rated base games &amp; DLC expansions</span>
    `;
  } else {
    legendEl.innerHTML = `
      <span class="flex items-center gap-2"><span class="w-3.5 h-3.5 rounded border-2 border-slateAccent bg-slateAccent/20 inline-block"></span> Physical Shelf Owned</span>
      <span class="flex items-center gap-2"><span class="w-3.5 h-3.5 rounded border border-dashed border-neutral-500 bg-panel inline-block opacity-75"></span> Single Play / Watch / Read</span>
      <span class="flex items-center gap-2"><span class="w-3.5 h-3.5 rounded border border-amberDust/50 bg-amberDust/15 inline-block"></span> 5–10 Years Stale</span>
      <span class="flex items-center gap-2"><span class="w-3.5 h-3.5 rounded border border-red-500/50 bg-red-500/15 inline-block"></span> &gt;10 Years Stale</span>
    `;
  }

  const tiers = d === 'music'
    ? [
        { label: '100', sub: 'Masterpiece', min: 100, max: 100, accent: 'text-amberDust border-amberDust/40' },
        { label: '95–99', sub: 'Essential', min: 95, max: 99, accent: 'text-emerald-300 border-emerald-500/30' },
        { label: '90–94', sub: 'Acclaimed', min: 90, max: 94, accent: 'text-slateBright border-slateAccent/35' },
        { label: '85–89', sub: 'Great', min: 85, max: 89, accent: 'text-neutral-200 border-strokeLight' },
        { label: '80–84', sub: 'Solid', min: 80, max: 84, accent: 'text-neutral-300 border-stroke' },
        { label: '75–79', sub: 'Good', min: 75, max: 79, accent: 'text-neutral-300 border-stroke' },
        { label: '70–74', sub: 'Decent', min: 70, max: 74, accent: 'text-neutral-400 border-stroke' },
        { label: '65–69', sub: 'Mixed', min: 65, max: 69, accent: 'text-neutral-400 border-stroke' },
        { label: '60–64', sub: 'Fair', min: 60, max: 64, accent: 'text-neutral-500 border-stroke' },
        { label: '< 60', sub: 'Archive', min: 0, max: 59, accent: 'text-neutral-500 border-stroke' }
      ]
    : [
        { label: '100', sub: 'Masterpiece', min: 100, max: 100, accent: 'text-amberDust border-amberDust/40' },
        { label: '95–99', sub: 'Essential', min: 95, max: 99, accent: 'text-emerald-300 border-emerald-500/30' },
        { label: '90–94', sub: 'Acclaimed', min: 90, max: 94, accent: 'text-slateBright border-slateAccent/35' },
        { label: '85–89', sub: 'Great', min: 85, max: 89, accent: 'text-neutral-200 border-strokeLight' },
        { label: '80–84', sub: 'Solid', min: 80, max: 84, accent: 'text-neutral-300 border-stroke' },
        { label: '< 80', sub: 'Archive', min: 0, max: 79, accent: 'text-neutral-400 border-stroke' }
      ];

  const getTierSortCount = (item) => {
    if (d === 'music') return item.plays || 0;
    if (d === 'watch') return item.watches || 0;
    if (d === 'books') return item.reads || 0;
    return item.hours || 0;
  };

  document.getElementById('tierlist-rows').innerHTML = tiers.map(t => {
    const bucket = tierCandidates
      .filter(i => i.score !== null && i.score !== undefined && i.score >= t.min && i.score <= t.max)
      .sort((a, b) => (getTierSortCount(b) - getTierSortCount(a)) || ((b.score || 0) - (a.score || 0)));

    const tiles = bucket.length
      ? bucket.map(item => {
          const count = d === 'music' ? item.plays : d === 'watch' ? item.watches : d === 'books' ? item.reads : 2;
          const isSingle = d !== 'games' && count === 1;
          const isStale10 = item.daysSince > 3652;
          const isStale5 = d !== 'games' && item.daysSince > 1826 && item.daysSince <= 3652;

          let tileClasses = d === 'games' ? 'unowned' : (item.owned ? 'owned' : 'unowned');
          if (isSingle) tileClasses += ' single-play';
          if (isStale10) tileClasses += ' stale-10y';
          else if (isStale5) tileClasses += ' stale-5-10y';

          const tagText = d === 'games' ? (item.isDlcTile ? 'DLC' : `${item.hours}h`) : item.format;

          return `
            <div ${item.isDlcTile ? '' : `data-action="edit" data-id="${item.id}"`}
                 class="tier-tile ${tileClasses} w-28 sm:w-32 rounded-xl p-2 cursor-pointer flex flex-col justify-between gap-1.5">
              <div class="w-full h-20 rounded-lg overflow-hidden border border-black/40 relative">
                ${renderLargeCoverArt(item.title, item.palette, item.coverUrl)}
                <span class="absolute top-1.5 left-1.5 px-1.5 py-0.2 rounded bg-black/75 backdrop-blur-sm font-mono text-[10px] font-bold text-white tabular-nums">${item.score}</span>
                <span class="absolute bottom-1.5 right-1.5 px-1.5 py-0.2 rounded bg-black/75 backdrop-blur-sm text-[9px] font-medium text-neutral-200">${tagText}</span>
              </div>
              <div>
                <div class="text-xs font-semibold text-white truncate" title="${item.title}">${item.title}</div>
                <div class="text-[10px] text-neutral-400 truncate">${item.creator}</div>
              </div>
            </div>
          `;
        }).join('')
      : `<div class="text-xs text-neutral-500 italic py-4 px-2">No items in this score bracket under current filters</div>`;

    return `
      <div class="flex flex-col sm:flex-row rounded-2xl bg-panel border border-stroke overflow-hidden">
        <div class="sm:w-28 shrink-0 bg-elevated/90 border-b sm:border-b-0 sm:border-r border-stroke p-3 flex sm:flex-col items-center sm:items-start justify-between sm:justify-center">
          <div class="font-mono text-base font-bold tabular-nums ${t.accent.split(' ')[0]}">${t.label}</div>
          <div class="text-[10px] uppercase tracking-wider text-neutral-500 mt-0.5">${t.sub} · ${bucket.length}</div>
        </div>
        <div class="flex-1 p-3 flex flex-wrap gap-2.5 items-stretch">
          ${tiles}
        </div>
      </div>
    `;
  }).join('');
}

function renderQueue() {
  const d = uiState.domain;
  const list = store[d].queue;
  const headings = {
    music: ['Unrated Spin List', 'Records queued for full listens before entering your ranked AOTY catalog.'],
    watch: ['Curated Watchlist', 'Films and series waiting on your shelf or streaming queue.'],
    books: ['To Be Read (TBR) Queue', 'Books queued up next across your physical shelves and e-reader.'],
    games: ['Up Next Backlog Queue', 'Shortlisted games ready to install or slot in after your current playthrough.']
  };
  document.getElementById('queue-heading').textContent = headings[d][0];
  document.getElementById('queue-subtext').textContent = headings[d][1];

  if (!list.length) {
    document.getElementById('queue-grid').innerHTML = `
      <div class="col-span-full rounded-2xl bg-panel border border-stroke p-8 text-center text-xs text-neutral-400">
        Your ${domainMeta[d].queueLabel} is empty.
      </div>
    `;
    return;
  }

  document.getElementById('queue-grid').innerHTML = list.map(q => `
    <div class="rounded-2xl bg-panel border border-stroke hover:border-strokeLight p-4 flex flex-col justify-between gap-4 transition-colors">
      <div class="flex items-start gap-3.5">
        <div class="w-14 h-14 rounded-xl overflow-hidden border border-strokeLight shrink-0">
          ${renderLargeCoverArt(q.title, q.palette, q.coverUrl)}
        </div>
        <div class="min-w-0 flex-1">
          <div class="flex items-center justify-between gap-2">
            <span class="text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-elevated text-slateBright border border-stroke">${q.format}</span>
            ${q.criticScore ? `<span class="font-mono text-[11px] text-neutral-400">Critic ${q.criticScore}</span>` : (q.pages ? `<span class="font-mono text-[11px] text-neutral-400">${q.pages}p</span>` : '')}
          </div>
          <h4 class="font-serif text-base font-semibold text-white truncate mt-1.5">${q.title}</h4>
          <p class="text-xs text-neutral-400 truncate">${q.creator} · <span class="tabular-nums">${q.year || '—'}</span></p>
        </div>
      </div>
      <div class="flex items-center justify-between pt-3 border-t border-stroke/80 text-xs gap-2">
        <span class="text-neutral-400 italic truncate pr-2">"${q.note || 'Queued'}"</span>
        <div class="flex items-center gap-1.5 shrink-0">
          <button data-action="remove-queue" data-id="${q.id}" class="px-2 py-1 rounded-lg bg-elevated hover:bg-red-950/60 text-neutral-400 hover:text-red-300 border border-stroke transition-colors" title="Remove from queue">✕</button>
          <button data-action="promote" data-id="${q.id}" class="px-2.5 py-1 rounded-lg bg-slateAccent/20 hover:bg-slateAccent/30 text-slateBright border border-slateAccent/40 font-medium whitespace-nowrap transition-colors">
            ✓ Move to Catalog
          </button>
        </div>
      </div>
    </div>
  `).join('');
}

function syncChromeAndRender() {
  const d = uiState.domain;
  const meta = domainMeta[d];

  document.querySelectorAll('.domain-btn').forEach(btn => {
    const active = btn.dataset.domain === d;
    btn.className = active
      ? 'domain-btn flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all bg-elevated text-white border border-strokeLight shadow-sm whitespace-nowrap'
      : 'domain-btn flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all text-neutral-400 hover:text-neutral-200 border border-transparent whitespace-nowrap';
  });

  ['music', 'watch', 'books', 'games'].forEach(k => {
    document.getElementById(`nav-count-${k}`).textContent = store[k].items.length;
  });

  document.getElementById('subtab-catalog-label').textContent = meta.catalogLabel;
  document.getElementById('subtab-queue-label').textContent = meta.queueLabel;
  document.getElementById('subtab-queue-count').textContent = store[d].queue.length;

  document.querySelectorAll('.subtab-btn').forEach(btn => {
    const active = btn.dataset.subtab === uiState.subtab;
    btn.className = active
      ? 'subtab-btn px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-elevated text-white border border-strokeLight transition-all'
      : 'subtab-btn px-3.5 py-1.5 rounded-lg text-xs font-medium text-neutral-400 hover:text-white border border-transparent transition-all';
  });

  document.getElementById('btn-enrich-label').textContent = meta.enrichLabel;
  document.getElementById('btn-quick-add-open').classList.toggle('hidden', d === 'games');

  document.getElementById('drawer-domain-title').textContent = `${meta.name} — Sync & API Connections`;
  document.getElementById('drawer-cards').innerHTML = meta.drawerCards.map(c => `
    <div class="rounded-xl bg-canvas border border-stroke p-3.5 flex flex-col justify-between gap-2.5">
      <div>
        <div class="flex items-center justify-between gap-2 mb-1">
          <span class="text-xs font-semibold text-white">${c.title}</span>
          <span class="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slateAccent/15 text-slateBright border border-slateAccent/30">${c.badge}</span>
        </div>
        <p class="text-[11px] text-neutral-400 leading-relaxed">${c.desc}</p>
      </div>
      ${c.action ? `<button data-drawer-action="${c.action}" class="self-start px-2.5 py-1 rounded-lg text-[11px] font-medium bg-elevated hover:bg-hover text-slateBright border border-strokeLight transition-colors">${c.btnLabel}</button>` : ''}
    </div>
  `).join('');

  document.getElementById('preset-pills').innerHTML = meta.presets.map(p => {
    const active = uiState.preset === p.id;
    return `
      <button data-preset="${p.id}" class="preset-btn px-3 py-1.5 rounded-full text-xs font-medium transition-all border ${
        active
          ? 'bg-slateAccent/20 text-white border-slateAccent/50 shadow-sm'
          : 'bg-canvas text-neutral-400 border-stroke hover:text-neutral-200 hover:border-strokeLight'
      }">${p.label}</button>
    `;
  }).join('');

  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.onclick = () => {
      uiState.preset = btn.dataset.preset;
      syncChromeAndRender();
    };
  });

  const fmtSel = document.getElementById('format-filter');
  fmtSel.innerHTML = `<option value="all">All Formats</option>` + meta.formats.map(f => `<option value="${f}">${f}</option>`).join('');
  fmtSel.value = meta.formats.includes(uiState.formatFilter) ? uiState.formatFilter : 'all';

  document.getElementById('view-catalog').classList.toggle('hidden', uiState.subtab !== 'catalog');
  document.getElementById('view-tierlist').classList.toggle('hidden', uiState.subtab !== 'tierlist');
  document.getElementById('view-queue').classList.toggle('hidden', uiState.subtab !== 'queue');
  document.getElementById('filter-toolbar').classList.toggle('hidden', uiState.subtab === 'queue');

  renderKpis();
  if (uiState.subtab === 'catalog') renderCatalog();
  if (uiState.subtab === 'tierlist') renderTierList();
  if (uiState.subtab === 'queue') renderQueue();
}

// =========================================================================
// OPTIMISTIC MUTATIONS (Update UI immediately, reconcile or rollback)
// =========================================================================
async function quickIncrement(id) {
  const d = uiState.domain;
  const idx = store[d].items.findIndex(x => x.id === id);
  if (idx === -1) return;

  const snapshot = cloneStoreSnapshot();
  const item = store[d].items[idx];
  const dateStr = todayIso();

  if (d === 'music') {
    item.plays += 1;
    item.lastDate = dateStr;
  } else if (d === 'watch') {
    item.watches += 1;
    item.lastDate = dateStr;
    item.watchDates = [...(item.watchDates || []), dateStr];
  } else if (d === 'books') {
    item.reads += 1;
    item.lastDate = dateStr;
    item.readDates = [...(item.readDates || []), dateStr];
  } else {
    item.hours = +((item.hours || 0) + 1).toFixed(1);
    if (item.status === 'Backlog') item.status = 'Playing';
    item.lastDate = dateStr;
  }

  syncChromeAndRender();

  try {
    const { item: serverItem } = await libraryApi.logSession(d, id, { date: dateStr });
    const curIdx = store[d].items.findIndex(x => x.id === id);
    if (curIdx !== -1) store[d].items[curIdx] = serverItem;
    setServerStatus(true);
    hideErrorBanner();
    showToast(`Logged session for "${serverItem.title}" — saved to SQLite.`);
    syncChromeAndRender();
  } catch (err) {
    store = snapshot;
    syncChromeAndRender();
    handleApiError(err, 'Failed to log session.');
  }
}

async function promoteQueueItem(qId) {
  const d = uiState.domain;
  const idx = store[d].queue.findIndex(x => x.id === qId);
  if (idx === -1) return;

  const snapshot = cloneStoreSnapshot();
  const [q] = store[d].queue.splice(idx, 1);
  const dateStr = todayIso();
  const tempId = 'optimistic-' + Date.now();

  const optimisticEntry = {
    id: tempId,
    title: q.title,
    creator: q.creator,
    year: q.year,
    score: q.criticScore || 90,
    lastDate: dateStr,
    format: q.format,
    owned: ['Vinyl', 'CD', '4K UHD', 'Blu-ray', 'Hardcover', 'Paperback', 'PS5 / Physical', 'Switch Physical'].includes(q.format),
    genres: ['Curated Pick'],
    palette: q.palette ?? 0
  };
  if (d === 'music') optimisticEntry.plays = 1;
  if (d === 'watch') { optimisticEntry.mediaType = q.mediaType || 'Movie'; optimisticEntry.watches = 1; optimisticEntry.watchDates = [dateStr]; }
  if (d === 'books') { optimisticEntry.pages = q.pages || 320; optimisticEntry.reads = 1; optimisticEntry.readDates = [dateStr]; }
  if (d === 'games') { optimisticEntry.hours = 1.5; optimisticEntry.status = 'Playing'; optimisticEntry.purchaseDate = dateStr; optimisticEntry.dlcs = []; }

  store[d].items.unshift(optimisticEntry);
  uiState.subtab = 'catalog';
  syncChromeAndRender();

  try {
    const { promotedItem } = await libraryApi.promoteQueueItem(d, qId, { date: dateStr });
    const replaceIdx = store[d].items.findIndex(x => x.id === tempId);
    if (replaceIdx !== -1) store[d].items[replaceIdx] = promotedItem;
    setServerStatus(true);
    hideErrorBanner();
    showToast(`Moved "${promotedItem.title}" into your ${domainMeta[d].catalogLabel}.`);
    syncChromeAndRender();
  } catch (err) {
    store = snapshot;
    uiState.subtab = 'queue';
    syncChromeAndRender();
    handleApiError(err, 'Failed to move item to catalog.');
  }
}

function renderEditDlcList(dlcs) {
  const container = document.getElementById('f-dlc-list');
  if (!dlcs.length) {
    container.innerHTML = `<div class="text-[11px] text-neutral-500 italic">No expansions/DLCs linked.</div>`;
    return;
  }
  container.innerHTML = dlcs.map((dlc, idx) => `
    <div class="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-canvas border border-stroke text-[11px]">
      <span class="text-neutral-200 truncate">${dlc.title} <span class="text-neutral-500 font-mono">(${dlc.score ?? '—'})</span></span>
      <button type="button" data-remove-dlc="${idx}" class="text-neutral-400 hover:text-red-300 px-1">✕</button>
    </div>
  `).join('');
}

function renderEditWatchDates(dates) {
  const container = document.getElementById('f-watch-dates-list');
  if (!dates.length) {
    container.innerHTML = `<span class="text-[11px] text-neutral-500 italic">No watch dates logged.</span>`;
    return;
  }
  container.innerHTML = dates.map((dt, idx) => `
    <span class="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-canvas border border-stroke font-mono text-[10px] text-neutral-300 tabular-nums">
      ${dt}
      <button type="button" data-remove-watch-date="${idx}" class="text-neutral-500 hover:text-red-300">x</button>
    </span>
  `).join('');
}

function openEditModal(id) {
  const d = uiState.domain;
  const meta = domainMeta[d];
  const item = store[d].items.find(x => x.id === id);
  if (!item) return;

  uiState.editingId = id;
  uiState.editingDlcs = structuredClone(item.dlcs || []);
  uiState.editingWatchDates = [...(item.watchDates || [])];
  document.getElementById('modal-art').innerHTML = renderLargeCoverArt(item.title, item.palette, item.coverUrl);
  document.getElementById('modal-domain-pill').textContent = `${meta.name} Entry`;
  document.getElementById('modal-header-title').textContent = item.title;
  document.getElementById('f-title').value = item.title;
  document.getElementById('f-year').value = item.year || '';
  document.getElementById('f-creator-label').textContent = meta.creatorLabel;
  document.getElementById('f-creator').value = item.creator || '';

  const fmtSel = document.getElementById('f-format');
  fmtSel.innerHTML = meta.formats.map(f => `<option value="${f}">${f}</option>`).join('');
  fmtSel.value = meta.formats.includes(item.format) ? item.format : meta.formats[0];

  document.getElementById('f-score').value = item.score ?? '';
  document.getElementById('f-count-label').textContent = meta.countLabel;
  document.getElementById('f-count').value = d === 'music' ? item.plays : d === 'watch' ? item.watches : d === 'books' ? item.reads : item.hours;
  document.getElementById('f-date-label').textContent = meta.dateLabel;
  document.getElementById('f-date').value = item.lastDate || '';
  document.getElementById('f-genres').value = (item.genres || []).join(', ');
  document.getElementById('f-owned').checked = Boolean(item.owned);

  const gameExtra = document.getElementById('f-game-extra');
  const watchExtra = document.getElementById('f-watch-extra');
  const booksExtra = document.getElementById('f-books-extra');

  gameExtra.classList.toggle('hidden', d !== 'games');
  watchExtra.classList.toggle('hidden', d !== 'watch');
  booksExtra.classList.toggle('hidden', d !== 'books');

  if (d === 'games') {
    document.getElementById('f-purchase-date').value = item.purchaseDate || '';
    document.getElementById('f-status').value = item.status || 'Backlog';
    renderEditDlcList(uiState.editingDlcs);
  } else if (d === 'watch') {
    document.getElementById('f-media-type').value = item.mediaType || 'Movie';
    document.getElementById('f-progress').value = item.progress || '';
    document.getElementById('f-new-watch-date').value = todayIso();
    renderEditWatchDates(uiState.editingWatchDates);
  } else if (d === 'books') {
    document.getElementById('f-pages').value = item.pages || 256;
  }

  document.getElementById('modal-live-dust').textContent = computeDustScore(d, item);
  document.getElementById('edit-modal').classList.remove('hidden');
}

// =========================================================================
// INITIAL HYDRATION & EVENT WIRING
// =========================================================================
async function hydrateFromServer() {
  setServerStatus(true, 'Syncing...');
  try {
    const data = await libraryApi.getState();
    store = data;
    setServerStatus(true, 'SQLite Online');
    hideErrorBanner();
    syncChromeAndRender();
  } catch (err) {
    handleApiError(err, 'Could not load library from server.');
    syncChromeAndRender();
  }
}

// Clickable column header sorting
document.getElementById('catalog-thead').addEventListener('click', (e) => {
  const th = e.target.closest('th[data-sort]');
  if (!th) return;
  const key = th.dataset.sort;
  if (uiState.sortBy === key) {
    uiState.sortDir = uiState.sortDir === 'desc' ? 'asc' : 'desc';
  } else {
    uiState.sortBy = key;
    uiState.sortDir = key === 'title' ? 'asc' : 'desc';
  }
  const sel = document.getElementById('sort-select');
  if ([...sel.options].some(o => o.value === key)) sel.value = key;
  renderCatalog();
});

// Watch dates editor inside Edit modal
document.getElementById('btn-add-watch-date').onclick = () => {
  const dt = document.getElementById('f-new-watch-date').value;
  if (!dt) return;
  uiState.editingWatchDates.push(dt);
  uiState.editingWatchDates.sort();
  renderEditWatchDates(uiState.editingWatchDates);
};

document.getElementById('f-watch-dates-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-remove-watch-date]');
  if (!btn) return;
  uiState.editingWatchDates.splice(Number(btn.dataset.removeWatchDate), 1);
  renderEditWatchDates(uiState.editingWatchDates);
});

// Delegated clicks for catalog, tierlist, and queue
document.getElementById('catalog-tbody').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const { action, id } = btn.dataset;
  if (action === 'log') quickIncrement(id);
  else if (action === 'edit') openEditModal(id);
  else if (action === 'toggle-dlc') {
    if (uiState.collapsedDlcParents.has(id)) uiState.collapsedDlcParents.delete(id);
    else uiState.collapsedDlcParents.add(id);
    renderCatalog();
  }
});

document.getElementById('tierlist-rows').addEventListener('click', (e) => {
  const tile = e.target.closest('[data-action="edit"]');
  if (tile) openEditModal(tile.dataset.id);
});

document.getElementById('queue-grid').addEventListener('click', async (e) => {
  const promoteBtn = e.target.closest('button[data-action="promote"]');
  if (promoteBtn) {
    promoteQueueItem(promoteBtn.dataset.id);
    return;
  }
  const removeBtn = e.target.closest('button[data-action="remove-queue"]');
  if (removeBtn) {
    const d = uiState.domain;
    const qId = removeBtn.dataset.id;
    const snapshot = cloneStoreSnapshot();
    store[d].queue = store[d].queue.filter(q => q.id !== qId);
    syncChromeAndRender();
    try {
      await libraryApi.deleteQueueItem(d, qId);
      showToast('Removed item from queue.');
    } catch (err) {
      store = snapshot;
      syncChromeAndRender();
      handleApiError(err, 'Failed to remove queue item.');
    }
  }
});

// DLC editor inside Edit modal
document.getElementById('btn-add-dlc').onclick = () => {
  const titleEl = document.getElementById('f-new-dlc-title');
  const scoreEl = document.getElementById('f-new-dlc-score');
  const title = titleEl.value.trim();
  if (!title) return;
  uiState.editingDlcs = uiState.editingDlcs || [];
  uiState.editingDlcs.push({
    id: `dlc-${Date.now()}`,
    title,
    year: new Date().getFullYear(),
    score: scoreEl.value ? Number(scoreEl.value) : null,
    status: 'Backlog',
    format: 'DLC'
  });
  titleEl.value = '';
  scoreEl.value = '';
  renderEditDlcList(uiState.editingDlcs);
};

document.getElementById('f-dlc-list').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-remove-dlc]');
  if (!btn) return;
  const idx = Number(btn.dataset.removeDlc);
  uiState.editingDlcs.splice(idx, 1);
  renderEditDlcList(uiState.editingDlcs);
});

// Edit form submit (Optimistic)
document.getElementById('edit-form').onsubmit = async (e) => {
  e.preventDefault();
  const d = uiState.domain;
  const id = uiState.editingId;
  const idx = store[d].items.findIndex(x => x.id === id);
  if (idx === -1) return;

  const snapshot = cloneStoreSnapshot();
  const item = store[d].items[idx];

  const rawScore = document.getElementById('f-score').value.trim();
  const patch = {
    title: document.getElementById('f-title').value.trim() || item.title,
    year: Number(document.getElementById('f-year').value) || item.year,
    creator: document.getElementById('f-creator').value.trim() || item.creator,
    format: document.getElementById('f-format').value,
    score: rawScore === '' ? null : Math.min(100, Math.max(0, Number(rawScore))),
    lastDate: document.getElementById('f-date').value || item.lastDate,
    genres: document.getElementById('f-genres').value.split(',').map(s => s.trim()).filter(Boolean)
  };
  patch.owned = document.getElementById('f-owned').checked;

  const cnt = Math.max(0, Number(document.getElementById('f-count').value) || 0);
  if (d === 'music') patch.plays = cnt;
  else if (d === 'watch') {
    patch.watches = cnt;
    patch.mediaType = document.getElementById('f-media-type').value;
    patch.progress = document.getElementById('f-progress').value.trim() || null;
    patch.watchDates = uiState.editingWatchDates || item.watchDates || [];
    if (patch.watchDates.length) {
      patch.lastDate = patch.watchDates[patch.watchDates.length - 1];
    }
  } else if (d === 'books') {
    patch.reads = cnt;
    patch.pages = Number(document.getElementById('f-pages').value) || item.pages || 256;
  } else {
    patch.hours = cnt;
    patch.purchaseDate = document.getElementById('f-purchase-date').value || item.purchaseDate;
    patch.status = document.getElementById('f-status').value;
    patch.dlcs = uiState.editingDlcs || item.dlcs || [];
  }

  Object.assign(item, patch);
  document.getElementById('edit-modal').classList.add('hidden');
  syncChromeAndRender();

  try {
    const { item: serverItem } = await libraryApi.updateItem(d, id, patch);
    const curIdx = store[d].items.findIndex(x => x.id === id);
    if (curIdx !== -1) store[d].items[curIdx] = serverItem;
    setServerStatus(true);
    hideErrorBanner();
    showToast(`Saved changes to "${serverItem.title}".`);
    syncChromeAndRender();
  } catch (err) {
    store = snapshot;
    syncChromeAndRender();
    handleApiError(err, 'Failed to save changes.');
  }
};

// Delete item (Optimistic)
document.getElementById('btn-modal-delete').onclick = async () => {
  const d = uiState.domain;
  const id = uiState.editingId;
  const idx = store[d].items.findIndex(x => x.id === id);
  if (idx === -1) return;

  const snapshot = cloneStoreSnapshot();
  const [removed] = store[d].items.splice(idx, 1);
  document.getElementById('edit-modal').classList.add('hidden');
  syncChromeAndRender();

  try {
    await libraryApi.deleteItem(d, id);
    setServerStatus(true);
    hideErrorBanner();
    showToast(`Removed "${removed.title}" from ${domainMeta[d].name}.`);
  } catch (err) {
    store = snapshot;
    syncChromeAndRender();
    handleApiError(err, 'Failed to delete item.');
  }
};

// Domain & Subtab switchers
document.querySelectorAll('.domain-btn').forEach(btn => {
  btn.onclick = () => {
    uiState.domain = btn.dataset.domain;
    uiState.preset = 'all';
    uiState.formatFilter = 'all';
    uiState.search = '';
    document.getElementById('search-input').value = '';
    syncChromeAndRender();
  };
});

document.querySelectorAll('.subtab-btn').forEach(btn => {
  btn.onclick = () => {
    uiState.subtab = btn.dataset.subtab;
    syncChromeAndRender();
  };
});

// Filters
document.getElementById('search-input').oninput = (e) => { uiState.search = e.target.value; syncChromeAndRender(); };
document.getElementById('sort-select').onchange = (e) => { uiState.sortBy = e.target.value; syncChromeAndRender(); };
document.getElementById('format-filter').onchange = (e) => { uiState.formatFilter = e.target.value; syncChromeAndRender(); };
document.getElementById('min-score-input').oninput = (e) => { uiState.minScore = Number(e.target.value) || 0; syncChromeAndRender(); };
document.getElementById('min-year-input').oninput = (e) => { uiState.minYear = e.target.value; syncChromeAndRender(); };
document.getElementById('max-year-input').oninput = (e) => { uiState.maxYear = e.target.value; syncChromeAndRender(); };
document.getElementById('btn-reset-filters').onclick = () => {
  uiState.preset = 'all';
  uiState.formatFilter = 'all';
  uiState.minScore = 0;
  uiState.minYear = '';
  uiState.maxYear = '';
  uiState.search = '';
  document.getElementById('search-input').value = '';
  document.getElementById('min-score-input').value = 0;
  document.getElementById('min-year-input').value = '';
  document.getElementById('max-year-input').value = '';
  syncChromeAndRender();
};

// Drawer, Toast, Error Banner
document.getElementById('btn-toggle-drawer').onclick = () => document.getElementById('sync-drawer').classList.toggle('hidden');
document.getElementById('btn-close-drawer').onclick = () => document.getElementById('sync-drawer').classList.add('hidden');
document.getElementById('btn-dismiss-toast').onclick = () => document.getElementById('toast-banner').classList.add('hidden');
document.getElementById('btn-dismiss-error').onclick = hideErrorBanner;
document.getElementById('btn-retry-connection').onclick = hydrateFromServer;
document.getElementById('btn-domain-enrich').onclick = async () => {
  const d = uiState.domain;
  if (d === 'games') {
    try {
      showToast('Syncing Steam library using STEAM_ID...');
      const res = await libraryApi.syncSteamLibrary({ importNew: true });
      if (res.state) store = res.state;
      syncChromeAndRender();
      showToast(`Steam sync: ${res.updated} updated, ${res.imported || 0} imported (${res.ownedCount} owned).`);
    } catch (err) {
      handleApiError(err, 'Steam sync failed.');
    }
    return;
  }
  try {
    showToast(`Enriching existing ${domainMeta[d].name} items (covers, years, genres)...`);
    const res = await libraryApi.enrichDomain(d);
    if (res.state) store = res.state;
    syncChromeAndRender();
    showToast(`Enriched ${res.updated} of ${res.checked} ${domainMeta[d].name} items.`);
  } catch (err) {
    handleApiError(err, 'Metadata enrichment failed.');
  }
};

// Export & Import JSON
document.getElementById('btn-export-json').onclick = async () => {
  try {
    const { blob, filename } = await libraryApi.exportSnapshot();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Exported unified v4 snapshot (${filename}).`);
  } catch (err) {
    handleApiError(err, 'Export failed.');
  }
};

document.getElementById('btn-import-json').onclick = () => {
  document.getElementById('import-file-input').click();
};

document.getElementById('import-file-input').onchange = async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = await libraryApi.importSnapshot(parsed, 'merge');
    if (res.state) store = res.state;
    setServerStatus(true);
    hideErrorBanner();
    showToast(`Imported ${res.imported.items} items & ${res.imported.queue} queue entries into SQLite.`);
    syncChromeAndRender();
  } catch (err) {
    handleApiError(err, 'Import failed — check JSON format.');
  }
};

// Dust Score info modal
document.getElementById('btn-dust-info').onclick = () => document.getElementById('dust-info-modal').classList.remove('hidden');
document.getElementById('btn-dust-info-close').onclick = () => document.getElementById('dust-info-modal').classList.add('hidden');
document.getElementById('btn-dust-info-ok').onclick = () => document.getElementById('dust-info-modal').classList.add('hidden');

// Edit modal close
document.getElementById('btn-modal-close').onclick = () => document.getElementById('edit-modal').classList.add('hidden');
document.getElementById('btn-modal-cancel').onclick = () => document.getElementById('edit-modal').classList.add('hidden');

// Quick Add modal + Server Metadata Auto-Fetch
function resetQaFields(dom) {
  document.getElementById('qa-title').value = '';
  document.getElementById('qa-creator').value = '';
  document.getElementById('qa-year').value = '';
  document.getElementById('qa-score').value = '';
  document.getElementById('qa-format').value = dom === 'books' ? 'Paperback' : 'Digital';
  document.getElementById('qa-status-label').textContent = 'Enter details or Auto-Fetch';
  document.getElementById('qa-source-label').textContent = 'Server-backed';
  uiState.qaGenres = [];
  uiState.qaExtra = {};
}

document.getElementById('btn-quick-add-open').onclick = () => {
  const dom = uiState.domain === 'games' ? 'music' : uiState.domain;
  document.getElementById('qa-domain').value = dom;
  document.getElementById('qa-query').value = '';
  resetQaFields(dom);
  document.getElementById('quick-add-modal').classList.remove('hidden');
};
document.getElementById('qa-domain').onchange = (e) => resetQaFields(e.target.value);
document.getElementById('btn-qa-close').onclick = () => document.getElementById('quick-add-modal').classList.add('hidden');
document.getElementById('btn-qa-cancel').onclick = () => document.getElementById('quick-add-modal').classList.add('hidden');

document.getElementById('btn-qa-fetch').onclick = async () => {
  const dom = document.getElementById('qa-domain').value;
  const q = document.getElementById('qa-query').value.trim();
  if (!q) {
    showToast('Enter a title to search metadata.');
    return;
  }

  const btn = document.getElementById('btn-qa-fetch');
  btn.disabled = true;
  btn.textContent = 'Searching...';
  document.getElementById('qa-status-label').textContent = 'Querying server...';

  try {
    const res = await libraryApi.lookupMetadata(dom, q);
    const first = res.results?.[0];
    if (first) {
      document.getElementById('qa-title').value = first.title || q;
      document.getElementById('qa-creator').value = first.creator || 'Unknown';
      if (first.year) document.getElementById('qa-year').value = first.year;
      if (first.format) document.getElementById('qa-format').value = first.format;
      uiState.qaGenres = first.genres || [];
      uiState.qaExtra = {
        coverUrl: first.coverUrl || null,
        pages: first.pages,
        mediaType: first.mediaType
      };
      document.getElementById('qa-status-label').textContent = `Matched: ${first.title}`;
      document.getElementById('qa-source-label').textContent = first.source || 'Server';
      showToast(res.hint ? `${first.source}: ${res.hint}` : `Fetched metadata from ${first.source || 'server'}.`);
    } else {
      document.getElementById('qa-title').value = q;
      document.getElementById('qa-status-label').textContent = 'No match — enter manually';
      showToast(res.hint || 'No upstream match found; you can still add manually.');
    }
  } catch (err) {
    document.getElementById('qa-title').value = q;
    document.getElementById('qa-status-label').textContent = 'Lookup unavailable — manual entry';
    handleApiError(err, 'Metadata lookup failed.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Auto-Fetch';
  }
};

document.getElementById('btn-qa-submit').onclick = async () => {
  const dom = document.getElementById('qa-domain').value;
  const title = document.getElementById('qa-title').value.trim() || 'Untitled Entry';
  const creator = document.getElementById('qa-creator').value.trim() || 'Unknown';
  const yearVal = document.getElementById('qa-year').value.trim();
  const year = yearVal ? Number(yearVal) : null;
  const scoreVal = document.getElementById('qa-score').value.trim();
  const score = scoreVal !== '' ? Math.min(100, Math.max(0, Number(scoreVal))) : null;
  const format = document.getElementById('qa-format').value.trim() || 'Digital';
  const owned = ['Vinyl', 'CD', '4K UHD', 'Blu-ray', 'Hardcover', 'Paperback', 'PS5 / Physical', 'Switch Physical'].includes(format);
  const dateStr = todayIso();

  const snapshot = cloneStoreSnapshot();
  const tempId = 'optimistic-' + Date.now();
  const extra = uiState.qaExtra || {};
  const payload = {
    title,
    creator,
    year,
    score,
    lastDate: dateStr,
    format,
    owned,
    coverUrl: extra.coverUrl || null,
    genres: uiState.qaGenres.length ? uiState.qaGenres : [],
    palette: Math.floor(Math.random() * 6)
  };
  if (dom === 'music') payload.plays = 1;
  if (dom === 'watch') { payload.mediaType = extra.mediaType || 'Movie'; payload.watches = 1; payload.watchDates = [dateStr]; }
  if (dom === 'books') { payload.pages = extra.pages || 256; payload.reads = 1; payload.readDates = [dateStr]; }

  store[dom].items.unshift({ id: tempId, ...payload });
  uiState.domain = dom;
  uiState.subtab = 'catalog';
  document.getElementById('quick-add-modal').classList.add('hidden');
  syncChromeAndRender();

  try {
    const { item: serverItem } = await libraryApi.createItem(dom, payload);
    const idx = store[dom].items.findIndex(x => x.id === tempId);
    if (idx !== -1) store[dom].items[idx] = serverItem;
    setServerStatus(true);
    hideErrorBanner();
    showToast(`Added "${serverItem.title}" to ${domainMeta[dom].name} (saved to SQLite).`);
    syncChromeAndRender();
  } catch (err) {
    store = snapshot;
    syncChromeAndRender();
    handleApiError(err, 'Failed to add item.');
  }
};

// Sync Drawer card actions & Domain Importer
let activeImportMode = null;

function openDomainImportModal(mode) {
  activeImportMode = mode;
  const titles = {
    'import-aoty': ['Import AOTY Ratings & Spin List', 'Paste or upload JSON exported from your Album of the Year bookmarklet.'],
    'import-trakt': ['Import Trakt JSON', 'Paste or upload a Trakt history, ratings, or watchlist JSON array.'],
    'import-books': ['Import Goodreads / StoryGraph CSV', 'Paste or upload your Goodreads or StoryGraph library CSV export.']
  };
  document.getElementById('di-title').textContent = titles[mode][0];
  document.getElementById('di-desc').textContent = titles[mode][1];
  document.getElementById('di-textarea').value = '';
  document.getElementById('di-file-input').value = '';
  document.getElementById('domain-import-modal').classList.remove('hidden');
}

document.getElementById('di-file-input').onchange = async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  document.getElementById('di-textarea').value = await file.text();
};

document.getElementById('btn-di-close').onclick = () => document.getElementById('domain-import-modal').classList.add('hidden');
document.getElementById('btn-di-cancel').onclick = () => document.getElementById('domain-import-modal').classList.add('hidden');

document.getElementById('btn-di-submit').onclick = async () => {
  const raw = document.getElementById('di-textarea').value.trim();
  if (!raw) {
    showToast('Paste or select a file first.');
    return;
  }
  try {
    let res;
    if (activeImportMode === 'import-aoty') {
      res = await libraryApi.importAoty(JSON.parse(raw));
    } else if (activeImportMode === 'import-trakt') {
      res = await libraryApi.importTrakt(JSON.parse(raw));
    } else if (activeImportMode === 'import-books') {
      res = await libraryApi.importBooksCsv(raw);
    }
    if (res?.state) store = res.state;
    document.getElementById('domain-import-modal').classList.add('hidden');
    syncChromeAndRender();
    showToast(`Imported ${res?.imported ?? 0} entries into SQLite.`);
  } catch (err) {
    handleApiError(err, 'Import failed — check your file format.');
  }
};

document.getElementById('drawer-cards').addEventListener('click', async (e) => {
  const btn = e.target.closest('button[data-drawer-action]');
  if (!btn) return;
  const action = btn.dataset.drawerAction;

  if (action === 'import-aoty' || action === 'import-trakt' || action === 'import-books') {
    openDomainImportModal(action);
  } else if (action === 'enrich-music' || action === 'enrich-watch' || action === 'enrich-books') {
    const dom = action.replace('enrich-', '');
    try {
      showToast(`Enriching existing ${domainMeta[dom].name} items...`);
      const res = await libraryApi.enrichDomain(dom);
      if (res.state) store = res.state;
      syncChromeAndRender();
      showToast(`Enriched ${res.updated} of ${res.checked} ${domainMeta[dom].name} items.`);
    } catch (err) {
      handleApiError(err, 'Metadata enrichment failed.');
    }
  } else if (action === 'sync-steam' || action === 'sync-steam-all') {
    try {
      const importNew = action === 'sync-steam-all';
      showToast(importNew ? 'Syncing & importing Steam library...' : 'Updating Steam playtime hours...');
      const res = await libraryApi.syncSteamLibrary({ importNew });
      if (res.state) store = res.state;
      syncChromeAndRender();
      showToast(`Steam sync: ${res.updated} updated, ${res.imported || 0} imported (${res.ownedCount} owned).`);
    } catch (err) {
      handleApiError(err, 'Steam sync failed.');
    }
  }
});

// Add to Queue from Queue tab (uses Quick-Add modal)
document.getElementById('btn-queue-add-open').onclick = async () => {
  const title = window.prompt(`Add to ${domainMeta[uiState.domain].queueLabel} — Title:`);
  if (!title || !title.trim()) return;
  const creator = window.prompt('Artist / Director / Author / Developer:', 'Unknown') || 'Unknown';
  const d = uiState.domain;
  const snapshot = cloneStoreSnapshot();
  const tempId = 'q-opt-' + Date.now();
  const payload = {
    title: title.trim(),
    creator: creator.trim(),
    format: domainMeta[d].formats[0],
    note: 'Added to queue',
    palette: Math.floor(Math.random() * 6)
  };
  store[d].queue.push({ id: tempId, ...payload });
  syncChromeAndRender();
  try {
    const { queueItem } = await libraryApi.addQueueItem(d, payload);
    const idx = store[d].queue.findIndex(q => q.id === tempId);
    if (idx !== -1) store[d].queue[idx] = queueItem;
    syncChromeAndRender();
    showToast(`Added "${queueItem.title}" to ${domainMeta[d].queueLabel}.`);
  } catch (err) {
    store = snapshot;
    syncChromeAndRender();
    handleApiError(err, 'Failed to add to queue.');
  }
};

// Boot
hydrateFromServer();
