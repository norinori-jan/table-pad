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
      saveAnalysisResult(record, candidate) {
        const checked = Validator.validateRecord(record);
        if (!checked.valid) {
          const error = new Error('INVALID_RECORD');
          error.details = checked.errors;
          throw error;
        }
        if (!candidate || typeof candidate.candidateId !== 'string' || !candidate.candidateId ||
            candidate.recordId !== record.recordId) throw new Error('INVALID_CANDIDATE');
        const next = JSON.parse(JSON.stringify(read()));
        const recordIndex = next.records.findIndex(item => item.recordId === record.recordId);
        if (recordIndex >= 0) next.records[recordIndex] = JSON.parse(JSON.stringify(record));
        else next.records.push(JSON.parse(JSON.stringify(record)));
        next.analysisCandidates = Array.isArray(next.analysisCandidates) ? next.analysisCandidates : [];
        const candidateIndex = next.analysisCandidates.findIndex(item => item.candidateId === candidate.candidateId);
        if (candidateIndex >= 0 && next.analysisCandidates[candidateIndex].recordId !== candidate.recordId) {
          throw new Error('CANDIDATE_ID_RECORD_CONFLICT');
        }
        if (candidateIndex >= 0) next.analysisCandidates[candidateIndex] = JSON.parse(JSON.stringify(candidate));
        else next.analysisCandidates.push(JSON.parse(JSON.stringify(candidate)));
        next.updatedAt = new Date().toISOString();
        return write(next);
      },
      deleteRecord(recordId) {
        const envelope = read();
        const next = JSON.parse(JSON.stringify(envelope));
        const before = next.records.length;
        next.records = next.records.filter(record => record.recordId !== recordId);
        if (next.records.length === before) return { deleted: false };
        next.generationObservations = (next.generationObservations || []).filter(item => item.recordId !== recordId);
        next.analysisCandidates = (next.analysisCandidates || []).filter(item => item.recordId !== recordId);
        next.updatedAt = new Date().toISOString();
        write(next);
        return { deleted: true };
      },
      exportJSON: () => JSON.stringify(read(), null, 2),
      validateImport(text) {
        let parsed;
        try { parsed = JSON.parse(String(text)); } catch (_) { throw new Error('INVALID_JSON'); }

        // Individual record exports are intentionally smaller than full backups.
        // Wrap them in the current envelope so the same validator and restore path apply.
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
            typeof parsed.recordId === 'string' && parsed.schemaVersion === Model.RECORD_SCHEMA) {
          parsed = Model.createEnvelope([parsed]);
        } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) &&
                   Array.isArray(parsed.records)) {
          // Older full backups may omit collections introduced after their creation.
          parsed = Object.assign({}, parsed);
          if (parsed.storageVersion == null) parsed.storageVersion = Model.STORAGE_VERSION;
          if (!Object.prototype.hasOwnProperty.call(parsed, 'generationObservations')) parsed.generationObservations = [];
          if (!Object.prototype.hasOwnProperty.call(parsed, 'analysisCandidates')) parsed.analysisCandidates = [];
          if (!Object.prototype.hasOwnProperty.call(parsed, 'series')) parsed.series = [];
        }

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
          ['generationObservations','analysisCandidates','series'].forEach(key => {
            const currentItems = Array.isArray(next[key]) ? next[key] : [];
            const incomingItems = Array.isArray(incoming[key]) ? incoming[key] : [];
            const idField = key === 'generationObservations' ? 'observationId' : key === 'analysisCandidates' ? 'candidateId' : 'seriesId';
            const label = key === 'generationObservations' ? 'OBSERVATION' : key === 'analysisCandidates' ? 'CANDIDATE' : 'SERIES';
            const ids = new Set(currentItems.map(item => item[idField]));
            incomingItems.forEach(item => {
              const id = item[idField];
              if (ids.has(id)) throw new Error('DUPLICATE_' + label + '_ID');
              currentItems.push(item); ids.add(id);
            });
            next[key] = currentItems;
          });
        }
        next.updatedAt = new Date().toISOString();
        write(next);
        return { restored: true, count: incoming.records.length, total: next.records.length };
      },
      listSeries() { return (read().series || []).slice(); },
      saveSeries(series) {
        const checked = Validator.validateSeries(series);
        if (!checked.valid) { const error = new Error('INVALID_SERIES'); error.details = checked.errors; throw error; }
        const next = JSON.parse(JSON.stringify(read()));
        next.series = Array.isArray(next.series) ? next.series : [];
        const index = next.series.findIndex(item => item.seriesId === series.seriesId);
        if (index >= 0) next.series[index] = JSON.parse(JSON.stringify(series));
        else next.series.push(JSON.parse(JSON.stringify(series)));
        next.updatedAt = new Date().toISOString();
        return write(next);
      },
      deleteSeries(seriesId) {
        const next = JSON.parse(JSON.stringify(read()));
        if (next.records.some(record => record.seriesRef && record.seriesRef.seriesId === seriesId)) throw new Error('SERIES_IN_USE');
        const before = (next.series || []).length;
        next.series = (next.series || []).filter(item => item.seriesId !== seriesId);
        if (next.series.length === before) return { deleted: false };
        next.updatedAt = new Date().toISOString(); write(next); return { deleted: true };
      },
      saveObservation(observation) {
        const checked = Validator.validateObservation(observation);
        if (!checked.valid) {
          const error = new Error('INVALID_OBSERVATION');
          error.details = checked.errors;
          throw error;
        }
        const envelope = read();
        if (!envelope.records.some(record => record.recordId === observation.recordId)) throw new Error('OBSERVATION_RECORD_NOT_FOUND');
        const next = JSON.parse(JSON.stringify(envelope));
        next.generationObservations = Array.isArray(next.generationObservations) ? next.generationObservations : [];
        const index = next.generationObservations.findIndex(item => item.observationId === observation.observationId);
        if (index >= 0 && next.generationObservations[index].recordId !== observation.recordId) {
          throw new Error('OBSERVATION_ID_RECORD_CONFLICT');
        }
        if (index >= 0) next.generationObservations[index] = JSON.parse(JSON.stringify(observation));
        else next.generationObservations.push(JSON.parse(JSON.stringify(observation)));
        next.updatedAt = new Date().toISOString();
        return write(next);
      },
      listObservations(recordId) {
        const items = read().generationObservations || [];
        return items.filter(item => !recordId || item.recordId === recordId);
      },
      saveCandidate(candidate) {
        if (!candidate || typeof candidate.candidateId !== 'string' || !candidate.candidateId ||
            typeof candidate.recordId !== 'string' || !candidate.recordId) throw new Error('INVALID_CANDIDATE');
        const envelope = read();
        if (!envelope.records.some(record => record.recordId === candidate.recordId)) throw new Error('CANDIDATE_RECORD_NOT_FOUND');
        const next = JSON.parse(JSON.stringify(envelope));
        next.analysisCandidates = Array.isArray(next.analysisCandidates) ? next.analysisCandidates : [];
        const index = next.analysisCandidates.findIndex(item => item.candidateId === candidate.candidateId);
        if (index >= 0 && next.analysisCandidates[index].recordId !== candidate.recordId) {
          throw new Error('CANDIDATE_ID_RECORD_CONFLICT');
        }
        if (index >= 0) next.analysisCandidates[index] = JSON.parse(JSON.stringify(candidate));
        else next.analysisCandidates.push(JSON.parse(JSON.stringify(candidate)));
        next.updatedAt = new Date().toISOString();
        return write(next);
      },
      listCandidates(recordId) {
        const items = read().analysisCandidates || [];
        return items.filter(item => !recordId || item.recordId === recordId);
      },
      backup: () => JSON.stringify(read(), null, 2)
    };
  }
  return { KEY, create };
});