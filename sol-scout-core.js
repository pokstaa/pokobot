/* SOL SCOUT CORE — self-owned intelligence runtime.
 * No bot SaaS, hosted AI, or external orchestration dependency.
 * Market/chain/social facts still require configured source adapters; absence is UNKNOWN, never SAFE.
 */
(function (root) {
  'use strict';
  if (root.SOL_SCOUT_CORE) return;
  const VERSION = '1.0.0';
  const DB_NAME = 'sol-scout-core';
  const DB_VERSION = 1;
  const STORES = ['events', 'entities', 'snapshots', 'jobs', 'health'];
  const now = () => Date.now();
  const id = () => (root.crypto && root.crypto.randomUUID) ? root.crypto.randomUUID() : now().toString(36) + Math.random().toString(36).slice(2);
  const clone = value => value == null ? value : JSON.parse(JSON.stringify(value));
  const safeNumber = value => Number.isFinite(Number(value)) ? Number(value) : null;
  const listeners = new Map();
  const modules = new Map();
  const adapters = new Map();
  const health = new Map();
  const queue = [];
  const running = new Map();
  const cache = new Map();
  const entityFingerprints = new Map();
  let dbPromise = null;
  let started = false;
  let scheduler = null;
  let sequence = 0;
  const metrics = { events: 0, jobs: 0, failures: 0, lastCycleAt: 0, lastError: null };

  function emit(type, payload) {
    const event = Object.freeze({ id: id(), type, at: now(), sequence: ++sequence, payload: clone(payload) });
    metrics.events++;
    const set = listeners.get(type);
    if (set) for (const fn of [...set]) { try { fn(event); } catch (error) { reportError('listener:' + type, error); } }
    const all = listeners.get('*');
    if (all) for (const fn of [...all]) { try { fn(event); } catch (error) { reportError('listener:*', error); } }
    persist('events', event).catch(() => {});
    return event;
  }
  function on(type, fn) {
    if (typeof fn !== 'function') throw new TypeError('Listener must be a function');
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
    return () => listeners.get(type)?.delete(fn);
  }
  function reportError(source, error) {
    metrics.failures++;
    metrics.lastError = { source, message: String(error && error.message || error), at: now() };
    emit('core:error', metrics.lastError);
  }

  function openDB() {
    if (dbPromise) return dbPromise;
    if (!root.indexedDB) return Promise.resolve(null);
    dbPromise = new Promise(resolve => {
      try {
        const request = root.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          for (const name of STORES) if (!db.objectStoreNames.contains(name)) {
            const store = db.createObjectStore(name, { keyPath: 'id' });
            if (name === 'events') store.createIndex('at', 'at');
            if (name === 'entities') store.createIndex('updatedAt', 'updatedAt');
            if (name === 'snapshots') store.createIndex('entityId', 'entityId');
            if (name === 'jobs') store.createIndex('status', 'status');
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => { reportError('storage:open', request.error); resolve(null); };
        request.onblocked = () => resolve(null);
      } catch (error) { reportError('storage:open', error); resolve(null); }
    });
    return dbPromise;
  }
  async function persist(storeName, record) {
    const db = await openDB();
    if (db) await new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(clone(record));
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('Storage transaction aborted'));
    });
    else {
      try {
        const key = 'ssc:' + storeName;
        const rows = JSON.parse(root.localStorage?.getItem(key) || '[]');
        rows.push(clone(record));
        root.localStorage?.setItem(key, JSON.stringify(rows.slice(-500)));
      } catch (error) { reportError('storage:fallback', error); }
    }
    return record;
  }
  async function readAll(storeName, limit) {
    const db = await openDB();
    if (!db) { try { return JSON.parse(root.localStorage?.getItem('ssc:' + storeName) || '[]').slice(-(limit || 500)); } catch (_) { return []; } }
    return new Promise(resolve => {
      const tx = db.transaction(storeName, 'readonly');
      const request = tx.objectStore(storeName).getAll();
      request.onsuccess = () => resolve((request.result || []).slice(-(limit || 500)));
      request.onerror = () => resolve([]);
    });
  }
  async function putEntity(kind, key, data, provenance) {
    if (!key) throw new Error('Entity key is required');
    const entityId = kind + ':' + key;
    const stableData = clone(data);
    if (stableData && typeof stableData === 'object' && !Array.isArray(stableData)) {
      delete stableData.observedAt;
      delete stableData.assessedAt;
    }
    const fingerprint = JSON.stringify(stableData);
    if (entityFingerprints.get(entityId) === fingerprint) return { id: entityId, kind, key, data: clone(data), unchanged: true };
    const record = { id: entityId, kind, key, data: clone(data), provenance: clone(provenance || []), updatedAt: now() };
    await persist('entities', record);
    entityFingerprints.set(entityId, fingerprint);
    emit('entity:updated', record);
    return record;
  }
  async function getEntity(kind, key) {
    const id = kind + ':' + key, db = await openDB();
    if (!db) return (await readAll('entities', 500)).find(x => x.id === id) || null;
    return new Promise(resolve => {
      const request = db.transaction('entities', 'readonly').objectStore('entities').get(id);
      request.onsuccess = () => resolve(request.result || null);
      request.onerror = () => resolve(null);
    });
  }
  async function snapshot(entityId, data, provenance) {
    const record = { id: id(), entityId, data: clone(data), provenance: clone(provenance || []), at: now() };
    await persist('snapshots', record);
    return record;
  }
  function registerModule(name, run, options) {
    if (!name || typeof run !== 'function') throw new TypeError('Module requires a name and run function');
    modules.set(name, { name, run, intervalMs: Math.max(1000, Number(options?.intervalMs) || 15000), enabled: options?.enabled !== false, priority: Number(options?.priority) || 0, timeoutMs: Math.max(1000, Number(options?.timeoutMs) || 12000), lastRunAt: 0, lastStatus: 'idle' });
    emit('module:registered', { name });
    return () => modules.delete(name);
  }
  function registerAdapter(name, adapter) {
    if (!name || !adapter || typeof adapter.fetch !== 'function') throw new TypeError('Adapter requires fetch()');
    adapters.set(name, { name, fetch: adapter.fetch, enabled: adapter.enabled !== false, timeoutMs: adapter.timeoutMs || 8000, failures: 0, cooldownUntil: 0, lastSuccessAt: 0, lastError: null });
    emit('adapter:registered', { name });
    return () => adapters.delete(name);
  }
  async function fetchFrom(name, request) {
    const adapter = adapters.get(name);
    if (!adapter || !adapter.enabled) throw new Error('Source adapter unavailable: ' + name);
    if (adapter.cooldownUntil > now()) throw new Error('Source circuit open: ' + name);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), adapter.timeoutMs) : null;
    try {
      const result = await adapter.fetch(request, { signal: controller?.signal });
      adapter.failures = 0; adapter.lastSuccessAt = now(); adapter.lastError = null;
      health.set(name, { status: 'healthy', lastSuccessAt: adapter.lastSuccessAt, failures: 0 });
      return { data: result, provenance: { source: name, observedAt: now(), verified: true } };
    } catch (error) {
      adapter.failures++; adapter.lastError = String(error.message || error);
      if (adapter.failures >= 3) adapter.cooldownUntil = now() + Math.min(60000, 5000 * adapter.failures);
      health.set(name, { status: 'degraded', failures: adapter.failures, cooldownUntil: adapter.cooldownUntil, error: adapter.lastError });
      throw error;
    } finally { if (timer) clearTimeout(timer); }
  }
  function enqueue(name, task, options) {
    if (typeof task !== 'function') throw new TypeError('Job task must be a function');
    const job = { id: id(), name, task, priority: Number(options?.priority) || 0, createdAt: now(), status: 'queued' };
    queue.push(job); queue.sort((a, b) => b.priority - a.priority || a.createdAt - b.createdAt);
    emit('job:queued', { id: job.id, name, priority: job.priority });
    drain();
    return job.id;
  }
  let activeJobs = 0;
  const MAX_CONCURRENCY = 6;
  function drain() {
    while (activeJobs < MAX_CONCURRENCY && queue.length) {
      const job = queue.shift(); activeJobs++; job.status = 'running'; metrics.jobs++;
      const work = Promise.resolve().then(() => job.task({ jobId: job.id, emit, putEntity, getEntity, snapshot }));
      let timeoutId; const timeout = new Promise((_, reject) => { timeoutId = setTimeout(() => reject(new Error('Job timeout: ' + job.name)), 20000); });
      Promise.race([work, timeout]).then(result => {
        job.status = 'complete'; emit('job:complete', { id: job.id, name: job.name, result });
      }).catch(error => { job.status = 'failed'; reportError('job:' + job.name, error); emit('job:failed', { id: job.id, name: job.name, error: String(error.message || error) }); })
        .finally(() => { if (timeoutId) clearTimeout(timeoutId); activeJobs--; drain(); });
    }
  }
  async function runModule(module) {
    if (!module.enabled || running.has(module.name)) return;
    running.set(module.name, true); module.lastStatus = 'running';
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), module.timeoutMs) : null;
    try {
      const result = await module.run({ emit, putEntity, getEntity, snapshot, enqueue, signal: controller?.signal, now });
      module.lastRunAt = now(); module.lastStatus = 'healthy';
      emit('module:complete', { name: module.name, result });
      return result;
    } catch (error) {
      module.lastStatus = 'degraded'; reportError('module:' + module.name, error);
    } finally { if (timer) clearTimeout(timer); running.delete(module.name); }
  }
  async function cycle(force) {
    const due = [...modules.values()].filter(m => m.enabled && (force || now() - m.lastRunAt >= m.intervalMs));
    metrics.lastCycleAt = now();
    const results = await Promise.allSettled(due.map(runModule));
    emit('core:cycle', { modules: due.length, completed: results.filter(x => x.status === 'fulfilled').length, at: metrics.lastCycleAt });
    return results;
  }
  function start() {
    if (started) return api;
    started = true;
    openDB().catch(error => reportError('storage:init', error));
    cycle(true);
    scheduler = setInterval(() => cycle(false), 2000);
    emit('core:started', { version: VERSION, concurrency: MAX_CONCURRENCY });
    return api;
  }
  function stop() { if (scheduler) clearInterval(scheduler); scheduler = null; started = false; }
  function getStatus() {
    return { version: VERSION, started, modules: [...modules.values()].map(m => ({ name: m.name, enabled: m.enabled, status: m.lastStatus, lastRunAt: m.lastRunAt, intervalMs: m.intervalMs })), adapters: [...adapters.values()].map(a => ({ name: a.name, enabled: a.enabled, failures: a.failures, lastSuccessAt: a.lastSuccessAt, cooldownUntil: a.cooldownUntil, error: a.lastError })), queue: queue.length, activeJobs, metrics: clone(metrics), dataSourcesRequired: [...adapters.keys()] };
  }

  function scoreRisk(signals) {
    const weights = { supplyConcentration: 25, insiderCluster: 25, liquidityFragility: 20, sellPressure: 10, authorityRisk: 10, metadataRisk: 5, launchAnomaly: 5 };
    let score = 0, coverage = 0, known = 0;
    for (const [key, weight] of Object.entries(weights)) {
      const value = signals && signals[key];
      if (value === true || (typeof value === 'number' && Number.isFinite(value))) {
        known++; coverage += weight;
        score += weight * (value === true ? 1 : Math.max(0, Math.min(1, value)));
      }
    }
    const missing = 100 - coverage;
    return { score: Math.round(score), coverage: Math.round(coverage), missingEvidence: missing, grade: coverage < 40 ? 'INSUFFICIENT DATA' : score >= 65 ? 'CRITICAL' : score >= 40 ? 'HIGH' : score >= 20 ? 'ELEVATED' : 'LOW OBSERVED RISK', caveat: 'A low score is not proof of safety. Missing evidence is excluded from risk score and shown separately.' };
  }
  function classifyEvidence(value, source) {
    return { value: clone(value), classification: source?.verified ? 'VERIFIED' : source?.inferred ? 'INFERRED' : 'UNVERIFIED', source: source?.source || 'unknown', observedAt: source?.observedAt || now() };
  }
  function memo(key, ttlMs, compute) {
    const item = cache.get(key);
    if (item && item.expiresAt > now()) return Promise.resolve(item.value);
    return Promise.resolve().then(compute).then(value => { cache.set(key, { value, expiresAt: now() + ttlMs }); return value; });
  }
  const api = Object.freeze({ version: VERSION, on, emit, start, stop, cycle, registerModule, registerAdapter, fetchFrom, enqueue, putEntity, getEntity, snapshot, readAll, getStatus, scoreRisk, classifyEvidence, memo });
  root.SOL_SCOUT_CORE = api;
  emit('core:loaded', { version: VERSION });
})(typeof window !== 'undefined' ? window : globalThis);
