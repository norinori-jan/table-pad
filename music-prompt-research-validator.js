(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MusicPromptResearchValidator = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const RECORD_SCHEMA = 'music-prompt-research-v2';
  const CATEGORIES = ['explicit', 'interpretation', 'suggestion', 'unresolved'];
  const STATUSES = ['confirmed', 'needs_review', 'rejected'];
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const uniqueIds = (items, path, errors, field) => {
    const ids = new Set();
    items.forEach((item, i) => {
      const value = item && item[field];
      if (typeof value !== 'string' || !value.trim()) errors.push(path + '[' + i + '].' + field + ': required');
      else if (ids.has(value)) errors.push(path + '[' + i + '].' + field + ': duplicate');
      else ids.add(value);
    });
    return ids;
  };
  function validateRecord(record) {
    const errors = [];
    const warnings = [];
    if (!isObject(record)) return { valid: false, errors: ['record: must be an object'], warnings };
    if (record.schemaVersion !== RECORD_SCHEMA) errors.push('schemaVersion: unsupported');
    ['recordId','createdAt','updatedAt','title','originalText','originalTextHash'].forEach(k => {
      if (typeof record[k] !== 'string' || !record[k]) errors.push(k + ': required string');
    });
    ['facts','unresolved','analysisRuns','revisions'].forEach(k => {
      if (!Array.isArray(record[k])) errors.push(k + ': must be an array');
    });
    if (!isObject(record.design)) errors.push('design: must be an object');
    if (!isObject(record.musicType)) errors.push('musicType: must be an object');

    const facts = Array.isArray(record.facts) ? record.facts : [];
    const unresolved = Array.isArray(record.unresolved) ? record.unresolved : [];
    const factIds = uniqueIds(facts, 'facts', errors, 'id');
    const questionIds = uniqueIds(unresolved, 'unresolved', errors, 'id');
    questionIds.forEach(id => { if (factIds.has(id)) errors.push('unresolved: id must not share fact namespace (' + id + ')'); });

    const codePoints = Array.from(typeof record.originalText === 'string' ? record.originalText : '');
    facts.forEach((fact, i) => {
      const path = 'facts[' + i + ']';
      if (!isObject(fact)) { errors.push(path + ': must be an object'); return; }
      if (!CATEGORIES.includes(fact.category)) errors.push(path + '.category: invalid');
      if (!STATUSES.includes(fact.status)) errors.push(path + '.status: invalid');
      if (fact.category === 'unresolved' && fact.status !== 'needs_review') errors.push(path + ': unresolved facts must remain needs_review');
      if (fact.category === 'unresolved' && fact.status === 'confirmed') errors.push(path + ': unresolved cannot be confirmed');
      if (fact.category === 'suggestion' && fact.status === 'confirmed' && !(fact.evidence && fact.evidence.userApproved === true)) {
        errors.push(path + ': confirmed suggestion requires user approval evidence');
      }
      if (fact.origin === 'user_answer' && !(fact.evidence && fact.evidence.answerSource === 'user')) {
        errors.push(path + ': user_answer requires answer evidence');
      }
      if (fact.analysisRunId && !Array.isArray(record.analysisRuns)) errors.push(path + '.analysisRunId: analysisRuns unavailable');
      if (fact.sourceSpan != null) {
        const span = fact.sourceSpan;
        if (!isObject(span) || !Number.isInteger(span.start) || !Number.isInteger(span.end) ||
            span.start < 0 || span.end < span.start || span.end > codePoints.length) {
          errors.push(path + '.sourceSpan: out of bounds or invalid');
        } else {
          const actual = codePoints.slice(span.start, span.end).join('');
          if (actual !== String(fact.sourceText || '')) errors.push(path + '.sourceText: does not match sourceSpan');
        }
      } else if (fact.category === 'explicit' && fact.origin === 'prompt') {
        errors.push(path + '.sourceSpan: explicit prompt fact requires source span');
      }
    });

    const runs = Array.isArray(record.analysisRuns) ? record.analysisRuns : [];
    const runIds = uniqueIds(runs, 'analysisRuns', errors, 'analysisRunId');
    facts.forEach((fact, i) => {
      if (fact && fact.analysisRunId && !runIds.has(fact.analysisRunId)) {
        errors.push('facts[' + i + '].analysisRunId: unknown reference');
      }
    });

    unresolved.forEach((item, i) => {
      const path = 'unresolved[' + i + ']';
      if (!isObject(item)) { errors.push(path + ': must be an object'); return; }
      if (!factIds.has(item.factId)) errors.push(path + '.factId: unknown fact reference');
      const source = facts.find(f => f && f.id === item.factId);
      if (source && (source.category !== 'unresolved' || source.status !== 'needs_review')) {
        errors.push(path + '.factId: must reference unresolved needs_review fact');
      }
      if (item.status === 'needs_review') {
        if (item.answer != null || item.answeredAt != null || item.answerSource != null || item.resolvedFactId != null) {
          errors.push(path + ': needs_review question must not contain resolution fields');
        }
      } else if (item.status === 'resolved') {
        if (!item.answer || !item.answeredAt || item.answerSource !== 'user' || !item.resolvedFactId) {
          errors.push(path + ': resolved question requires user answer, timestamp and resolvedFactId');
        }
        const target = facts.find(f => f && f.id === item.resolvedFactId);
        if (!target || target.id === item.factId || target.category !== 'explicit' || target.status !== 'confirmed' || target.origin !== 'user_answer') {
          errors.push(path + '.resolvedFactId: must reference a distinct confirmed explicit user_answer fact');
        }
        if (!item.answerEvidence || item.answerEvidence.questionId !== item.id ||
            item.answerEvidence.answerText !== item.answer || item.answerEvidence.answeredAt !== item.answeredAt) {
          errors.push(path + '.answerEvidence: inconsistent with resolution');
        }
      } else errors.push(path + '.status: invalid');
    });

    function checkFactRef(ref, path, allowed) {
      if (ref == null) return;
      const fact = facts.find(f => f && f.id === ref);
      if (!fact) errors.push(path + ': unknown fact reference');
      else if (allowed && !allowed.includes(fact.category)) errors.push(path + ': invalid fact category');
    }
    const design = isObject(record.design) ? record.design : {};
    if (isObject(design.theory)) {
      Object.keys(design.theory).forEach(key => {
        const value = design.theory[key];
        if (isObject(value) && own(value, 'factId')) checkFactRef(value.factId, 'design.theory.' + key + '.factId');
      });
    }
    ['instruments','environmentSounds','effectSounds','recordingTextures','instrumentRelations','emotionArc'].forEach(key => {
      if (design[key] != null && !Array.isArray(design[key])) errors.push('design.' + key + ': must be an array');
    });
    if (Array.isArray(design.instruments)) {
      const instrumentIds = uniqueIds(design.instruments, 'design.instruments', errors, 'id');
      design.instruments.forEach((instrument, i) => {
        if (!isObject(instrument)) return;
        if (instrument.existenceFactId) checkFactRef(instrument.existenceFactId, 'design.instruments[' + i + '].existenceFactId', ['explicit']);
        if (Array.isArray(instrument.roles)) instrument.roles.forEach((role, j) => {
          if (role && role.factId) checkFactRef(role.factId, 'design.instruments[' + i + '].roles[' + j + '].factId');
        });
      });
      if (Array.isArray(design.instrumentRelations)) design.instrumentRelations.forEach((rel, i) => {
        if (!rel || typeof rel !== 'object') return;
        ['fromInstrumentId','toInstrumentId'].forEach(k => {
          if (rel[k] && !instrumentIds.has(rel[k])) errors.push('design.instrumentRelations[' + i + '].' + k + ': unknown instrument');
        });
      });
    }
    if (isObject(design.timeline)) {
      const defs = Array.isArray(design.timeline.sectionDefinitions) ? design.timeline.sectionDefinitions : [];
      const occs = Array.isArray(design.timeline.occurrences) ? design.timeline.occurrences : [];
      const defIds = uniqueIds(defs, 'design.timeline.sectionDefinitions', errors, 'id');
      const occIds = uniqueIds(occs, 'design.timeline.occurrences', errors, 'occurrenceId');
      occs.forEach((o, i) => {
        if (o && o.sectionDefinitionId && !defIds.has(o.sectionDefinitionId)) errors.push('design.timeline.occurrences[' + i + '].sectionDefinitionId: unknown section');
      });
    }
    if (record.musicType && record.musicType.factId) checkFactRef(record.musicType.factId, 'musicType.factId');
    if (record.originalTextHash && !/^([a-z0-9_-]+):/.test(record.originalTextHash)) warnings.push('originalTextHash: unrecognized hash format');
    return { valid: errors.length === 0, errors, warnings };
  }
  function validateEnvelope(envelope) {
    const errors = [];
    if (!isObject(envelope)) return { valid: false, errors: ['envelope: must be an object'], warnings: [] };
    if (envelope.storageVersion !== 1) errors.push('storageVersion: unsupported');
    if (!Array.isArray(envelope.records)) errors.push('records: must be an array');
    const ids = new Set();
    (Array.isArray(envelope.records) ? envelope.records : []).forEach((record, i) => {
      const result = validateRecord(record);
      result.errors.forEach(e => errors.push('records[' + i + '].' + e));
      if (record && record.recordId) {
        if (ids.has(record.recordId)) errors.push('records[' + i + '].recordId: duplicate');
        ids.add(record.recordId);
      }
    });
    return { valid: errors.length === 0, errors, warnings: [] };
  }
  return { validateRecord, validateEnvelope };
});