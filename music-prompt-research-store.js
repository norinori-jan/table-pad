(function (root, factory) {
  const api = factory(
    root && root.MusicPromptResearchModel,
    root && root.MusicPromptResearchValidator
  );
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MusicPromptResearchStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Model, Validator) {
  'use strict';
  const KEY = 'tp_music_prompt_research_v1';
  function getStorage(storage) {
    if (storage) return storage;
    if (typeof localStorage !== 'undefined') return localStorage;
    throw new Error('STORAGE_UNAVAILABLE');
  }
  function emptyEnvelope() {
    if (Model && Model.createEnvelope) return Model.createEnvelope([]);
    return { storageVersion: 1, updatedAt: new Date().toISOString(), records: [], generationObservations: [], analysisCandidates: [] };
  }
  function parse(raw) {
    if (!raw) return emptyEnvelope();
    let data;
    try { data = JSON.parse(raw); } catch (_) { throw new Error('CORRUPTED_STORAGE_JSON'); }
    if (!Validator || !Validator.validateEnvelope) throw new Error('VALIDATOR_UNAVAILABLE');
    const checked = Validator.validateEnvelope(data);
    if (!checked.valid) {
      const error = new Error('INVALID_STORED_DATA');
      error.details = checked.errors;
      throw error;
    }
    return data;
  }
  function create(options) {
    options = options || {};
    const storage = getStorage(options.storage);
    function read() { return parse(storage.getItem(KEY)); }
    function write(envelope) {
      if (!Validator || !Validator.validateEnvelope) throw new Error('VALIDATOR_UNAVAILABLE');
      const checked = Validator.validateEnvelope(envelope);
      if (!checked.valid) {
        const error = new Error('INVALID_BACKUP');
        error.details = checked.errors;
        throw error;
      }
      const serialized = JSON.stringify(envelope);
      const previous = storage.getItem(KEY);
      try { storage.setItem(KEY, serialized); }
      catch (cause) {
        const error = new Error('STORAGE_WRITE_FAILED');
        error.cause = cause;
        error.previousValuePreserved = storage.getItem(KEY) === previous;
        throw error;
      }
      return { saved: true, bytes: serialized.length, updatedAt: envelope.updatedAt };
    }
    return {
      key: KEY,
      read,
      list: () => read().records.slice(),
      get: recordId => read().records.find(record => record.recordId === recordId) || null,
      saveRecord(record) {
        const checked = Validator.validateRecord(record);
        if (!checked.valid) {
          const error = new Error('INVALID_RECORD');
          error.details = checked.errors;
          throw error;
        }
        const envelope = read();
        const index = envelope.records.findIndex(item => item.recordId === record.recordId);
        const next = JSON.parse(JSON.stringify(envelope));
        if (index >= 0) next.records[index] = JSON.parse(JSON.stringify(record));
        else next.records.push(JSON.parse(JSON.stringify(record)));
        next.updatedAt = new Date().toISOString();
        return write(next);
      },
      deleteRecord(recordId) {
        const envelope = read();
        const next = JSON.parse(JSON.stringify(envelope));
        const before = next.records.length;
        next.records = next.records.filter(record => record.recordId !== recordId);
        if (next.records.length === before) return { deleted: false };
        next.updatedAt = new Date().toISOString();
        write(next);
        return { deleted: true };
      },
      exportJSON: () => JSON.stringify(read(), null, 2),
      validateImport(text) {
        let parsed;
        try { parsed = JSON.parse(String(text)); } catch (_) { throw new Error('INVALID_JSON'); }
        const checked = Validator.validateEnvelope(parsed);
        if (!checked.valid) {
          const error = new Error('INVALID_IMPORT');
          error.details = checked.errors;
          throw error;
        }
        return parsed;
      },
      restore(text, mode) {
        const incoming = this.validateImport(text);
        const current = read();
        const next = mode === 'replace' ? incoming : JSON.parse(JSON.stringify(current));
        if (mode !== 'replace') {
          const existing = new Set(next.records.map(record => record.recordId));
          incoming.records.forEach(record => {
            if (existing.has(record.recordId)) throw new Error('DUPLICATE_RECORD_ID');
            next.records.push(record);
          });
        }
        next.updatedAt = new Date().toISOString();
        write(next);
        return { restored: true, count: incoming.records.length, total: next.records.length };
      },
      backup: () => JSON.stringify(read(), null, 2)
    };
  }
  return { KEY, create };
});