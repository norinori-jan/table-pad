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
  function hashText(text) {
    let hash = 2166136261;
    for (const char of String(text)) {
      hash ^= char.codePointAt(0);
      hash = Math.imul(hash, 16777619);
    }
    return 'fnv1a32:' + (hash >>> 0).toString(16).padStart(8, '0');
  }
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
  function validateAnalysisRun(run) {
    const errors = [];
    if (!isObject(run)) return { valid: false, errors: ['analysisRun: must be an object'] };
    // Legacy runs remain readable; newly created runs opt into the strict v1 contract.
    if (run.runSchemaVersion == null) {
      if (typeof run.analysisRunId !== 'string' || !run.analysisRunId.trim()) errors.push('analysisRunId: required');
      if (typeof run.status !== 'string' || !run.status.trim()) errors.push('status: required');
      return { valid: errors.length === 0, errors };
    }
    if (run.runSchemaVersion !== 'music-prompt-analysis-run-v1') errors.push('runSchemaVersion: unsupported');
    if (!['running','received','failed','timed_out','cancelled'].includes(run.status)) errors.push('status: invalid');
    ['analysisRunId','provider','adapterId','adapterVersion','analysisSchemaVersion','inputHash'].forEach(key => {
      if (typeof run[key] !== 'string' || !run[key].trim()) errors.push(key + ': required');
    });
    ['startedAt'].forEach(key => {
      if (typeof run[key] !== 'string' || !run[key].trim() || !Number.isFinite(Date.parse(run[key]))) errors.push(key + ': valid timestamp required');
    });
    if (run.finishedAt != null && (typeof run.finishedAt !== 'string' || !Number.isFinite(Date.parse(run.finishedAt)))) errors.push('finishedAt: invalid timestamp');
    if (['received','failed','timed_out','cancelled'].includes(run.status) && !run.finishedAt) errors.push('finishedAt: required for completed run');
    if (run.status === 'received' && (typeof run.outputHash !== 'string' || !run.outputHash.trim())) errors.push('outputHash: required for received run');
    if (run.outputHash != null && (typeof run.outputHash !== 'string' || !run.outputHash.trim())) errors.push('outputHash: must be a non-empty string or null');
    if (run.modelId != null && typeof run.modelId !== 'string') errors.push('modelId: must be a string or null');
    if (run.promptTemplateVersion != null && typeof run.promptTemplateVersion !== 'string') errors.push('promptTemplateVersion: must be a string or null');
    if (run.errorCode != null && typeof run.errorCode !== 'string') errors.push('errorCode: must be a string');
    if (run.extensions != null) {
      if (!isObject(run.extensions)) errors.push('extensions: must be an object');
      else Object.keys(run.extensions).forEach(namespace => {
        const entry = run.extensions[namespace], path = 'extensions.' + namespace;
        if (!/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/.test(namespace)) errors.push(path + ': namespace must be namespaced');
        if (!isObject(entry)) errors.push(path + ': must be an object');
        else {
          if (typeof entry.schemaVersion !== 'string' || !entry.schemaVersion.trim()) errors.push(path + '.schemaVersion: required');
          if (!isObject(entry.data)) errors.push(path + '.data: must be an object');
        }
      });
    }
    return { valid: errors.length === 0, errors };
  }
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
    if (record.seriesRef != null) {
      if (!isObject(record.seriesRef)) errors.push('seriesRef: must be an object or null');
      else {
        if (typeof record.seriesRef.seriesId !== 'string' || !record.seriesRef.seriesId.trim()) errors.push('seriesRef.seriesId: required');
        if (record.seriesRef.motifRefs != null && (!Array.isArray(record.seriesRef.motifRefs) || record.seriesRef.motifRefs.some(id => typeof id !== 'string' || !id.trim()))) errors.push('seriesRef.motifRefs: must be an array of non-empty motif IDs');
      }
    }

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
      if (!['prompt','ai_analysis','user_answer','user_edit','ai'].includes(fact.origin)) errors.push(path + '.origin: invalid');
      if (fact.origin === 'ai' || fact.origin === 'ai_analysis') {
        if (!fact.analysisRunId) errors.push(path + '.analysisRunId: AI fact requires an analysis run');
        if (fact.category === 'explicit') errors.push(path + ': AI analysis cannot create explicit facts');
      }
      if (fact.origin === 'user_answer' && fact.category !== 'explicit') errors.push(path + ': user_answer must be explicit');
      if (fact.origin === 'prompt' && fact.category === 'explicit' && fact.sourceSpan == null) errors.push(path + '.sourceSpan: explicit prompt fact requires source span');
      if (fact.origin === 'user_edit' && fact.category === 'explicit' && fact.sourceSpan == null) errors.push(path + '.sourceSpan: explicit user edit requires source evidence');
      if (!STATUSES.includes(fact.status)) errors.push(path + '.status: invalid');
      if (fact.category === 'unresolved' && fact.status !== 'needs_review') errors.push(path + ': unresolved facts must remain needs_review');
      if (fact.category === 'unresolved' && fact.status === 'confirmed') errors.push(path + ': unresolved cannot be confirmed');
      if (fact.status === 'confirmed' && fact.category !== 'explicit' &&
          !(fact.evidence && fact.evidence.userApproved === true && fact.evidence.approvedBy === 'user' &&
            typeof fact.evidence.approvedAt === 'string' && fact.evidence.approvedAt)) {
        errors.push(path + ': confirmed non-explicit fact requires user approval evidence');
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
          if (typeof fact.sourceText !== 'string') errors.push(path + '.sourceText: required when sourceSpan is present');
          const actual = codePoints.slice(span.start, span.end).join('');
          if (typeof fact.sourceText === 'string' && actual !== fact.sourceText) errors.push(path + '.sourceText: does not match sourceSpan');
        }
      } else if (fact.category === 'explicit' && fact.origin === 'prompt') {
        errors.push(path + '.sourceSpan: explicit prompt fact requires source span');
      }
    });

    const runs = Array.isArray(record.analysisRuns) ? record.analysisRuns : [];
    const runIds = uniqueIds(runs, 'analysisRuns', errors, 'analysisRunId');
    runs.forEach((run, i) => {
      const result = validateAnalysisRun(run);
      result.errors.forEach(error => errors.push('analysisRuns[' + i + '].' + error));
    });
    facts.forEach((fact, i) => {
      if (fact && fact.analysisRunId && !runIds.has(fact.analysisRunId)) {
        errors.push('facts[' + i + '].analysisRunId: unknown reference');
      }
    });

    facts.forEach((fact, i) => {
      if (!fact || fact.category !== 'unresolved') return;
      const matches = unresolved.filter(item => item && item.factId === fact.id);
      if (matches.length !== 1) errors.push('facts[' + i + ']: unresolved fact must have exactly one matching question');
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
    // Validate fact references throughout the full design tree, including nested
    // section, lyric, role, texture and future schema fields.
    function walkDesign(node, path) {
      if (Array.isArray(node)) {
        node.forEach((item, index) => walkDesign(item, path + '[' + index + ']'));
        return;
      }
      if (!isObject(node)) return;
      Object.keys(node).forEach(key => {
        const value = node[key];
        if (/factId$/i.test(key) && value != null) checkFactRef(value, path + '.' + key);
        else walkDesign(value, path + '.' + key);
      });
    }
    walkDesign(design, 'design');
    if (isObject(design.theory)) {
      Object.keys(design.theory).forEach(key => {
        const value = design.theory[key];
        if (isObject(value) && own(value, 'factId')) checkFactRef(value.factId, 'design.theory.' + key + '.factId');
      });
    }
    ['instruments','soundSources','recordingTextures','instrumentRelations','emotionArc','constraints'].forEach(key => {
      if (design[key] != null && !Array.isArray(design[key])) errors.push('design.' + key + ': must be an array');
    });
    if (Array.isArray(design.constraints)) {
      uniqueIds(design.constraints, 'design.constraints', errors, 'id');
      design.constraints.forEach((item, i) => {
        const p = 'design.constraints[' + i + ']';
        if (!isObject(item)) { errors.push(p + ': must be an object'); return; }
        if (!['exclusion','requirement','limitation'].includes(item.type)) errors.push(p + '.type: invalid');
        if (typeof item.target !== 'string' || !item.target.trim()) errors.push(p + '.target: required');
        if (typeof item.scope !== 'string' || !item.scope.trim()) errors.push(p + '.scope: required');
        if (typeof item.factId !== 'string' || !item.factId.trim()) errors.push(p + '.factId: required');
        if (!STATUSES.includes(item.status)) errors.push(p + '.status: invalid');
      });
    }
    if (Array.isArray(design.soundSources)) {
      const soundSourceIds = uniqueIds(design.soundSources, 'design.soundSources', errors, 'id');
      design.soundSources.forEach((source, i) => {
        if (!isObject(source)) return;
        if (source.factId) checkFactRef(source.factId, 'design.soundSources[' + i + '].factId');
        if (source.sourceKind && isObject(source.sourceKind) && source.sourceKind.factId) {
          checkFactRef(source.sourceKind.factId, 'design.soundSources[' + i + '].sourceKind.factId');
        }
      });
    }
    if (Array.isArray(design.instruments)) {
      const instrumentIds = uniqueIds(design.instruments, 'design.instruments', errors, 'id');
      design.instruments.forEach((instrument, i) => {
        if (!isObject(instrument)) return;
        if (instrument.existenceFactId) checkFactRef(instrument.existenceFactId, 'design.instruments[' + i + '].existenceFactId', ['explicit']);
        if (instrument.existenceStatus != null && !['confirmed','needs_review','rejected'].includes(instrument.existenceStatus)) errors.push('design.instruments[' + i + '].existenceStatus: invalid');
        if (instrument.presenceFactId) {
          checkFactRef(instrument.presenceFactId, 'design.instruments[' + i + '].presenceFactId');
          const presenceFact = facts.find(f => f && f.id === instrument.presenceFactId);
          if (presenceFact && presenceFact.category === 'explicit') errors.push('design.instruments[' + i + '].presenceFactId: must reference a non-explicit fact');
          if (!['confirmed','needs_review','rejected'].includes(instrument.presenceStatus)) errors.push('design.instruments[' + i + '].presenceStatus: invalid');
        }
        if (instrument.roles != null && !Array.isArray(instrument.roles)) {
          errors.push('design.instruments[' + i + '].roles: must be an array');
        }
        if (Array.isArray(instrument.roles)) instrument.roles.forEach((role, j) => {
          const rolePath = 'design.instruments[' + i + '].roles[' + j + ']';
          if (!isObject(role)) { errors.push(rolePath + ': must be an object'); return; }
          if (typeof role.role !== 'string' || !role.role.trim()) errors.push(rolePath + '.role: required');
          if (role.factId) checkFactRef(role.factId, rolePath + '.factId');
          ['start','end'].forEach(edge => {
            const point = role[edge];
            if (point == null) return;
            if (!isObject(point)) { errors.push(rolePath + '.' + edge + ': must be an object'); return; }
            if (point.sectionOccurrenceId != null && (typeof point.sectionOccurrenceId !== 'string' || !point.sectionOccurrenceId.trim())) {
              errors.push(rolePath + '.' + edge + '.sectionOccurrenceId: must be a non-empty string');
            }
          });
        });
      });
      if (Array.isArray(design.instrumentRelations)) design.instrumentRelations.forEach((rel, i) => {
        const path = 'design.instrumentRelations[' + i + ']';
        if (!isObject(rel)) { errors.push(path + ': must be an object'); return; }
        ['fromInstrumentId','toInstrumentId'].forEach(k => {
          if (typeof rel[k] !== 'string' || !rel[k].trim()) errors.push(path + '.' + k + ': required');
          else if (!instrumentIds.has(rel[k])) errors.push(path + '.' + k + ': unknown instrument');
        });
        if (rel.fromInstrumentId && rel.fromInstrumentId === rel.toInstrumentId) errors.push(path + ': instruments must be different');
        if (rel.factId) checkFactRef(rel.factId, path + '.factId');
      });
    }
    if (!isObject(design.timeline)) {
      errors.push('design.timeline: must be an object');
    } else {
      if (!Array.isArray(design.timeline.sectionDefinitions)) errors.push('design.timeline.sectionDefinitions: must be an array');
      if (!Array.isArray(design.timeline.occurrences)) errors.push('design.timeline.occurrences: must be an array');
      const defs = Array.isArray(design.timeline.sectionDefinitions) ? design.timeline.sectionDefinitions : [];
      const occs = Array.isArray(design.timeline.occurrences) ? design.timeline.occurrences : [];
      const defIds = uniqueIds(defs, 'design.timeline.sectionDefinitions', errors, 'id');
      const occurrenceIds = uniqueIds(occs, 'design.timeline.occurrences', errors, 'occurrenceId');
      const occurrenceMap = new Map();
      occs.forEach((o, i) => {
        const path = 'design.timeline.occurrences[' + i + ']';
        if (!isObject(o)) { errors.push(path + ': must be an object'); return; }
        if (typeof o.occurrenceId === 'string' && o.occurrenceId.trim()) occurrenceMap.set(o.occurrenceId, o);
        if (typeof o.sectionDefinitionId !== 'string' || !o.sectionDefinitionId.trim()) {
          errors.push(path + '.sectionDefinitionId: required');
        } else if (!defIds.has(o.sectionDefinitionId)) {
          errors.push(path + '.sectionDefinitionId: unknown section');
        }
        if (o.repeatOf != null && (typeof o.repeatOf !== 'string' || !occurrenceIds.has(o.repeatOf))) {
          errors.push(path + '.repeatOf: unknown occurrence reference');
        }
        ['start','end'].forEach(position => {
          if (o[position] == null) return;
          const point = o[position];
          if (!isObject(point) || !Number.isInteger(point.bar) || point.bar < 1 ||
              !(point.beat === null || (Number.isInteger(point.beat) && point.beat >= 1))) {
            errors.push(path + '.' + position + ': must contain bar >= 1 and beat >= 1 or null');
          }
        });
        if (isObject(o.start) && isObject(o.end) && Number.isInteger(o.start.bar) && Number.isInteger(o.end.bar) &&
            o.start.bar >= 1 && o.end.bar >= 1 &&
            (o.end.bar < o.start.bar || (o.end.bar === o.start.bar && Number.isInteger(o.start.beat) && Number.isInteger(o.end.beat) && o.end.beat <= o.start.beat))) {
          errors.push(path + ': end must be after start');
        }
      });
      // Repetition references must form an acyclic chain.
      const repeatState = new Map();
      function visitRepeat(id) {
        const state = repeatState.get(id) || 0;
        if (state === 1) return false;
        if (state === 2) return true;
        repeatState.set(id, 1);
        const item = occurrenceMap.get(id);
        if (item && typeof item.repeatOf === 'string' && occurrenceMap.has(item.repeatOf)) {
          if (!visitRepeat(item.repeatOf)) return false;
        }
        repeatState.set(id, 2);
        return true;
      }
      occurrenceMap.forEach((_, id) => {
        if (!visitRepeat(id)) errors.push('design.timeline.occurrences: repeatOf cycle detected');
      });
      if (Array.isArray(design.instruments)) design.instruments.forEach((instrument, i) => {
        if (!isObject(instrument) || !Array.isArray(instrument.roles)) return;
        instrument.roles.forEach((role, j) => {
          if (!isObject(role)) return;
          ['start','end'].forEach(edge => {
            const occurrenceId = role[edge] && role[edge].sectionOccurrenceId;
            if (occurrenceId != null && !occurrenceIds.has(occurrenceId)) {
              errors.push('design.instruments[' + i + '].roles[' + j + '].' + edge + '.sectionOccurrenceId: unknown occurrence');
            }
          });
        });
      });
      if (Array.isArray(design.instrumentRelations)) design.instrumentRelations.forEach((rel, i) => {
        if (isObject(rel) && rel.sectionOccurrenceId != null && !occurrenceIds.has(rel.sectionOccurrenceId)) {
          errors.push('design.instrumentRelations[' + i + '].sectionOccurrenceId: unknown occurrence');
        }
      });
    }
    if (record.musicType && record.musicType.factId) checkFactRef(record.musicType.factId, 'musicType.factId');
    if (typeof record.originalText === 'string' && typeof record.originalTextHash === 'string' &&
        record.originalTextHash !== hashText(record.originalText)) errors.push('originalTextHash: does not match originalText');
    return { valid: errors.length === 0, errors, warnings };
  }
  function validateObservation(observation) {
    const errors = [];
    if (!isObject(observation)) return { valid: false, errors: ['observation: must be an object'], warnings: [] };
    if (observation.observationSchemaVersion !== 'music-prompt-observation-v1') errors.push('observationSchemaVersion: unsupported');
    if (typeof observation.observationId !== 'string' || !observation.observationId.trim()) errors.push('observationId: required');
    if (typeof observation.recordId !== 'string' || !observation.recordId.trim()) errors.push('recordId: required');
    ['service','observedAt'].forEach(key => { if (typeof observation[key] !== 'string' || !observation[key].trim()) errors.push(key + ': required'); });
    ['generationId','generationUrl','title','lyricsObservation','melodyObservation','chorusObservation','chordsObservation','rhythmObservation','instrumentObservation','listeningEvaluation','notes','experimentStage','parentObservationId','promptCommand','commandTarget','changeObservation','finishedTrackEvaluation','sourceMaterialEvaluation','separationStatus','separatedPartsObservation'].forEach(key => {
      if (observation[key] != null && typeof observation[key] !== 'string') errors.push(key + ': must be a string');
    });
    return { valid: errors.length === 0, errors, warnings: [] };
  }
  function validateSeries(series) {
    const errors = [];
    if (!isObject(series)) return { valid: false, errors: ['series: must be an object'], warnings: [] };
    if (series.seriesSchemaVersion !== 'music-prompt-series-v1') errors.push('seriesSchemaVersion: unsupported');
    ['seriesId','title','createdAt','updatedAt'].forEach(key => { if (typeof series[key] !== 'string' || !series[key].trim()) errors.push(key + ': required string'); });
    if (!Array.isArray(series.motifs)) errors.push('motifs: must be an array');
    const motifs = Array.isArray(series.motifs) ? series.motifs : [];
    uniqueIds(motifs, 'motifs', errors, 'motifId');
    motifs.forEach((motif, i) => {
      const p = 'motifs[' + i + ']';
      if (!isObject(motif)) { errors.push(p + ': must be an object'); return; }
      if (typeof motif.name !== 'string' || !motif.name.trim()) errors.push(p + '.name: required');
      ['description','instrument','introducedInRecordId'].forEach(key => { if (motif[key] != null && typeof motif[key] !== 'string') errors.push(p + '.' + key + ': must be a string'); });
      if (motif.inheritanceRule != null) {
        if (!isObject(motif.inheritanceRule)) errors.push(p + '.inheritanceRule: must be an object');
        else {
          ['preserveIdentity','allowVariation'].forEach(key => { if (motif.inheritanceRule[key] != null && typeof motif.inheritanceRule[key] !== 'boolean') errors.push(p + '.inheritanceRule.' + key + ': must be boolean'); });
          if (motif.inheritanceRule.variationScope != null && (!Array.isArray(motif.inheritanceRule.variationScope) || motif.inheritanceRule.variationScope.some(value => typeof value !== 'string' || !value.trim()))) errors.push(p + '.inheritanceRule.variationScope: must be an array of non-empty strings');
        }
      }
    });
    return { valid: errors.length === 0, errors, warnings: [] };
  }
  function validateEnvelope(envelope) {
    const errors = [];
    if (!isObject(envelope)) return { valid: false, errors: ['envelope: must be an object'], warnings: [] };
    if (envelope.storageVersion !== 1) errors.push('storageVersion: unsupported');
    ['records','generationObservations','analysisCandidates'].forEach(key => {
      if (!Array.isArray(envelope[key])) errors.push(key + ': must be an array');
    });
    if (envelope.series != null && !Array.isArray(envelope.series)) errors.push('series: must be an array');
    const records = Array.isArray(envelope.records) ? envelope.records : [];
    const recordIds = new Set(), recordMap = new Map();
    records.forEach((record, i) => {
      const result = validateRecord(record);
      result.errors.forEach(e => errors.push('records[' + i + '].' + e));
      if (record && record.recordId) {
        if (recordIds.has(record.recordId)) errors.push('records[' + i + '].recordId: duplicate');
        recordIds.add(record.recordId); recordMap.set(record.recordId, record);
      }
    });
    const series = Array.isArray(envelope.series) ? envelope.series : [];
    const seriesMap = new Map();
    uniqueIds(series, 'series', errors, 'seriesId');
    series.forEach((item, i) => {
      const result = validateSeries(item);
      result.errors.forEach(error => errors.push('series[' + i + '].' + error));
      if (item && item.seriesId) seriesMap.set(item.seriesId, item);
    });
    records.forEach((record, i) => {
      if (!record || !record.seriesRef) return;
      const p = 'records[' + i + '].seriesRef';
      const seriesItem = seriesMap.get(record.seriesRef.seriesId);
      if (!seriesItem) errors.push(p + '.seriesId: unknown series reference');
      const motifIds = new Set((seriesItem && Array.isArray(seriesItem.motifs) ? seriesItem.motifs : []).map(motif => motif && motif.motifId).filter(Boolean));
      (Array.isArray(record.seriesRef.motifRefs) ? record.seriesRef.motifRefs : []).forEach((motifId, j) => { if (!motifIds.has(motifId)) errors.push(p + '.motifRefs[' + j + ']: unknown motif reference'); });
    });
    series.forEach((item, i) => (Array.isArray(item.motifs) ? item.motifs : []).forEach((motif, j) => {
      if (motif && motif.introducedInRecordId && !recordMap.has(motif.introducedInRecordId)) errors.push('series[' + i + '].motifs[' + j + '].introducedInRecordId: unknown record reference');
    }));
    const observations = Array.isArray(envelope.generationObservations) ? envelope.generationObservations : [];
    const observationIds = uniqueIds(observations, 'generationObservations', errors, 'observationId');
    observations.forEach((item, i) => {
      const p = 'generationObservations[' + i + ']';
      if (!isObject(item)) { errors.push(p + ': must be an object'); return; }
      if (!recordMap.has(item.recordId)) errors.push(p + '.recordId: unknown record reference');
      if(item.observationSchemaVersion!=='music-prompt-observation-v1')errors.push(p+'.observationSchemaVersion: unsupported');
      ['service','observedAt'].forEach(k => { if (typeof item[k] !== 'string' || !item[k]) errors.push(p + '.' + k + ': required'); });
      ['generationId','generationUrl','title','lyricsObservation','melodyObservation','chorusObservation','chordsObservation','rhythmObservation','instrumentObservation','listeningEvaluation','notes'].forEach(k => {
        if (item[k] != null && typeof item[k] !== 'string') errors.push(p + '.' + k + ': must be a string');
      });
    });
    const candidates = Array.isArray(envelope.analysisCandidates) ? envelope.analysisCandidates : [];
    uniqueIds(candidates, 'analysisCandidates', errors, 'candidateId');
    candidates.forEach((item, i) => {
      const p = 'analysisCandidates[' + i + ']';
      if (!isObject(item)) { errors.push(p + ': must be an object'); return; }
      const record = recordMap.get(item.recordId);
      if (!record) errors.push(p + '.recordId: unknown record reference');
      if (!['needs_review','partially_approved','approved','rejected'].includes(item.status)) errors.push(p + '.status: invalid');
      if (typeof item.analysisRunId !== 'string' || !item.analysisRunId) errors.push(p + '.analysisRunId: required');
      else if (record && !record.analysisRuns.some(run => run.analysisRunId === item.analysisRunId)) errors.push(p + '.analysisRunId: unknown run reference');
      if (!Array.isArray(item.facts)) errors.push(p + '.facts: must be an array');
      else {
        const candidateFactIds = uniqueIds(item.facts, p + '.facts', errors, 'id');
        item.facts.forEach((fact, j) => {
          if (!isObject(fact)) { errors.push(p + '.facts[' + j + ']: must be an object'); return; }
          if (!CATEGORIES.includes(fact.category)) errors.push(p + '.facts[' + j + '].category: invalid');
          if (fact.category === 'explicit') errors.push(p + '.facts[' + j + ']: candidate cannot create explicit facts');
          if (typeof fact.id !== 'string' || !fact.id.trim()) errors.push(p + '.facts[' + j + '].id: required');
          if (typeof fact.field !== 'string' || !fact.field) errors.push(p + '.facts[' + j + '].field: required');
          if (fact.sourceText != null && typeof fact.sourceText !== 'string') errors.push(p + '.facts[' + j + '].sourceText: must be a string');
          if (fact.sourceSpan == null && typeof fact.sourceText === 'string' && fact.sourceText.length) errors.push(p + '.facts[' + j + '].sourceText: sourceText requires sourceSpan');
          if (fact.sourceSpan != null) {
            const points = Array.from(record && typeof record.originalText === 'string' ? record.originalText : '');
            const span = fact.sourceSpan;
            if (!span || !Number.isInteger(span.start) || !Number.isInteger(span.end) ||
                span.start < 0 || span.end < span.start || span.end > points.length) {
              errors.push(p + '.facts[' + j + '].sourceSpan: invalid Unicode code-point range');
            } else {
              if (typeof fact.sourceText !== 'string') errors.push(p + '.facts[' + j + '].sourceText: required when sourceSpan is present');
              else if (points.slice(span.start, span.end).join('') !== fact.sourceText) {
                errors.push(p + '.facts[' + j + '].sourceText: does not match original prompt');
              }
            }
          }
          if (fact.category === 'suggestion' && fact.sourceSpan != null) errors.push(p + '.facts[' + j + '].sourceSpan: suggestion cannot claim prompt evidence');
        });
        if (item.approvedFacts != null && !Array.isArray(item.approvedFacts)) errors.push(p + '.approvedFacts: must be an array');
        const approvalKeys = new Set();
        (Array.isArray(item.approvedFacts) ? item.approvedFacts : []).forEach((approval, j) => {
          if (!isObject(approval)) { errors.push(p + '.approvedFacts[' + j + ']: must be an object'); return; }
          if (!candidateFactIds.has(approval.candidateFactId)) errors.push(p + '.approvedFacts[' + j + '].candidateFactId: unknown candidate fact');
          if (approvalKeys.has(approval.candidateFactId)) errors.push(p + '.approvedFacts: duplicate candidate approval');
          approvalKeys.add(approval.candidateFactId);
          if (typeof approval.factId !== 'string' || !approval.factId) errors.push(p + '.approvedFacts[' + j + '].factId: required');
        });
      }
      if (typeof item.sourceTextHash !== 'string' || !item.sourceTextHash) errors.push(p + '.sourceTextHash: required');
      else if (record && item.sourceTextHash !== record.originalTextHash) errors.push(p + '.sourceTextHash: does not match record originalTextHash');
      if (item.approvedFactIds != null && !Array.isArray(item.approvedFactIds)) errors.push(p + '.approvedFactIds: must be an array');
      const approvedIds = (Array.isArray(item.approvedFacts) ? item.approvedFacts : []).map(approval => approval && approval.factId).filter(Boolean);
      if (new Set(approvedIds).size !== approvedIds.length) errors.push(p + '.approvedFacts: duplicate imported fact reference');
      if (Array.isArray(item.approvedFactIds) && JSON.stringify(item.approvedFactIds.slice().sort()) !== JSON.stringify(approvedIds.slice().sort())) errors.push(p + '.approvedFactIds: must mirror approvedFacts factId values');
      approvedIds.forEach(id => {
        const approval = (Array.isArray(item.approvedFacts) ? item.approvedFacts : []).find(entry => entry && entry.factId === id);
        const candidateFact = approval && Array.isArray(item.facts) ? item.facts.find(entry => entry && entry.id === approval.candidateFactId) : null;
        const imported = record && record.facts.find(f => f && f.id === id);
        if (!imported || imported.id === (candidateFact && candidateFact.id) ||
            imported.origin !== 'ai_analysis' || imported.analysisRunId !== item.analysisRunId) {
          errors.push(p + '.approvedFacts: must reference a separate imported AI fact from this analysis run (' + id + ')');
          return;
        }
        if (candidateFact && (imported.category !== candidateFact.category ||
            imported.field !== candidateFact.field ||
            JSON.stringify(imported.value) !== JSON.stringify(candidateFact.value) ||
            (imported.sourceText || '') !== (candidateFact.sourceText || '') ||
            JSON.stringify(imported.sourceSpan || null) !== JSON.stringify(candidateFact.sourceSpan || null))) {
          errors.push(p + '.approvedFacts: imported fact does not match its candidate fact (' + id + ')');
        }
        if (!approval || typeof approval.approvedAt !== 'string' || !approval.approvedAt) {
          errors.push(p + '.approvedFacts: approval timestamp required (' + id + ')');
        }
      });
      const approvedCount = Array.isArray(item.approvedFacts) ? item.approvedFacts.length : 0;
      if (item.status === 'needs_review' && approvedCount !== 0) errors.push(p + '.status: needs_review candidate cannot contain approvals');
      if (item.status === 'partially_approved' && (approvedCount === 0 || approvedCount >= (Array.isArray(item.facts) ? item.facts.length : 0))) errors.push(p + '.status: partially_approved count is inconsistent');
      if (item.status === 'approved' && (approvedCount === 0 || approvedCount !== (Array.isArray(item.facts) ? item.facts.length : 0))) errors.push(p + '.status: approved count is inconsistent');
      if (item.designPatch != null && !isObject(item.designPatch)) errors.push(p + '.designPatch: must be an object');
      if (item.designPatch && Object.keys(item.designPatch).length) errors.push(p + '.designPatch: direct patches are unsupported; use individually reviewed facts');
    });
    return { valid: errors.length === 0, errors, warnings: [] };
  }
  return { validateRecord, validateAnalysisRun, validateObservation, validateSeries, validateEnvelope };
});