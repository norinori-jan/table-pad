(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MusicPromptResearchAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  function create(options) {
    options = options || {};
    const endpoint = String(options.endpoint || '').trim();
    const getHeaders = typeof options.getHeaders === 'function' ? options.getHeaders : function () { return {}; };
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 45000;
    async function analyze(originalText, context) {
      if (!endpoint) throw new Error('AI_ENDPOINT_NOT_CONFIGURED');
      if (typeof fetch !== 'function') throw new Error('FETCH_UNAVAILABLE');
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      const startedAt = new Date().toISOString();
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, getHeaders()),
          body: JSON.stringify({
            task: 'music-prompt-research-analysis',
            schemaVersion: 'music-prompt-research-v2',
            originalText: String(originalText),
            context: context || {}
          }),
          signal: controller ? controller.signal : undefined
        });
        if (!response.ok) throw new Error('AI_HTTP_' + response.status);
        const payload = await response.json();
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('AI_RESPONSE_INVALID');
        return { payload, startedAt, finishedAt: new Date().toISOString(), status: 'received' };
      } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('AI_TIMEOUT');
        throw error;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    return { analyze };
  }
  return { create };
});