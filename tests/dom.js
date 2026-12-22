// Boots the real app (index.html + js/*) inside jsdom. A "device" keeps IndexedDB and
// localStorage between boots, so killing and relaunching the app can be simulated.
const fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const { IDBFactory, IDBKeyRange } = require('fake-indexeddb');
const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, '');
const scripts = ['js/exercises.js', 'js/programs.js', 'js/engine.js', 'js/store.js', 'js/native.js', 'js/nutrition.js', 'js/foods-db.js', 'js/dishes.js', 'js/pose.js', 'js/ui.js', 'js/ui-today.js', 'js/ui-food.js', 'js/ui-form.js', 'js/health.js', 'js/remind.js', 'js/ui-recomp.js', 'js/ui-move.js', 'js/autobackup.js'].map(f => fs.readFileSync(path.join(ROOT, f), 'utf8'));

function device() {
  return { idb: new IDBFactory(), ls: { m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } } };
}
async function boot(dev, opts) {
  opts = opts || {};
  const dom = new JSDOM(html, { url: 'https://13luka12.github.io/block-iii/', pretendToBeVisual: true, runScripts: 'outside-only' });
  const w = dom.window;
  const errors = [];
  w.addEventListener('error', e => errors.push(e.message));
  w.console.error = (...a) => errors.push(a.join(' '));
  Object.defineProperty(w, 'localStorage', { value: dev.ls, configurable: true });
  w.indexedDB = dev.idb; w.IDBKeyRange = IDBKeyRange;
  w.AudioContext = function () { return { currentTime: 0, destination: {}, createOscillator: () => ({ frequency: {}, connect() {}, start() {}, stop() {} }), createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {} }) }; };
  w.navigator.vibrate = () => true;
  w.scrollTo = () => {};
  w.URL.createObjectURL = () => 'blob:x'; w.URL.revokeObjectURL = () => {};
  if (opts.now) { const real = w.Date; const off = opts.now - real.now(); w.Date = class extends real { constructor(...a) { if (!a.length) super(real.now() + off); else super(...a); } static now() { return real.now() + off; } }; }
  w.APP_VERSION = 'test';
  scripts.forEach(s => w.eval(s));
  for (let i = 0; i < 200 && !w.__app.loaded; i++) await sleep(10);
  await sleep(20);
  const api = {
    w, dom, errors, doc: w.document,
    $: s => w.document.querySelector(s), $$: s => Array.from(w.document.querySelectorAll(s)),
    text: () => w.document.getElementById('app').textContent,
    state: () => w.__app.state, ui: w.__app.ui,
    click(sel) { const el = typeof sel === 'string' ? w.document.querySelector(sel) : sel; if (!el) throw new Error('no element: ' + sel); el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); return el; },
    clickText(sel, txt) { const el = api.$$(sel).find(e => e.textContent.includes(txt)); if (!el) throw new Error('no ' + sel + ' with "' + txt + '"'); return api.click(el); },
    confirm(sel) { api.click(sel); api.click(typeof sel === 'string' ? w.document.querySelector(sel) : sel); },
    type(sel, v) { const el = w.document.querySelector(sel); el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); },
    toast: () => (w.document.getElementById('toast') || {}).textContent || '',
    kill() { w.dispatchEvent(new w.Event('pagehide')); },
    settle: (ms) => sleep(ms || 40)
  };
  return api;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
module.exports = { device, boot, sleep };
