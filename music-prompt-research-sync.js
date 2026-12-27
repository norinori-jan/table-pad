(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MusicPromptResearchSync = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const MAX_BYTES = 1500000;

  function endpointUrl(base) {
    const value = String(base || '').trim();
    if (!value) throw new Error('SYNC_ENDPOINT_REQUIRED');
    let url;
    try { url = new URL(value); } catch (_) { throw new Error('SYNC_ENDPOINT_INVALID'); }
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      throw new Error('SYNC_HTTPS_REQUIRED');
    }
    url.pathname = url.pathname.replace(/\/+$/, '') + '/research-sync';
    url.search = '';
    url.hash = '';
    return url.toString();
  }

  function create(options) {
    options = options || {};
    const fetcher = options.fetch || (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    if (!fetcher) throw new Error('FETCH_UNAVAILABLE');
    const url = endpointUrl(options.endpoint);
    const token = String(options.token || '').trim();
    if (!token) throw new Error('SYNC_TOKEN_REQUIRED');

    async function request(method, body) {
      const headers = { Authorization: 'Bearer ' + token };
      const init = { method, headers };
      if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
        init.body = JSON.stringify(body);
        if (new TextEncoder().encode(init.body).byteLength > MAX_BYTES) throw new Error('SYNC_PAYLOAD_TOO_LARGE');
      }
      let response;
      try { response = await fetcher(url, init); }
      catch (cause) {
        const error = new Error('SYNC_NETWORK_ERROR');
        error.cause = cause;
        throw error;
      }
      let payload;
      try { payload = await response.json(); }
      catch (_) { throw new Error('SYNC_INVALID_RESPONSE'); }
      if (!response.ok) {
        const error = new Error(payload && payload.error || 'SYNC_HTTP_' + response.status);
        error.status = response.status;
        error.payload = payload;
        throw error;
      }
      return payload;
    }

    return {
      endpoint: url,
      get() {
        return request('GET');
      },
      put(expectedRevision, data) {
        if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
          throw new Error('SYNC_INVALID_EXPECTED_REVISION');
        }
        if (!data || typeof data !== 'object' || Array.isArray(data) ||
            data.storageVersion !== 1 || !Array.isArray(data.records)) {
          throw new Error('SYNC_INVALID_ENVELOPE');
        }
        for (const key of ['series', 'generationObservations', 'analysisCandidates']) {
          if (data[key] !== undefined && !Array.isArray(data[key])) {
            throw new Error('SYNC_INVALID_ENVELOPE');
          }
        }
        return request('PUT', { expectedRevision, data });
      }
    };
  }

  return { MAX_BYTES, endpointUrl, create };
});
