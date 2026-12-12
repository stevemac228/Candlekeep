/**
 * Dust Collector — Client Data-Access Layer
 * Decouples views/components from HTTP transport & server error handling.
 */

export class ApiError extends Error {
  constructor(message, { status = 0, isNetworkError = false, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
    this.details = details;
  }
}

const DEFAULT_BASE_URL = '/api';

async function request(path, options = {}, baseUrl = DEFAULT_BASE_URL) {
  const url = `${baseUrl}${path}`;
  const config = {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    },
    ...options
  };

  let res;
  try {
    res = await fetch(url, config);
  } catch (err) {
    throw new ApiError(
      'Home server unreachable. Check that the Dust Collector server is running.',
      { status: 0, isNetworkError: true, details: err.message }
    );
  }

  let body = null;
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      body = await res.json();
    } catch {
      body = null;
    }
  }

  if (!res.ok) {
    const msg = body?.error || `Server error (${res.status})`;
    throw new ApiError(msg, { status: res.status, isNetworkError: false, details: body });
  }

  return body;
}

export const libraryApi = {
  checkHealth() {
    return request('/health');
  },

  getState() {
    return request('/state');
  },

  createItem(domain, payload) {
    return request(`/${encodeURIComponent(domain)}/items`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  updateItem(domain, id, patch) {
    return request(`/${encodeURIComponent(domain)}/items/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch)
    });
  },

  logSession(domain, id, payload = {}) {
    return request(`/${encodeURIComponent(domain)}/items/${encodeURIComponent(id)}/log`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  deleteItem(domain, id) {
    return request(`/${encodeURIComponent(domain)}/items/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  addQueueItem(domain, payload) {
    return request(`/${encodeURIComponent(domain)}/queue`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  deleteQueueItem(domain, id) {
    return request(`/${encodeURIComponent(domain)}/queue/${encodeURIComponent(id)}`, {
      method: 'DELETE'
    });
  },

  promoteQueueItem(domain, id, payload = {}) {
    return request(`/${encodeURIComponent(domain)}/queue/${encodeURIComponent(id)}/promote`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  lookupMetadata(domain, query) {
    return request(`/lookup/${encodeURIComponent(domain)}?q=${encodeURIComponent(query)}`);
  },

  syncSteamLibrary({ steamId, importNew = true } = {}) {
    return request('/lookup/games/sync-steam', {
      method: 'POST',
      body: JSON.stringify({ ...(steamId ? { steamId } : {}), importNew })
    });
  },

  enrichDomain(domain) {
    return request(`/lookup/${encodeURIComponent(domain)}/enrich`, { method: 'POST', body: '{}' });
  },

  importAoty(data) {
    return request('/import/aoty', { method: 'POST', body: JSON.stringify(data) });
  },

  importTrakt(data) {
    return request('/import/trakt', { method: 'POST', body: JSON.stringify(data) });
  },

  importBooksCsv(csv) {
    return request('/import/books', { method: 'POST', body: JSON.stringify({ csv }) });
  },

  async exportSnapshot() {
    let res;
    try {
      res = await fetch(`${DEFAULT_BASE_URL}/export`);
    } catch (err) {
      throw new ApiError(
        'Home server unreachable during export.',
        { status: 0, isNetworkError: true, details: err.message }
      );
    }
    if (!res.ok) {
      throw new ApiError(`Export failed (${res.status})`, { status: res.status });
    }
    const blob = await res.blob();
    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `dust-collector-backup-${new Date().toISOString().slice(0, 10)}.json`;
    return { blob, filename };
  },

  importSnapshot(jsonData, mode = 'merge') {
    return request('/import', {
      method: 'POST',
      body: JSON.stringify({ ...jsonData, mode })
    });
  }
};
