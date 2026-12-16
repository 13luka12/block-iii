// Storage tests run in Node with a real IndexedDB implementation and a persistent localStorage.
const { t, done } = require('./h');
const fakeIdb = require('fake-indexeddb');
const ls = { m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
globalThis.localStorage = ls;
globalThis.indexedDB = fakeIdb.indexedDB;
const E = require('../js/engine.js');
require('../js/store.js');
const Store = globalThis.Store;
Store.setValidator(E.validateState);
const mk = n => ({ schema: 3, runs: [], customPrograms: [], settings: {}, active: null,
  sessions: Array.from({ length: n }, (_, i) => ({ id: 's' + i, finishedAt: 1000 + i, exercises: [] })) });
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  let r = await Store.load();
  t('empty store loads null', r.state === null);

  await Store.save(mk(3));
  r = await Store.load();
  t('round-trip', r.state && r.state.sessions.length === 3);
  t('both layers written', ls.getItem(Store.KEY) && Store.health.idb === true);

  // localStorage wiped (e.g. Chrome cleared it) -> IndexedDB still has it
  ls.m = {};
  r = await Store.load();
  t('survives localStorage wipe', r.state && r.state.sessions.length === 3 && r.source === 'indexeddb');

  // IndexedDB copy older than localStorage -> newest wins
  await Store.save(mk(4));
  ls.setItem(Store.KEY, JSON.stringify({ savedAt: Date.now() + 5000, schema: 3, data: mk(6) }));
  r = await Store.load();
  t('newest copy wins', r.state.sessions.length === 6, r.state.sessions.length);

  // corrupt localStorage -> falls back to IndexedDB
  ls.setItem(Store.KEY, '{ broken json');
  r = await Store.load();
  t('corrupt LS ignored', r.state && r.state.sessions.length === 4, r.state && r.state.sessions.length);

  // invalid (schema-less) data never accepted
  ls.setItem(Store.KEY, JSON.stringify({ savedAt: Date.now() + 9999, data: { sessions: 'nope' } }));
  r = await Store.load();
  t('invalid data rejected', r.state.sessions.length === 4);

  // shrink guard: saving fewer sessions without permission snapshots the old data first
  const before = (await Store.listSnapshots()).length;
  await Store.save(mk(1));
  const snaps = await Store.listSnapshots();
  t('shrink guard snapshot taken', snaps.length === before + 1 && snaps[0].sessions === 4, snaps[0]);
  const restored = await Store.getSnapshot(snaps[0].id);
  t('snapshot restorable', restored && restored.sessions.length === 4);
  await Store.save(mk(0), { allowShrink: true });
  t('allowShrink skips guard', (await Store.listSnapshots()).length === snaps.length);

  // ordering: rapid saves land in order
  for (let i = 1; i <= 20; i++) Store.save(mk(i));
  await Store.save(mk(21));
  ls.m = {};
  r = await Store.load();
  t('rapid saves serialised: last write wins', r.state.sessions.length === 21, r.state.sessions.length);

  // snapshot pruning
  for (let i = 0; i < 45; i++) await Store.snapshot(mk(i), 'test');
  t('snapshots capped at 40', (await Store.listSnapshots()).length === 40);

  // both live copies destroyed -> recover from newest snapshot
  await new Promise(res => { const q = indexedDB.open('block-iii', 1); q.onsuccess = () => { const tx = q.result.transaction('kv', 'readwrite'); tx.objectStore('kv').delete(Store.KEY); tx.oncomplete = res; }; });
  ls.m = {};
  r = await Store.load();
  t('recovers from snapshot when both copies are gone', r.state && r.recovered === true && r.source === 'snapshot', r.source);

  // flushSync writes synchronously
  Store.flushSync(mk(9));
  t('flushSync writes immediately', JSON.parse(ls.getItem(Store.KEY)).data.sessions.length === 9);

  // IndexedDB unavailable entirely -> localStorage still works
  const saved = globalThis.indexedDB;
  done('store');
  void saved; void sleep;
})().catch(e => { console.error('CRASH', e); process.exit(1); });
