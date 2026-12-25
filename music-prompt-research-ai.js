(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MusicPromptResearchAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const WORKER_PATHS = Object.freeze({
    gemini: '/gemini-proxy',
    claude: '/claude-proxy',
    openai: '/openai-proxy'
  });
  const MAX_PROMPT_CODE_POINTS = 4000;
  const SYSTEM_PROMPT = [
    'You analyze music-production prompts for a research ledger. Return ONLY one JSON object, no markdown, with shape {"summary":"...","facts":[...]}.',
    'Each fact must contain category, field, value, confidence, sourceText, sourceSpan, note. Allowed categories: interpretation, suggestion, unresolved. Never emit explicit facts; the app records literal prompt facts separately.',
    'Interpretation must be traceable to an exact contiguous substring of the supplied originalText. sourceSpan uses zero-based Unicode code-point offsets {start,end}; sourceText must exactly equal that substring. If no exact evidence exists, use suggestion and set sourceText/sourceSpan to empty/null.',
    'Suggestion is a creative proposal, not a fact from the prompt. Unresolved must include a concise question. Do not invent BPM, key, meter, instruments, lyrics, structure, or artist references.',
    'Use concise field paths such as design.tempo, design.meter, design.genre, design.instruments, design.sections, design.vocal. Do not include designPatch. Distinguish instruments, performance roles, environmental sounds, sound effects, and recording texture. Keep lyric content separate from composition/arrangement.'
  ].join(' ');
  function create(options) {
    options = options || {};
    const endpoint = String(options.endpoint || '').trim();
    const transport = options.transport === 'cloudflare-worker' ? 'cloudflare-worker' : 'generic';
    const provider = String(options.provider || 'gemini').toLowerCase();
    const getHeaders = typeof options.getHeaders === 'function' ? options.getHeaders : function () { return {}; };
    const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : 45000;
    function validateEndpoint(value) {
      let parsed;
      try { parsed = new URL(value); } catch (_) { throw new Error('AI_ENDPOINT_INVALID_URL'); }
      if (parsed.username || parsed.password) throw new Error('AI_ENDPOINT_CREDENTIALS_NOT_ALLOWED');
      const localHost = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]';
      if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && localHost)) throw new Error('AI_ENDPOINT_HTTPS_REQUIRED');
      return parsed;
    }
    function workerRequestUrl(base) {
      if (!WORKER_PATHS[provider]) throw new Error('AI_PROVIDER_UNSUPPORTED');
      const parsed = validateEndpoint(base);
      if (parsed.pathname !== '/' && parsed.pathname !== '') throw new Error('AI_WORKER_BASE_URL_MUST_NOT_INCLUDE_PATH');
      parsed.pathname = WORKER_PATHS[provider];
      parsed.search = '';
      parsed.hash = '';
      return parsed.href;
    }
    function parseJsonText(text) {
      let value = String(text || '').trim();
      value = value.replace(/^\uFEFF/, '');
      if (value.startsWith('```')) value = value.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
      const first = value.indexOf('{');
      const last = value.lastIndexOf('}');
      if (first < 0 || last < first) throw new Error('AI_RESPONSE_JSON_NOT_FOUND');
      let parsed;
      try { parsed = JSON.parse(value.slice(first, last + 1)); }
      catch (_) { throw new Error('AI_RESPONSE_JSON_INVALID'); }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('AI_RESPONSE_INVALID');
      return parsed;
    }
    function extractProviderText(payload) {
      if (payload && payload.error) {
        const message = typeof payload.error === 'string' ? payload.error : payload.error.message;
        throw new Error('AI_PROVIDER_ERROR' + (message ? ': ' + String(message).slice(0, 240) : ''));
      }
      if (provider === 'gemini') {
        const parts = payload && payload.candidates && payload.candidates[0] && payload.candidates[0].content && payload.candidates[0].content.parts;
        if (Array.isArray(parts)) return parts.map(part => part && part.text || '').join('\n');
      }
      if (provider === 'claude') {
        if (Array.isArray(payload && payload.content)) return payload.content.filter(part => part && part.type === 'text').map(part => part.text || '').join('\n');
      }
      if (provider === 'openai') {
        const choice = payload && payload.choices && payload.choices[0];
        if (choice && choice.message) return choice.message.content;
      }
      throw new Error('AI_PROVIDER_RESPONSE_UNSUPPORTED');
    }
    async function analyze(originalText, context) {
      if (!endpoint) throw new Error('AI_ENDPOINT_NOT_CONFIGURED');
      const original = String(originalText == null ? '' : originalText);
      if (transport === 'cloudflare-worker' && Array.from(original).length > MAX_PROMPT_CODE_POINTS) {
        throw new Error('AI_PROMPT_TOO_LONG: maximum 4000 Unicode code points for this Worker');
      }
      if (transport === 'cloudflare-worker' && !WORKER_PATHS[provider]) throw new Error('AI_PROVIDER_UNSUPPORTED');
      const url = transport === 'cloudflare-worker' ? workerRequestUrl(endpoint) : validateEndpoint(endpoint).href;
      if (typeof fetch !== 'function') throw new Error('FETCH_UNAVAILABLE');
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
      const startedAt = new Date().toISOString();
      const headers = Object.assign({ 'Content-Type': 'application/json', 'Accept': 'application/json' }, getHeaders());
      let body;
      if (transport === 'cloudflare-worker') {
        if (!headers['X-App-Token'] && !headers['x-app-token']) throw new Error('AI_WORKER_APP_TOKEN_REQUIRED');
        body = {
          messages: [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: JSON.stringify({ originalText: original, context: context || {} }) }
          ]
        };
      } else {
        body = { task: 'music-prompt-research-analysis', schemaVersion: 'music-prompt-research-v2', originalText: original, context: context || {} };
      }
      try {
        const response = await fetch(url, {
          method: 'POST', headers, body: JSON.stringify(body),
          signal: controller ? controller.signal : undefined
        });
        if (!response.ok) throw new Error('AI_HTTP_' + response.status);
        const raw = await response.json();
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('AI_RESPONSE_INVALID');
        const payload = transport === 'cloudflare-worker' ? parseJsonText(extractProviderText(raw)) : raw;
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('AI_RESPONSE_INVALID');
        return { payload, startedAt, finishedAt: new Date().toISOString(), status: 'received', provider: transport === 'cloudflare-worker' ? provider : 'configured_endpoint' };
      } catch (error) {
        if (error && error.name === 'AbortError') throw new Error('AI_TIMEOUT');
        throw error;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }
    return { analyze };
  }
  return { create, WORKER_PATHS, MAX_PROMPT_CODE_POINTS };
});
