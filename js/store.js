/* Storage. Goal: never lose a logged set.
   - Every save goes to IndexedDB AND localStorage, stamped with a time.
   - Load reads both, ignores anything invalid, and takes the newest valid copy.
   - If both copies are missing or corrupt, the newest snapshot is restored.
   - Snapshots (up to 40) are taken after each session, daily, and before anything destructive.
   - If a save would shrink the history without being told to, the previous data is snapshotted first.
   - Writes are serialised so an older write can never land after a newer one. */
(function (root) {
  'use strict';
  const KEY = 'b3:state';
  const DB_NAME = 'block-iii';
  const MAX_SNAPS = 40;
  const health = { idb: null, ls: null, persisted: null, lastSaveAt: null, lastError: null };
  // Identifies this running copy of the app, so a save by another copy (an old Chrome tab,
  // say) can be detected and merged in rather than overwritten.
  const INSTANCE = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  let lastStamp = 0;

  let dbp = null;
  function openDB() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      if (!root.indexedDB) return reject(new Error('IndexedDB unavailable'));
      let rq;
      try { rq = root.indexedDB.open(DB_NAME, 1); } catch (e) { return reject(e); }
      rq.onupgradeneeded = () => {
        const db = rq.result;
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
        if (!db.objectStoreNames.contains('snaps')) db.createObjectStore('snaps', { keyPath: 'id', autoIncrement: true });
      };
      rq.onsuccess = () => resolve(rq.result);
      rq.onerror = () => reject(rq.error || new Error('open failed'));
      rq.onblocked = () => reject(new Error('open blocked'));
    });
    dbp.catch(() => { dbp = null; });
    return dbp;
  }
  function timeout(p, ms) {
    return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
  }
  function tx(store, mode, fn) {
    return timeout(openDB().then(db => new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      let out;
      const r = fn(t.objectStore(store));
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('aborted'));
    })), 5000);
  }

  function lsGet(k) { try { return root.localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { root.localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  let validate = s => !!(s && typeof s === 'object' && Array.isArray(s.sessions));
  function parse(raw) {
    if (!raw || typeof raw !== 'string') return null;
    try {
      const o = JSON.parse(raw);
      if (o && o.data && validate(o.data)) return { savedAt: o.savedAt || 0, data: o.data, instance: o.instance || null };
    } catch (e) { /* corrupt copy, ignored */ }
    return null;
  }

  let queue = Promise.resolve();
  let lastJson = null;      // last successfully stored state (JSON)
  let lastCount = null;     // number of sessions in it

  function snapshot(data, reason) {
    const json = typeof data === 'string' ? data : JSON.stringify(data);
    let count = 0;
    try { count = JSON.parse(json).sessions.length; } catch (e) { /* ignore */ }
    return tx('snaps', 'readwrite', st => st.add({ at: Date.now(), reason: reason || 'manual', sessions: count, json }))
      .then(prune).catch(err => { health.lastError = String(err); });
  }
  function prune() {
    return tx('snaps', 'readonly', st => st.getAllKeys()).then(keys => {
      if (!keys || keys.length <= MAX_SNAPS) return;
      const drop = keys.sort((a, b) => a - b).slice(0, keys.length - MAX_SNAPS);
      return tx('snaps', 'readwrite', st => { drop.forEach(k => st.delete(k)); return null; });
    });
  }
  function listSnapshots() {
    return tx('snaps', 'readonly', st => st.getAll())
      .then(all => (all || []).map(s => ({ id: s.id, at: s.at, reason: s.reason, sessions: s.sessions })).sort((a, b) => b.at - a.at))
      .catch(() => []);
  }
  function getSnapshot(id) {
    return tx('snaps', 'readonly', st => st.get(id)).then(s => {
      if (!s) return null;
      const d = JSON.parse(s.json);
      return validate(d) ? d : null;
    });
  }

  function save(state, opts) {
    opts = opts || {};
    const json = JSON.stringify(state);
    lastStamp = Math.max(Date.now(), lastStamp + 1);
    const payload = JSON.stringify({ savedAt: lastStamp, instance: INSTANCE, schema: state.schema, data: state });
    const n = (state.sessions || []).length;
    const prevJson = lastJson, prevCount = lastCount;
    lastJson = json; lastCount = n;
    health.ls = lsSet(KEY, payload);
    queue = queue.then(() => {
      const guard = (!opts.allowShrink && prevCount != null && n < prevCount && prevJson)
        ? snapshot(prevJson, 'auto: history got shorter') : Promise.resolve();
      return guard.then(() => tx('kv', 'readwrite', st => st.put(payload, KEY)))
        .then(() => { health.idb = true; health.lastSaveAt = Date.now(); return true; })
        .catch(err => { health.idb = false; health.lastError = String(err); return health.ls; });
    });
    return queue;
  }

  // Synchronous best-effort write for when the app is being closed.
  function flushSync(state) {
    if (!state) return;
    try {
      lastStamp = Math.max(Date.now(), lastStamp + 1);
      health.ls = lsSet(KEY, JSON.stringify({ savedAt: lastStamp, instance: INSTANCE, schema: state.schema, data: state }));
    } catch (e) { /* ignore */ }
  }

  function load() {
    const fromLs = parse(lsGet(KEY));
    const fromIdb = tx('kv', 'readonly', st => st.get(KEY))
      .then(raw => { health.idb = true; return parse(raw); })
      .catch(() => { health.idb = false; return null; });
    return fromIdb.then(idb => {
      health.ls = lsSet('b3:probe', '1');
      let best = null, source = null;
      [[idb, 'indexeddb'], [fromLs, 'localstorage']].forEach(([c, src]) => {
        if (c && (!best || c.savedAt > best.savedAt)) { best = c; source = src; }
      });
      if (best) return { state: best.data, source, savedAt: best.savedAt };
      // Neither live copy usable: fall back to the newest snapshot, if any.
      return listSnapshots().then(list => {
        if (!list.length) return { state: null, source: 'none' };
        return getSnapshot(list[0].id).then(d => ({ state: d, source: d ? 'snapshot' : 'none', recovered: !!d }));
      });
    }).then(res => {
      if (res.state) { lastJson = JSON.stringify(res.state); lastCount = res.state.sessions.length; }
      lastStamp = Math.max(lastStamp, res.savedAt || 0);
      return res;
    });
  }

  function requestPersist() {
    const nav = root.navigator;
    if (!nav || !nav.storage || !nav.storage.persist) return Promise.resolve(null);
    return nav.storage.persisted()
      .then(p => (p ? true : nav.storage.persist()))
      .then(p => { health.persisted = !!p; return p; })
      .catch(() => null);
  }

  // Newer copy written by another running instance, if any (synchronous).
  function peekRemote() {
    const p = parse(lsGet(KEY));
    return p && p.instance && p.instance !== INSTANCE && p.savedAt > lastStamp ? p : null;
  }

  // Read-only look at Block II's data on this phone (same origin, separate app).
  // Never writes to Block II: if its database doesn't exist, the open is aborted
  // before anything is created.
  function readBlockII() {
    const fromLs = (() => { const raw = lsGet('b2:state'); try { const o = JSON.parse(raw); return o && o.data && Array.isArray(o.data.sessions) ? o : null; } catch (e) { return null; } })();
    const fromIdb = timeout(new Promise(resolve => {
      if (!root.indexedDB) return resolve(null);
      let rq;
      try { rq = root.indexedDB.open('block-ii'); } catch (e) { return resolve(null); }
      rq.onupgradeneeded = () => { try { rq.transaction.abort(); } catch (e) { /* ignore */ } };
      rq.onerror = () => resolve(null);
      rq.onblocked = () => resolve(null);
      rq.onsuccess = () => {
        const db = rq.result;
        if (!db.objectStoreNames.contains('kv')) { db.close(); return resolve(null); }
        try {
          const g = db.transaction('kv', 'readonly').objectStore('kv').get('b2:state');
          g.onsuccess = () => { db.close(); try { const o = JSON.parse(g.result); resolve(o && o.data && Array.isArray(o.data.sessions) ? o : null); } catch (e) { resolve(null); } };
          g.onerror = () => { db.close(); resolve(null); };
        } catch (e) { db.close(); resolve(null); }
      };
    }), 4000).catch(() => null);
    return fromIdb.then(idb => {
      const best = [idb, fromLs].filter(Boolean).sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))[0];
      return best ? best.data : null;
    });
  }

  root.Store = {
    readBlockII,
    KEY, INSTANCE, health, save, load, flushSync, snapshot, listSnapshots, getSnapshot, requestPersist, peekRemote,
    get lastStamp() { return lastStamp; },
    setValidator: fn => { validate = fn; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
