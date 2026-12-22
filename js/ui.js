/* UI layer. All state changes go through act(); every change is saved before re-render. */
(function () {
  'use strict';
  const E = window.Engine, Store = window.Store, EX = window.EX, EXERCISES = window.EXERCISES;
  const MUSCLES = window.MUSCLES, PATTERNS = window.PATTERNS, BUILTIN = window.PROGRAMS, QUICK = window.QUICK_TEMPLATES || [];
  const VERSION = window.APP_VERSION || '1.0.0';
  // Feature modules (food, today, form check, health) register views, sheets and actions here.
  const EXT = window.B3EXT = window.B3EXT || { views: {}, sheets: {}, actions: {}, inputs: [], changes: [], homeCards: [], moreCards: [], navOn: {}, afterRender: [], infoExtras: [], progressCards: [] };
  const app = document.getElementById('app');
  Store.setValidator(E.validateState);

  let state = null, loaded = false;
  const ui = { view: 'home', sheet: null, summary: null, chartEx: null, builder: null, editing: null, editVals: null,
    homeDay: null, programId: null, undo: null, pickQuery: '', pickMuscle: null, pickEquip: 'all', snaps: null, histLimit: 15,
    wDraft: null, goalDraft: null, wHist: 14, quickName: '' };

  // ------------------------------------------------------------ helpers
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = v => (v == null || v === '' ? '' : String(E.round2(+v)));
  const kg = w => (w == null || w === '' ? '—' : num(w) + ' kg');
  const fmtDate = ts => new Date(ts).toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
  const fmtShort = ts => new Date(ts).toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  const clone = o => JSON.parse(JSON.stringify(o));
  const mmss = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60), r = s % 60; return m + ':' + (r < 10 ? '0' : '') + r; };
  const fmtRest = s => (s >= 60 ? (s % 60 ? mmss(s) : s / 60 + ' min') : s + ' s');
  const exName = id => (EX[id] ? EX[id].name : id);
  const unitOf = d => (d && d.timed ? 'sec' : 'reps');
  // Band lifts log a band level (1 = lightest), everything else kg.
  const loadTxt = (d, w) => (d && d.band ? (w == null || w === '' ? '—' : 'Band ' + num(w)) : kg(w));
  // Doable with a pull-up bar, floor, chair and bands. Some bodyweight lifts need gym kit.
  const NEEDS_GYM = ['back_extension_45', 'dip', 'ab_wheel'];
  const isHome = d => d.equip === 'band' || (d.equip === 'bodyweight' && NEEDS_GYM.indexOf(d.id) === -1);

  function defaultState() {
    return { schema: 3, createdAt: Date.now(), customPrograms: [], runs: [], activeRunId: null, sessions: [], active: null,
      settings: { bodyweight: null, sound: true, wakeLock: true }, lastBackupAt: null, lastSnapDay: null, deleted: [],
      weighIns: [], waists: [], cardio: [], move: null, weightGoal: null,
      foods: [], foodLog: [], foodDays: [], foodDaysFrom: window.Nutrition.dayKey(Date.now()), meals: [], nutrition: null, profile: null, sleep: [], habitLog: [], habits: null, plan: null,
      formChecks: [], daily: [], checkins: [], importedB2At: null };
  }
  function normalise(s) {
    const d = defaultState(), beforeSubmitting = s.foodDaysFrom == null;
    Object.keys(d).forEach(k => { if (s[k] === undefined) s[k] = d[k]; });
    s.settings = Object.assign({}, d.settings, s.settings || {});
    ['customPrograms', 'runs', 'sessions', 'deleted', 'weighIns', 'foods', 'foodLog', 'foodDays', 'waists', 'cardio', 'meals', 'sleep', 'habitLog', 'formChecks', 'daily', 'checkins'].forEach(k => { if (!Array.isArray(s[k])) s[k] = []; });
    if (beforeSubmitting) window.Nutrition.migrateDays(s, Date.now());
    if (s.active && (!Array.isArray(s.active.exercises))) s.active = null;
    if (s.active) { s.active.draft = s.active.draft || {}; if (typeof s.active.cursor !== 'number') s.active.cursor = 0; }
    return s;
  }
  const allPrograms = () => BUILTIN.concat(state.customPrograms || []);
  const getProgram = id => allPrograms().find(p => p.id === id) || null;
  // One goal for the whole app (Food targets). The dated gain plan only applies while that goal is 'gain',
  // so a plan imported from Block II can't argue with a recomp.
  const goalNow = () => window.Nutrition.goalOf(state);
  const setGoal = g => { state.nutrition = Object.assign({}, state.nutrition || {}, { goal: g, updatedAt: Date.now() }); };
  const wStatus = () => E.weightStatus(state.weighIns, goalNow() === 'gain' ? state.weightGoal : null, Date.now());
  const activeRun = () => state.runs.find(r => r.id === state.activeRunId && !r.endedAt) || null;

  // If another running copy of the app saved since we last did, merge its data in first,
  // so two open copies can never overwrite each other's sessions.
  function syncRemote() {
    if (!loaded) return false;
    const p = Store.peekRemote();
    if (!p) return false;
    const before = JSON.stringify(state);
    state = normalise(E.mergeState(state, p.data));
    return JSON.stringify(state) !== before;
  }
  function save(opts) {
    if (!loaded) return Promise.resolve(false);
    if (!(opts && opts.replace)) syncRemote();
    return Store.save(state, opts);
  }
  let saveT = null;
  function saveSoon() { clearTimeout(saveT); saveT = setTimeout(() => save(), 350); }
  function snap(reason) { return loaded ? Store.snapshot(clone(state), reason) : Promise.resolve(); }

  // ------------------------------------------------------------ icons
  const sv = d => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + d + '"/></svg>';
  const ICON = {
    food: sv('M7 2v9a2 2 0 0 0 2 2v9h2v-9a2 2 0 0 0 2-2V2h-2v7h-1V2H9v7H8V2zm10 0c-1.7 0-3 2-3 5v6h2v9h2V2z'),
    home: sv('M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'),
    chart: sv('M4 20V11M10 20V5M16 20v-6M21 20H3'),
    list: sv('M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'),
    more: sv('M5 12h.01M12 12h.01M19 12h.01'),
    down: sv('M6 9l6 6 6-6'), left: sv('M15 18l-6-6 6-6'), right: sv('M9 18l6-6-6-6'),
    x: sv('M18 6L6 18M6 6l12 12'), plus: sv('M12 5v14M5 12h14'), info: sv('M12 16v-4M12 8h.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z'),
    up: sv('M18 15l-6-6-6 6'), swap: sv('M7 7h13l-3-3M17 17H4l3 3')
  };

  // ------------------------------------------------------------ toast (lives outside #app so renders don't wipe it)
  const toastEl = document.createElement('div');
  toastEl.id = 'toast'; toastEl.setAttribute('role', 'status');
  document.body.appendChild(toastEl);
  let toastT = null;
  function toast(msg, actionLabel, action) {
    toastEl.innerHTML = '<span>' + esc(msg) + '</span>' + (actionLabel ? '<button data-toast="' + esc(action) + '">' + esc(actionLabel) + '</button>' : '');
    toastEl.className = 'up';
    clearTimeout(toastT);
    toastT = setTimeout(() => { toastEl.className = ''; }, actionLabel ? 5000 : 2600);
  }
  toastEl.addEventListener('click', ev => {
    const b = ev.target.closest('[data-toast]');
    if (b) { toastEl.className = ''; act(b.dataset.toast, {}, b); }
  });

  // ------------------------------------------------------------ render
  function render() {
    if (!loaded) return;
    let h;
    if (ui.view === 'workout' && state.active) h = viewWorkout();
    else if (ui.view === 'summary' && ui.summary) h = viewSummary();
    else {
      if (ui.view === 'workout' || ui.view === 'summary') ui.view = 'home';
      const views = Object.assign({ home: viewHome, progress: viewProgress, weight: viewWeight, programs: viewPrograms, program: viewProgram, builder: viewBuilder, more: viewMore }, EXT.views);
      h = (state.active ? resumeBanner() : '') + '<main class="page">' + (views[ui.view] || viewHome)() + '</main>' + navBar();
    }
    app.innerHTML = h + sheetHtml();
    if (ui.view === 'workout' && state.active) wakeOn(); else wakeOff();
    tick();
    (EXT.afterRender || []).forEach(fn => { try { fn(); } catch (e) { console.warn(e); } });
  }
  function setView(v, extra) {
    ui.view = v; ui.sheet = null; ui.editing = null; ui.editVals = null;
    if (extra) Object.assign(ui, extra);
    render(); window.scrollTo(0, 0);
  }

  function navBar() {
    const on = v => ui.view === v || (v === 'programs' && (ui.view === 'program' || ui.view === 'builder')) || (v === 'progress' && ui.view === 'weight') || EXT.navOn[ui.view] === v;
    const item = (v, icon, label) => '<button class="nav-i ' + (on(v) ? 'on' : '') + '" data-act="nav" data-v="' + v + '">' + icon + '<span>' + label + '</span></button>';
    return '<nav class="nav">' + item('home', ICON.home, 'Today') + item('food', ICON.food, 'Food') + item('progress', ICON.chart, 'Progress') +
      item('programs', ICON.list, 'Train') + item('more', ICON.more, 'More') + '</nav>';
  }
  function resumeBanner() {
    const a = state.active;
    const done = a.exercises.reduce((t, e) => t + e.sets.length, 0), total = a.exercises.reduce((t, e) => t + e.planned, 0);
    return '<button class="resume" data-act="resume"><span class="pulse"></span><span><b>Workout in progress</b> · ' + esc(a.dayName) +
      ' · ' + done + '/' + total + ' sets</span><span class="resume-go">Resume ' + ICON.right + '</span></button>';
  }

  // ------------------------------------------------------------ HOME
  function viewHome() {
    const now = Date.now();
    const f = E.finished(state.sessions);
    const run = activeRun();
    const prog = run ? getProgram(run.programId) : null;
    const ds = E.daysSince(f, now);
    let h = '';

    h += '<section class="hero card">' +
      '<div class="hero-num num ' + (ds >= 4 ? 'warn' : ds === 0 ? 'go' : '') + '">' + (ds === null ? '—' : ds === 0 ? '0' : ds) + '</div>' +
      '<div class="hero-txt"><div class="eyebrow">' + (ds === 0 ? 'Days since last workout' : 'Days since last workout') + '</div>' +
      '<div class="hero-sub">' + (ds === null ? 'No sessions logged yet.' : ds === 0 ? 'You trained today. Nice.' :
        'Last: ' + esc(f[f.length - 1].dayName) + ', ' + fmtDate(f[f.length - 1].finishedAt)) + '</div></div></section>';

    const cards = () => EXT.homeCards.map(fn => { try { return fn() || ''; } catch (e) { console.warn(e); return ''; } }).join('');
    if (!run || !prog) return h + importCard() + cards() + weightCard() + chooseProgram();

    const pr = E.runProgress(run, prog, f, now);
    const cons = E.consistency(f, prog.days.length, now, run.startedAt);
    const streak = E.weekStreak(f, prog.days.length, now);
    const segs = [];
    for (let w = 1; w <= prog.weeks; w++) {
      const lo = (w - 1) * prog.days.length, fill = Math.max(0, Math.min(1, (pr.done - lo) / prog.days.length));
      segs.push('<i class="' + (w === prog.weeks && prog.deloadFinal ? 'dl' : '') + '"><b style="width:' + Math.round(fill * 100) + '%"></b></i>');
    }
    h += '<section class="card">' +
      '<div class="row-between"><div><div class="eyebrow">Current program</div><h2>' + esc(prog.name) + '</h2></div>' +
      '<button class="btn-sm ghost" data-act="open-program" data-id="' + prog.id + '">View</button></div>' +
      '<div class="weekline"><b>' + (pr.complete ? 'Complete' : 'Week ' + pr.week + ' of ' + prog.weeks) + '</b>' +
      (pr.deload ? '<span class="chip warn">Deload week</span>' : '') + '<span class="muted num">' + pr.done + '/' + pr.total + ' sessions</span></div>' +
      '<div class="segbar" aria-label="Program progress">' + segs.join('') + '</div>' +
      '<div class="stats4">' +
      stat(cons == null ? '—' : Math.round(cons * 100) + '%', 'On plan', cons != null && cons < 0.67 ? 'warn' : '') +
      stat(pr.thisWeek + '/' + prog.days.length, 'This week') +
      stat(streak + (streak === 1 ? ' wk' : ' wks'), 'Streak', streak >= 2 ? 'go' : '') +
      stat(E.stats(state, allPrograms(), now).lvl.level, 'Level') + '</div></section>';

    if (pr.complete) {
      h += '<section class="card accent"><div class="eyebrow">Program complete 🎓</div>' +
        '<p class="lead">You finished ' + esc(prog.name) + '. Six weeks is a good point to rotate: a new program changes the stimulus, while progression on your main lifts carries over.</p>' +
        '<div class="btn-row"><button class="btn" data-act="nav" data-v="programs">Choose next program</button>' +
        '<button class="btn ghost" data-act="start-run" data-id="' + prog.id + '">Repeat it</button></div></section>';
    }

    // next session
    const di = ui.homeDay != null && ui.homeDay < prog.days.length ? ui.homeDay : pr.nextDayIdx;
    const day = prog.days[di];
    h += '<section class="card"><div class="row-between"><div class="eyebrow">' + (di === pr.nextDayIdx ? 'Up next' : 'Selected') + '</div>' +
      '<div class="daychips">' + prog.days.map((d, i) => '<button class="daychip ' + (i === di ? 'on' : '') + '" data-act="home-day" data-i="' + i + '">' + esc(d.id) + '</button>').join('') + '</div></div>' +
      '<h2>' + esc(day.name) + '</h2><div class="muted">' + esc(day.focus || '') + (pr.deload ? ' · deload: fewer sets' : '') + '</div>' +
      '<ul class="preview">' + day.slots.map(s => {
        const t = E.targetFor(state.sessions, s.exId, { low: s.low, high: s.high, inc: s.inc || (EX[s.exId] || {}).inc, band: (EX[s.exId] || {}).band });
        const sets = pr.deload ? deloadSets(s.sets) : s.sets;
        return '<li><span>' + esc(exName(s.exId)) + '</span><span class="num muted">' + sets + '×' + s.low + '–' + s.high +
          (t.weight != null ? ' · <b class="' + (t.action === 'load-up' ? 'up' : t.action === 'deload' ? 'dn' : '') + '">' + loadTxt(EX[s.exId], t.weight) + '</b>' : '') + '</span></li>';
      }).join('') + '</ul>' +
      (pr.deloadWeek && !state.active ? deloadChoice(run, f, now) : '') +
      (state.active ? '<button class="btn big" data-act="resume">Resume workout</button>'
        : '<button class="btn big" data-act="start-session" data-i="' + di + '">Start ' + esc(day.id) + ' · ' + esc(day.name) + '</button>') + '</section>';
    if (!state.active) h += quickCard();

    h += cards();
    h += weightCard();
    const ins = E.insights({ sessions: f, EX, now, progress: pr, run, consistency: cons, weight: wStatus() });
    if (ins.length) {
      h += '<section class="card"><div class="row-between"><div class="eyebrow">Coach</div><button class="link" data-act="nav" data-v="progress">All insights</button></div>' +
        ins.slice(0, 2).map(insightHtml).join('') + '</section>';
    }
    h += backupNudge();
    return h;
  }
  const stat = (v, l, cls) => '<div class="stat ' + (cls || '') + '"><b class="num">' + v + '</b><small>' + l + '</small></div>';
  // The final-week deload is optional. The evidence for needing one is thin, so advise from the log.
  function deloadChoice(run, f, now) {
    const N = window.Nutrition, st = E.liftMomentum(f, now).stalled.length, sl = N.week(state, now).sleep;
    const why = [st >= 2 ? st + ' lifts are stalling' : '', sl != null && sl < 6.5 ? 'you\'re averaging ' + num(sl) + ' h sleep' : ''].filter(Boolean);
    return '<div class="insight ' + (why.length ? 'warn' : '') + '"><b>' + (run.skipDeload ? 'Deload skipped' : 'Deload week is optional') + '</b><p>' +
      (why.length ? 'Worth taking: ' + why.join(' and ') + '.' : 'Nothing in your log says you need it. Take it if your joints ache or you feel run down; otherwise train as normal.') +
      '</p><button class="btn-sm" data-act="deload-toggle">' + (run.skipDeload ? 'Take the deload' : 'Skip the deload') + '</button></div>';
  }
  const deloadSets = n => Math.max(1, Math.round(n * 0.6));

  function chooseProgram() {
    let h = '<section class="card"><div class="eyebrow">Get started</div><h2>Choose a program</h2>' +
      '<p class="muted">Each program runs for six weeks, with a deload in the final week, then you rotate. Your lift history carries across programs.</p></section>';
    if (!state.active) h += quickCard();
    allPrograms().forEach(p => { h += programCard(p); });
    return h;
  }
  function programCard(p) {
    const run = activeRun();
    const active = run && run.programId === p.id;
    return '<section class="card prog ' + (active ? 'active' : '') + '"><button class="prog-hit" data-act="open-program" data-id="' + p.id + '">' +
      '<div class="row-between"><h3>' + esc(p.name) + '</h3>' + (active ? '<span class="chip go">Active</span>' : p.builtin ? '' : '<span class="chip">Custom</span>') + '</div>' +
      '<div class="muted">' + esc(p.subtitle || '') + '</div>' +
      '<div class="muted num small">' + p.weeks + ' weeks · ' + p.days.length + ' days/week · ' + p.days.reduce((t, d) => t + d.slots.length, 0) + ' exercises</div></button>' +
      (active ? '' : '<button class="btn" data-act="start-run" data-id="' + p.id + '"' + (run ? ' data-confirm="Tap again to switch programs"' : '') + '>Start this program</button>') + '</section>';
  }
  // ------------------------------------------------------------ QUICK (one-off) workouts
  function quickCard() {
    return '<section class="card quick"><div><div class="eyebrow">Not at the gym?</div><b>Quick workout</b>' +
      '<p class="muted small">Start blank and add exercises as you go, or use a home template. Your program stays where it is.</p></div>' +
      '<button class="btn" data-act="quick-open">' + ICON.plus + ' Quick</button></section>';
  }
  function recentQuick() {
    const seen = {}, out = [];
    E.finished(state.sessions).filter(x => x.quick).reverse().forEach(x => {
      const k = x.dayName + '|' + x.exercises.map(e => e.exId).join(',');
      if (!seen[k] && out.length < 3) { seen[k] = 1; out.push(x); }
    });
    return out;
  }
  function quickSheet() {
    const rec = recentQuick();
    return '<div class="eyebrow">One-off workout</div><h2>Quick workout</h2>' +
      '<p class="muted small">Sets you log count toward your history, charts and coaching. Your program week and next day don\'t change.</p>' +
      '<label class="field"><span class="small muted">Name (optional)</span><input id="quick-name" type="text" maxlength="40" placeholder="Home workout" value="' + esc(ui.quickName) + '" autocomplete="off"></label>' +
      '<button class="btn big" data-act="quick-start" data-t="">Start blank</button>' +
      '<div class="eyebrow pad">Templates</div>' +
      QUICK.map(t => '<button class="li pick" data-act="quick-start" data-t="' + t.id + '"><span><b>' + esc(t.name) + '</b><br><small class="muted">' + esc(t.desc) + '</small></span><span class="num muted small">' + t.slots.length + ' ex</span></button>').join('') +
      (rec.length ? '<div class="eyebrow pad">Do one again</div>' + rec.map(x => '<button class="li pick" data-act="quick-start" data-s="' + esc(x.id) + '"><span><b>' + esc(x.dayName) + '</b><br><small class="muted">' + fmtDate(x.finishedAt) + ' · ' + x.exercises.map(e => esc(exName(e.exId))).slice(0, 3).join(', ') + (x.exercises.length > 3 ? '…' : '') + '</small></span><span class="num muted small">' + x.exercises.length + ' ex</span></button>').join('') : '');
  }
  function startQuick(templateId, fromSessionId) {
    if (state.active) return setView('workout');
    const inp = document.getElementById('quick-name');
    const typed = ((inp && inp.value) || ui.quickName || '').trim().slice(0, 40);
    let slots = [], name = typed;
    const t = QUICK.find(x => x.id === templateId);
    const past = fromSessionId && state.sessions.find(x => x.id === fromSessionId);
    if (t) { slots = t.slots; name = name || t.name; }
    else if (past) { slots = past.exercises.map(e => ({ exId: e.exId, sets: e.planned || e.sets.length, low: e.low, high: e.high, rest: e.rest })); name = name || past.dayName; }
    name = name || 'Quick workout';
    state.active = { id: uid(), programId: null, runId: null, dayId: 'quick', dayName: name, quick: true, startedAt: Date.now(),
      deload: false, week: null, cursor: 0, draft: {}, rest: null, exercises: slots.filter(x => EX[x.exId]).map(x => makeEx(x, false, true)) };
    ui.quickName = ''; ui.pickEquip = 'home';
    save(); setView('workout');
    if (!slots.length) { ui.sheet = { type: 'pick', mode: 'add' }; ui.pickQuery = ''; ui.pickMuscle = null; render(); }
  }

  function insightHtml(i) {
    return '<div class="insight ' + i.tone + '"><b>' + esc(i.title) + '</b><p>' + esc(i.body) + '</p></div>';
  }
  function backupNudge() {
    const f = E.finished(state.sessions);
    if (!f.length && (state.foodDays || []).length < 3) return '';
    // With weekly copies already on the phone, only nudge monthly for one kept somewhere else.
    if (window.B3Backup && window.B3Backup.healthy() && state.lastBackupAt && Date.now() - state.lastBackupAt < 28 * E.DAY) return '';
    const since = state.lastBackupAt ? f.filter(s => s.finishedAt > state.lastBackupAt).length : f.length;
    const days = state.lastBackupAt ? (Date.now() - state.lastBackupAt) / E.DAY : 99;
    if (since < 3 && days < 7) return '';
    return '<section class="card nudge"><div><b>Back up your log</b><p class="muted">' + (state.lastBackupAt ? since + ' sessions since your last backup.' : 'No backup yet.') +
      ' Saving a copy to Google Drive takes one tap.</p></div><button class="btn" data-act="share-backup">Back up now</button></section>';
  }

  // ------------------------------------------------------------ WORKOUT
  function makeEx(slot, deload, quick) {
    const d = EX[slot.exId];
    const inc = slot.inc || d.inc;
    const sets = deload ? deloadSets(slot.sets) : slot.sets;
    const t = E.targetFor(state.sessions, slot.exId, { low: slot.low, high: slot.high, inc, band: d.band });
    if (deload) t.reason = 'Deload week: same load, fewer sets. ' + (t.action === 'calibrate' ? t.reason : '');
    if ((quick || (state.active && state.active.quick)) && d.added) {
      if (t.action === 'calibrate') { t.weight = 0; t.reason = 'First time on this one. Bodyweight is fine (0 kg added). Stop each set with about 1–2 reps left.'; }
      else if (t.action === 'load-up') t.reason += ' No weights here? Wear a loaded backpack, slow the lowering to 3–4 seconds, or move to a harder variation.';
    }
    return { uid: uid(), exId: slot.exId, low: slot.low, high: slot.high, rest: slot.rest || d.rest, inc, planned: sets, sets: [], target: t, ss: !!slot.ss, band: !!d.band };
  }
  function startSession(dayIdx) {
    if (state.active) return setView('workout');
    const run = activeRun(); const prog = run && getProgram(run.programId);
    if (!prog) return toast('Choose a program first');
    const pr = E.runProgress(run, prog, state.sessions, Date.now());
    const day = prog.days[dayIdx];
    state.active = { id: uid(), programId: prog.id, runId: run.id, dayId: day.id, dayName: day.name, startedAt: Date.now(),
      deload: pr.deload, week: pr.week, cursor: 0, draft: {}, rest: null, exercises: day.slots.map(s => makeEx(s, pr.deload)) };
    ui.homeDay = null;
    save(); setView('workout');
  }
  const elapsed = a => mmss((Date.now() - a.startedAt) / 1000);
  function nextIncomplete(a, from) {
    const n = a.exercises.length;
    for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (a.exercises[i].sets.length < a.exercises[i].planned) return i; }
    return -1;
  }

  function viewWorkout() {
    const a = state.active;
    if (a.cursor >= a.exercises.length) a.cursor = Math.max(0, a.exercises.length - 1);
    const total = a.exercises.reduce((t, e) => t + e.planned, 0), done = a.exercises.reduce((t, e) => t + e.sets.length, 0);
    const cur = a.exercises[a.cursor];
    const next = a.exercises[a.cursor + 1];
    let h = '<div class="wk">' +
      '<header class="wk-top"><button class="icon-btn" data-act="minimise" aria-label="Minimise workout">' + ICON.down + '</button>' +
      '<div class="wk-title"><b>' + esc(a.dayName) + (a.deload ? ' <span class="chip warn">Deload</span>' : '') + '</b><span class="num muted" id="elapsed">' + elapsed(a) + '</span></div>' +
      '<button class="btn-sm" data-act="finish"' + (done < total ? ' data-confirm="Finish early?"' : '') + '>Finish</button></header>' +
      '<div class="wk-prog"><div class="bar"><i style="width:' + (total ? Math.round(done / total * 100) : 0) + '%"></i></div>' +
      '<div class="dots">' + a.exercises.map((e, i) => '<button class="dot ' + (e.sets.length >= e.planned && e.planned > 0 ? 'done ' : '') + (i === a.cursor ? 'cur' : '') +
        '" data-act="goto" data-i="' + i + '" aria-label="' + esc(exName(e.exId)) + '"></button>').join('') + '</div>' +
      '<div class="muted small num">Exercise ' + (a.exercises.length ? a.cursor + 1 : 0) + ' of ' + a.exercises.length + ' · ' + done + '/' + total + ' sets</div></div>';

    if (!cur) {
      h += a.quick && !a.exercises.length
        ? '<section class="card center"><h2>Blank workout</h2><p class="muted">Add your first exercise. Keep adding as you go, then tap Finish.</p><button class="btn big" data-act="pick" data-mode="add">' + ICON.plus + ' Add exercise</button></section>'
        : '<section class="card center"><p class="muted">No exercises left in this workout.</p><button class="btn" data-act="pick" data-mode="add">Add an exercise</button></section>';
    } else {
      h += exerciseCard(a, cur);
    }
    h += '<footer class="wk-next"><button class="icon-btn" data-act="prev" aria-label="Previous exercise"' + (a.cursor <= 0 ? ' disabled' : '') + '>' + ICON.left + '</button>' +
      '<div class="wk-next-txt"><span class="eyebrow">Next</span><b>' + (next ? esc(exName(next.exId)) : cur ? 'Last exercise' : '—') + '</b></div>' +
      '<button class="icon-btn" data-act="next" aria-label="Next exercise"' + (!next ? ' disabled' : '') + '>' + ICON.right + '</button></footer>' +
      '<div class="wk-foot"><button class="link danger" data-act="discard" data-confirm="Tap again to discard this workout">Discard workout</button></div>';
    h += restHtml();
    return h + '</div>';
  }

  function restHtml() {
    const r = state.active && state.active.rest;
    if (!r) return '';
    return '<div class="rest" id="rest"><div class="rest-in"><div class="rest-time num" id="rest-time">' + mmss((r.endsAt - Date.now()) / 1000) + '</div>' +
      '<div class="rest-label">' + esc(r.label) + '</div>' +
      '<button data-act="rest-add" data-s="-15">−15</button><button data-act="rest-add" data-s="30">+30</button><button data-act="rest-skip">Skip</button></div>' +
      '<div class="rest-bar"><i id="rest-bar"></i></div></div>';
  }

  function editorVals(a, cur) {
    if (ui.editing != null && ui.editVals) return ui.editVals;
    if (!a.draft[cur.uid]) {
      const last = cur.sets[cur.sets.length - 1], t = cur.target || {};
      a.draft[cur.uid] = last ? { w: num(last.w), r: String(last.r), rir: null } : { w: t.weight == null ? '' : num(t.weight), r: String(t.reps || cur.low), rir: null };
    }
    return a.draft[cur.uid];
  }

  function exerciseCard(a, cur) {
    const d = EX[cur.exId];
    const t = cur.target || {};
    const unit = unitOf(d);
    const tag = d.kind === 'c' && cur.low <= 6 ? ['heavy', 'Heavy'] : d.kind === 'c' ? ['size', 'Compound'] : ['iso', 'Isolation'];
    let h = '<section class="card excard">' +
      '<div class="row-between"><div><span class="tag ' + tag[0] + '">' + tag[1] + '</span>' + (cur.ss ? '<span class="tag ss">Superset</span>' : '') + '</div>' +
      '<button class="link" data-act="info" data-ex="' + cur.exId + '">' + ICON.info + ' Form tips</button></div>' +
      '<h1 class="exname">' + esc(d.name) + '</h1>' +
      '<div class="muted num">' + cur.planned + ' × ' + cur.low + '–' + cur.high + ' ' + unit + (d.side ? ' per side' : '') + ' · rest ' + fmtRest(cur.rest) + (d.added ? ' · log added kg' : d.band ? ' · log band level' : '') + '</div>';

    h += '<div class="coach ' + (t.action || '') + '"><div class="coach-t"><b class="num">' + (t.weight == null ? (d.band ? 'Pick a band' : 'Pick a load') : loadTxt(d, t.weight)) + '</b><span class="num">× ' + t.reps + ' ' + unit + '</span></div>' +
      barbellHtml(cur.exId, t.weight) +
      '<div class="coach-why">' + esc(t.reason || '') + '</div>' +
      (t.last ? '<div class="coach-last num">Last ' + fmtShort(t.last.at) + ': ' + t.last.sets.map(s => (d.band ? 'B' : '') + num(s.w) + '×' + s.r).join(' · ') + '</div>' : '') + '</div>';

    const allDone = cur.sets.length >= cur.planned;
    if (ui.editing != null || !allDone) {
      const v = editorVals(a, cur);
      const label = ui.editing != null ? 'Edit set ' + (ui.editing + 1) : 'Set ' + (cur.sets.length + 1);
      h += '<div class="editor"><div class="eyebrow">' + label + '</div><div class="steppers">' +
        stepper('w', d.band ? 'Band level' : d.added ? 'Added kg' : 'Weight kg', v.w, d.band ? 'numeric' : 'decimal') + stepper('r', unit === 'sec' ? 'Seconds' : 'Reps', v.r, 'numeric') + '</div>' +
        '<div class="rir"><span>Reps left in tank</span>' + [0, 1, 2, 3].map(x => '<button class="rir-b ' + (v.rir === x ? 'on' : '') + '" data-act="rir" data-v="' + x + '">' + (x === 3 ? '3+' : x) + '</button>').join('') + '</div>' +
        '<button class="btn big" data-act="log">' + (ui.editing != null ? 'Save set ' + (ui.editing + 1) : 'Log set ' + (cur.sets.length + 1)) + '</button>' +
        (ui.editing != null ? '<button class="btn ghost" data-act="cancel-edit">Cancel edit</button>' : '') + '</div>';
    } else {
      const ni = nextIncomplete(a, a.cursor);
      h += '<div class="alldone"><b>All ' + cur.planned + ' sets done ✓</b>' +
        (ni > -1 ? '<button class="btn big" data-act="goto" data-i="' + ni + '">Next: ' + esc(exName(a.exercises[ni].exId)) + '</button>' : '<button class="btn big" data-act="finish">Finish workout</button>') + '</div>';
    }
    h += '<div class="sets">';
    for (let i = 0; i < cur.planned; i++) {
      const s = cur.sets[i];
      if (s) {
        h += '<div class="set logged ' + (ui.editing === i ? 'editing' : '') + '"><button class="set-hit" data-act="edit-set" data-i="' + i + '">' +
          '<span class="set-no">' + (i + 1) + '</span><span class="num set-val">' + loadTxt(d, s.w) + ' × ' + s.r + '</span>' +
          (typeof s.rir === 'number' ? '<span class="rirtag">' + (s.rir >= 3 ? '3+' : s.rir) + ' RIR</span>' : '') +
          (s.pr ? '<span class="prtag">PR</span>' : '') + '<span class="set-ok">✓</span></button>' +
          '<button class="set-x" data-act="del-set" data-i="' + i + '" aria-label="Remove set ' + (i + 1) + '">' + ICON.x + '</button></div>';
      } else {
        const now = i === cur.sets.length && ui.editing == null;
        h += '<div class="set ' + (now ? 'now' : 'todo') + '"><span class="set-no">' + (i + 1) + '</span><span class="set-val muted">' + (now ? 'Up now' : 'To do') + '</span>' +
          '<button class="set-x" data-act="del-set" data-i="' + i + '" aria-label="Remove set ' + (i + 1) + '">' + ICON.x + '</button></div>';
      }
    }
    h += '</div>';

    h += '<div class="exactions"><button class="btn-sm ghost" data-act="add-set">' + ICON.plus + ' Set</button>' +
      '<button class="btn-sm ghost" data-act="pick" data-mode="swap">' + ICON.swap + ' Swap</button>' +
      '<button class="btn-sm ghost" data-act="pick" data-mode="add">' + ICON.plus + ' Exercise</button>' +
      '<button class="btn-sm ghost danger" data-act="del-ex" data-confirm="Remove?">' + ICON.x + ' Remove</button></div>';
    return h + '</section>';
  }
  // The target load drawn as a loaded barbell (20 kg bar, competition plate colours).
  const PLATES = [
    { kg: 25, fill: '#c23a32', h: 92, w: 16 }, { kg: 20, fill: '#2f5fa8', h: 92, w: 14 }, { kg: 15, fill: '#c9a22c', h: 92, w: 12 },
    { kg: 10, fill: '#2f7d4c', h: 92, w: 10 }, { kg: 5, fill: '#dcdcd8', h: 64, w: 9 }, { kg: 2.5, fill: '#c23a32', h: 52, w: 7 }, { kg: 1.25, fill: '#a7a9ae', h: 42, w: 6 }];
  function plateMath(total, bar) {
    let side = (total - bar) / 2;
    const out = [];
    PLATES.forEach(p => { while (side >= p.kg - 1e-9) { out.push(p); side = E.round2(side - p.kg); } });
    return { plates: out, rest: E.round2(side * 2) };
  }
  function barbellHtml(exId, w) {
    const d = EX[exId];
    if (!d || d.equip !== 'barbell' || d.added || !(w >= 20)) return '';
    const pm = plateMath(w, 20);
    const W = 320, H = 100, cy = 50, inL = 108, inR = 212;
    let g = '<rect class="bar-shaft" x="0" y="' + (cy - 3) + '" width="' + W + '" height="6" rx="3"/>' +
      '<rect class="bar-sleeve" x="0" y="' + (cy - 5) + '" width="' + (inL - 6) + '" height="10" rx="2"/><rect class="bar-sleeve" x="' + (inR + 6) + '" y="' + (cy - 5) + '" width="' + (W - inR - 6) + '" height="10" rx="2"/>' +
      '<rect class="bar-collar" x="' + (inL - 6) + '" y="' + (cy - 9) + '" width="6" height="18" rx="1"/><rect class="bar-collar" x="' + inR + '" y="' + (cy - 9) + '" width="6" height="18" rx="1"/>';
    let xr = inR + 7, xl = inL - 7;
    pm.plates.forEach(p => {
      const y = cy - p.h / 2;
      g += '<rect x="' + xr + '" y="' + y + '" width="' + p.w + '" height="' + p.h + '" rx="2" fill="' + p.fill + '"/>';
      g += '<rect x="' + (xl - p.w) + '" y="' + y + '" width="' + p.w + '" height="' + p.h + '" rx="2" fill="' + p.fill + '"/>';
      xr += p.w + 1; xl -= p.w + 1;
    });
    const list = pm.plates.length ? pm.plates.map(p => num(p.kg)).join(' + ') : 'empty bar';
    return '<div class="barbell"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Barbell loaded to ' + num(w) + ' kg">' + g + '</svg>' +
      '<div class="barbell-cap num"><span>Per side: ' + list + (pm.rest > 0 ? ' (+' + num(pm.rest) + ' to make up)' : '') + '</span><span>20 kg bar</span></div></div>';
  }
  function stepper(f, label, val, mode) {
    return '<div class="stepper"><label for="in-' + f + '">' + label + '</label><div class="st-row">' +
      '<button data-act="step" data-f="' + f + '" data-d="-1" aria-label="Decrease">−</button>' +
      '<input id="in-' + f + '" type="text" inputmode="' + mode + '" autocomplete="off" value="' + esc(val) + '">' +
      '<button data-act="step" data-f="' + f + '" data-d="1" aria-label="Increase">+</button></div></div>';
  }

  function logSet() {
    const a = state.active, cur = a.exercises[a.cursor], d = EX[cur.exId];
    const v = editorVals(a, cur);
    const wRaw = String(v.w).trim().replace(',', '.');
    let w = wRaw === '' ? (d.added ? 0 : NaN) : parseFloat(wRaw);
    const r = parseInt(String(v.r).trim(), 10);
    if (!(r > 0) || r > 999) return toast('Enter your ' + unitOf(d));
    if (d.band) { if (!(w >= 1 && w <= 20 && Math.round(w) === w)) return toast('Enter the band level: 1 is your lightest'); }
    else if (isNaN(w) || w < 0 || w > 1000) return toast(d.added ? 'Enter added weight (0 is fine)' : 'Enter the weight');
    w = E.round2(w);
    const set = { w, r, rir: typeof v.rir === 'number' ? v.rir : null, at: Date.now() };
    // PR check against all history plus other sets this session
    let prior = E.bestScoreBefore(state.sessions, cur.exId);
    a.exercises.forEach(e => { if (e.exId === cur.exId) e.sets.forEach((s, i) => { if (!(e === cur && i === ui.editing)) prior = Math.max(prior, E.score(s.w, s.r)); }); });
    if (prior > 0 && E.score(w, r) > prior + 1e-9) set.pr = true;

    if (ui.editing != null) {
      cur.sets[ui.editing] = set; ui.editing = null; ui.editVals = null;
      toast('Set updated');
    } else {
      cur.sets.push(set);
      if (cur.sets.length > cur.planned) cur.planned = cur.sets.length;
      a.draft[cur.uid] = { w: num(w), r: String(r), rir: null };
      if (cur.sets.length < cur.planned) startRest(cur.rest, 'Rest, then set ' + (cur.sets.length + 1));
      else {
        const ni = nextIncomplete(a, a.cursor);
        if (ni > -1) { a.cursor = ni; startRest(cur.rest, 'Rest, then ' + exName(a.exercises[ni].exId)); }
        else a.rest = null;
      }
      if (set.pr) toast('🏆 New PR: ' + loadTxt(d, w) + ' × ' + r + (d.band || !(w > 0) ? '' : ' (est. 1RM ' + kg(Math.round(E.e1rm(w, r))) + ')'));
    }
    save(); render();
  }
  function startRest(sec, label) { state.active.rest = { endsAt: Date.now() + sec * 1000, total: sec, label, done: false }; }

  function finishSession() {
    const a = state.active;
    const logged = a.exercises.filter(e => e.sets.length);
    if (!logged.length) return toast('Log at least one set, or discard the workout');
    const now = Date.now();
    const before = E.stats(state, allPrograms(), now);
    const sess = { id: a.id, programId: a.programId, runId: a.runId, dayId: a.dayId, dayName: a.dayName, startedAt: a.startedAt,
      finishedAt: now, deload: !!a.deload, week: a.week,
      exercises: logged.map(e => {
        const o = { uid: e.uid, exId: e.exId, low: e.low, high: e.high, rest: e.rest, inc: e.inc, planned: e.planned, sets: e.sets };
        if (e.band || (EX[e.exId] && EX[e.exId].band)) o.band = true;
        return o;
      }) };
    if (a.quick) sess.quick = true;
    state.sessions.push(sess);
    state.active = null;
    const after = E.stats(state, allPrograms(), now);
    const had = E.earnedBadges(before);
    let sets = 0;
    const ton = E.tonnage([sess]);
    sess.exercises.forEach(e => { sets += e.sets.length; });
    ui.summary = { id: sess.id, dayName: sess.dayName, sets, tonnage: Math.round(ton), mins: Math.round((now - sess.startedAt) / 60000),
      prs: E.prList(state.sessions).filter(p => p.sessionId === sess.id), xp: after.xp - before.xp, lvlBefore: before.lvl, lvl: after.lvl,
      badges: E.BADGES.filter(b => E.earnedBadges(after).indexOf(b.id) > -1 && had.indexOf(b.id) === -1) };
    ui.editing = null;
    save().then(() => snap('after session'));
    setView('summary');
  }

  function viewSummary() {
    const s = ui.summary, L = s.lvl;
    const up = L.level > s.lvlBefore.level;
    return '<main class="page summary"><section class="card center">' +
      '<div class="eyebrow">Session complete</div><h1>' + esc(s.dayName) + '</h1>' +
      '<div class="xp-pop num">+' + s.xp + ' XP</div>' +
      (up ? '<div class="levelup">Level up! Level ' + L.level + ': ' + esc(L.title) + '</div>' : '') +
      xpBar(L) + '</section>' +
      '<section class="stats4 card">' + stat(s.sets, 'Sets') + stat((s.tonnage / 1000).toFixed(1) + 't', 'Volume') + stat(s.mins + 'm', 'Duration') + stat(s.prs.length, 'PRs', s.prs.length ? 'go' : '') + '</section>' +
      (s.prs.length ? '<section class="card"><div class="eyebrow">Personal records</div>' + s.prs.map(p => '<div class="li"><span>🏆 ' + esc(exName(p.exId)) + '</span><span class="num">' + loadTxt(EX[p.exId], p.w) + ' × ' + p.r + '</span></div>').join('') + '</section>' : '') +
      (s.badges.length ? '<section class="card"><div class="eyebrow">Badges unlocked</div><div class="badges">' + s.badges.map(b => badgeHtml(b, true)).join('') + '</div></section>' : '') +
      backupNudge() +
      '<button class="btn big" data-act="nav" data-v="home">Done</button></main>';
  }
  function xpBar(L) {
    return '<div class="xp"><div class="row-between small"><span>Level ' + L.level + ' · ' + esc(L.title) + '</span><span class="num muted">' + L.into + ' / ' + L.span + ' XP</span></div>' +
      '<div class="bar"><i style="width:' + Math.round(L.into / L.span * 100) + '%"></i></div></div>';
  }
  const badgeHtml = (b, on) => '<div class="badge ' + (on ? 'on' : '') + '" title="' + esc(b.desc) + '"><span>' + b.icon + '</span><b>' + esc(b.name) + '</b><small>' + esc(b.desc) + '</small></div>';

  // ------------------------------------------------------------ PROGRESS
  function viewProgress() {
    const now = Date.now();
    const f = E.finished(state.sessions);
    const pcards = () => (EXT.progressCards || []).map(fn => fn() || '').join('');
    if (!f.length) return '<section class="card center"><div class="eyebrow">Progress</div><h2>Nothing here yet</h2><p class="muted">Finish your first session and your charts, records and coaching notes will appear here.</p></section>' + weightCard(true) + (window.B3Recomp ? window.B3Recomp.card() : '') + pcards();
    const st = E.stats(state, allPrograms(), now);
    const run = activeRun(), prog = run && getProgram(run.programId);
    const pr = prog ? E.runProgress(run, prog, f, now) : null;
    const cons = prog ? E.consistency(f, prog.days.length, now, run.startedAt) : null;
    let h = '<section class="card lvl"><div class="lvl-badge num">' + st.lvl.level + '</div><div class="lvl-txt"><div class="eyebrow">Level</div><h2>' + esc(st.lvl.title) + '</h2>' + xpBar(st.lvl) + '</div></section>';
    h += '<section class="stats4 card">' + stat(st.sessions, 'Sessions') + stat(st.prs, 'PRs') + stat((st.tonnage / 1000).toFixed(1) + 't', 'Lifted') + stat(st.streak + 'w', 'Streak', st.streak >= 2 ? 'go' : '') + '</section>';

    const ins = E.insights({ sessions: f, EX, now, progress: pr, run, consistency: cons, weight: wStatus() });
    h += weightCard(true) + (window.B3Recomp ? window.B3Recomp.card() : '');
    h += '<section class="card"><div class="eyebrow">Coach review</div>' + (ins.length ? ins.map(insightHtml).join('') : '<p class="muted">Nothing to flag. Keep doing what you are doing.</p>') + '</section>';

    // lift chart
    const counts = {};
    f.forEach(s => s.exercises.forEach(e => { counts[e.exId] = (counts[e.exId] || 0) + 1; }));
    const lifts = Object.keys(counts).filter(id => EX[id]).sort((a, b) => counts[b] - counts[a] || exName(a).localeCompare(exName(b)));
    if (!ui.chartEx || !counts[ui.chartEx]) ui.chartEx = lifts.find(id => EX[id].kind === 'c') || lifts[0];
    const ser = E.liftSeries(f, ui.chartEx, EX, state.settings.bodyweight);
    const pts = ser.points.map(p => ({ x: p.at, y: ser.metric === 'e1rm' || ser.metric === 'band' ? p.e1rm : p.r, deload: p.deload, lbl: (ser.metric === 'band' ? 'B' : '') + num(p.w) + '×' + p.r }));
    const first = pts[0], last = pts[pts.length - 1];
    const best = pts.reduce((m, p) => (p.y > m ? p.y : m), 0);
    const ch = first && first.y > 0 ? Math.round((last.y / first.y - 1) * 100) : 0;
    h += '<section class="card"><div class="eyebrow">Lift progress</div>' +
      '<select class="sel" data-act-change="chart-ex" aria-label="Choose lift">' + lifts.map(id => '<option value="' + id + '"' + (id === ui.chartEx ? ' selected' : '') + '>' + esc(exName(id)) + ' (' + counts[id] + ')</option>').join('') + '</select>' +
      '<div class="stats3">' + stat(num(last.y) + (ser.metric === 'e1rm' ? '' : ''), ser.metric === 'e1rm' ? 'Est. 1RM kg' : ser.metric === 'band' ? 'Band score' : 'Best reps') + stat(num(best), 'All-time best') +
      stat((ch >= 0 ? '+' : '') + ch + '%', 'Since first', ch > 0 ? 'go' : ch < 0 ? 'warn' : '') + '</div>' +
      lineChart(pts, ser.metric === 'e1rm' ? 'kg' : '') +
      '<div class="muted small">' + (ser.metric === 'e1rm' ? 'Estimated 1RM (Epley) from your best set each session. It tracks strength even when weight and reps both change.' : ser.metric === 'band' ? 'Band score combines band level and reps from your best set each session. Band tension varies with stretch and brand, so compare it only within this exercise.' : 'Bodyweight lift: add your bodyweight under More to chart estimated strength.') + ' Hollow points are deload sessions.</div></section>';

    // weekly volume
    const ws = E.weeklySets(f, EX, now, 14);
    const maxV = Math.max(24, ...Object.values(ws));
    h += '<section class="card"><div class="eyebrow">Weekly hard sets per muscle</div><div class="muted small">Average of the last 2 weeks. The shaded band is 10–20 sets, the common evidence-based target for growth.</div><div class="vol">' +
      Object.keys(MUSCLES).map(m => {
        const v = ws[m] || 0, pct = v / maxV * 100;
        const cls = m === 'core' || m === 'calves' ? '' : v < 8 ? 'low' : v > 24 ? 'high' : 'ok';
        return '<div class="vol-row"><span>' + MUSCLES[m] + '</span><div class="vol-track"><div class="vol-band" style="left:' + (10 / maxV * 100) + '%;width:' + (10 / maxV * 100) + '%"></div><i class="' + cls + '" style="width:' + pct + '%"></i></div><b class="num">' + num(v) + '</b></div>';
      }).join('') + '</div></section>';

    h += '<section class="card"><div class="eyebrow">Consistency · last 12 weeks</div>' + heatmap(f, now) + '</section>';

    const earned = E.earnedBadges(st);
    h += '<section class="card"><div class="eyebrow">Badges · ' + earned.length + '/' + E.BADGES.length + '</div><div class="badges">' + E.BADGES.map(b => badgeHtml(b, earned.indexOf(b.id) > -1)).join('') + '</div></section>';

    // history
    const hist = f.slice().reverse();
    h += '<section class="card"><div class="eyebrow">History</div>' + hist.slice(0, ui.histLimit).map(s => {
      let sets = 0; const ton = E.tonnage([s]); s.exercises.forEach(e => { sets += e.sets.length; });
      const n = st.prsBySession[s.id] || 0;
      return '<button class="li hist" data-act="sess" data-id="' + esc(s.id) + '"><span><b>' + esc(s.dayName) + '</b>' + (s.deload ? ' <span class="chip warn">Deload</span>' : '') + (s.quick ? ' <span class="chip">Quick</span>' : '') + '<br><small class="muted">' + fmtDate(s.finishedAt) + '</small></span>' +
        '<span class="num muted small">' + sets + ' sets · ' + (ton / 1000).toFixed(1) + 't' + (n ? ' · 🏆' + n : '') + '</span></button>';
    }).join('') + (hist.length > ui.histLimit ? '<button class="btn ghost" data-act="more-hist">Show more</button>' : '') + '</section>';
    return h + pcards();
  }

  function lineChart(pts, unit) {
    if (pts.length < 2) return '<div class="chart-empty muted">Log this lift twice to see a trend line.</div>';
    const W = 340, H = 170, L = 38, R = 12, T = 12, B = 24;
    const ys = pts.map(p => p.y);
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const pad = Math.max((hi - lo) * 0.15, hi * 0.03, 1);
    lo = Math.max(0, lo - pad); hi = hi + pad;
    const X = i => L + (W - L - R) * (pts.length === 1 ? 0.5 : i / (pts.length - 1));
    const Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let g = '';
    for (let k = 0; k <= 3; k++) {
      const v = lo + (hi - lo) * k / 3, y = Y(v);
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" class="grid"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" class="axis" text-anchor="end">' + Math.round(v) + '</text>';
    }
    let best = -Infinity;
    const path = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
    const dots = pts.map((p, i) => {
      const isPr = p.y > best + 1e-9 && i > 0; if (p.y > best) best = p.y;
      return '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="' + (isPr ? 4.5 : 3) + '" class="' + (p.deload ? 'dl' : isPr ? 'pr' : 'pt') + '"><title>' + fmtShort(p.x) + ': ' + p.lbl + '</title></circle>';
    }).join('');
    const lastP = pts[pts.length - 1];
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Trend chart">' + g +
      '<path d="' + path + '" class="line"/>' + dots +
      '<text x="' + L + '" y="' + (H - 6) + '" class="axis">' + fmtShort(pts[0].x) + '</text>' +
      '<text x="' + (W - R) + '" y="' + (H - 6) + '" class="axis" text-anchor="end">' + fmtShort(lastP.x) + '</text>' +
      '<text x="' + Math.min(X(pts.length - 1), W - R) + '" y="' + Math.max(Y(lastP.y) - 9, 10) + '" class="val" text-anchor="end">' + num(lastP.y) + (unit ? ' ' + unit : '') + '</text></svg>';
  }

  function heatmap(f, now) {
    const days = {};
    f.forEach(s => { const k = E.dayStart(s.finishedAt); days[k] = (days[k] || 0) + 1; });
    const ws = E.weekStart(now);
    const cols = 12, size = 22, gap = 4, L = 18;
    let g = '';
    ['M', '', 'W', '', 'F', '', 'S'].forEach((d, r) => { if (d) g += '<text x="0" y="' + (r * (size + gap) + 15) + '" class="axis">' + d + '</text>'; });
    for (let c = 0; c < cols; c++) {
      const start = new Date(ws); start.setDate(start.getDate() - (cols - 1 - c) * 7);
      for (let r = 0; r < 7; r++) {
        const d = new Date(start); d.setDate(d.getDate() + r);
        const k = d.getTime(), future = k > now;
        const n = days[k] || 0;
        g += '<rect x="' + (L + c * (size + gap)) + '" y="' + (r * (size + gap)) + '" width="' + size + '" height="' + size + '" rx="5" class="hm ' + (future ? 'fut' : n ? 'on' : '') + '"><title>' + fmtShort(k) + (n ? ': trained' : '') + '</title></rect>';
      }
    }
    const W = L + cols * (size + gap), H = 7 * (size + gap);
    return '<svg class="heat" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Training days over the last 12 weeks">' + g + '</svg>';
  }

  // ------------------------------------------------------------ BODYWEIGHT
  const STATUS_CHIP = { on: ['go', 'On pace'], slow: ['warn', 'Too slow'], fast: ['warn', 'Too fast'], losing: ['bad', 'Losing'],
    learning: ['', 'Learning trend'], ended: ['', 'Goal ended'] };
  const sgn = v => (v > 0 ? '+' : '') + num(v);
  const f1 = v => (v == null ? '—' : (Math.round(v * 10) / 10).toFixed(1));
  const todayEntry = () => (state.weighIns || []).filter(x => E.dayStart(x.at) === E.dayStart(Date.now())).sort((a, b) => b.at - a.at)[0] || null;
  function wDraft() {
    if (!ui.wDraft) {
      const t = todayEntry(), last = (state.weighIns || []).slice().sort((a, b) => b.at - a.at)[0];
      ui.wDraft = { kg: t ? num(t.kg) : last ? num(last.kg) : '', waist: t && t.waist ? num(t.waist) : '' };
    }
    return ui.wDraft;
  }
  function statusChip(ws) {
    const c = STATUS_CHIP[ws.status];
    return c ? '<span class="chip ' + c[0] + '">' + c[1] + '</span>' : '';
  }
  function weighForm(full) {
    const v = wDraft(), t = todayEntry();
    return '<div class="wform"><div class="steppers">' +
      '<div class="stepper"><label for="w-kg">Weight kg</label><div class="st-row"><button data-act="w-step" data-d="-1" aria-label="Decrease">−</button>' +
      '<input id="w-kg" type="text" inputmode="decimal" autocomplete="off" value="' + esc(v.kg) + '" placeholder="kg"><button data-act="w-step" data-d="1" aria-label="Increase">+</button></div></div>' +
      (full ? '<div class="stepper"><label for="w-waist">Waist cm (optional)</label><div class="st-row solo"><input id="w-waist" type="text" inputmode="decimal" autocomplete="off" value="' + esc(v.waist) + '" placeholder="at navel"></div></div>' : '') +
      '</div><button class="btn" data-act="w-log">' + (t ? 'Update today’s weigh-in' : 'Log weigh-in') + '</button></div>';
  }

  // Compact card for Home and Progress.
  function weightCard(summaryOnly) {
    const ws = wStatus(), t = todayEntry();
    let h = '<section class="card wcard"><div class="row-between"><div class="eyebrow">Bodyweight</div><button class="link" data-act="nav" data-v="weight">' +
      (ws.plan ? 'Goal & trend' : 'Trend') + ' ' + ICON.right + '</button></div>';
    if (ws.last) {
      h += '<div class="wline"><b class="num">' + f1(ws.trend) + ' kg</b><span class="muted small">trend</span>' + statusChip(ws) + '</div>' +
        '<div class="muted small num">' + (ws.rate ? sgn(ws.rate.kgPerWeek) + ' kg/week over ' + ws.rate.span + ' days' : 'Rate needs 4+ weigh-ins over 10+ days') +
        (ws.plan && ws.status !== 'ended' ? ' · target ' + num(ws.plan.lo) + '–' + num(ws.plan.hi) : '') + '</div>';
    } else h += '<p class="muted">Weigh in most mornings and the app will track your real trend, not the daily noise.</p>';
    if (!summaryOnly) h += t ? '<div class="muted small wdone">Today: ' + kg(t.kg) + ' ✓</div>' : weighForm(false);
    return h + '</section>';
  }

  function viewWeight() {
    const now = Date.now(), ws = wStatus(), plan = ws.plan;
    let h = '<button class="back" data-act="nav" data-v="progress">' + ICON.left + ' Progress</button>';
    h += '<section class="card"><div class="eyebrow">Bodyweight</div><h2>' + (ws.last ? f1(ws.trend) + ' kg trend' : 'Start tracking') + ' ' + statusChip(ws) + '</h2>' +
      '<p class="muted small">Weigh in most mornings: after the toilet, before food or drink, same scale. The app smooths out water and gut swings, so only the trend matters.</p>' +
      weighForm(true) + '</section>';

    if (ws.last) {
      const first = plan ? ws.daily.find(p => p.day >= E.dayStart(plan.startAt)) : ws.daily[0];
      const change = first ? E.round2(ws.trend - first.trend) : 0;
      h += '<section class="card"><div class="stats3">' +
        stat(ws.rate ? sgn(ws.rate.kgPerWeek) : '—', 'kg / week', ws.status === 'on' ? 'go' : ['slow', 'fast', 'losing'].indexOf(ws.status) > -1 ? 'warn' : '') +
        stat(sgn(Math.round(change * 10) / 10), plan ? 'Since goal' : 'Since first') +
        stat(ws.projected != null ? f1(ws.projected) : plan ? '—' : ws.daysSince === 0 ? 'Today' : ws.daysSince + 'd', ws.projected != null ? 'Projected end' : plan ? 'Projected end' : 'Last weigh-in') + '</div>' +
        weightChart(ws, now) +
        '<div class="muted small">Dots are daily weigh-ins, the line is your smoothed trend' + (plan ? ', the shaded band is your planned path' : '') + '.</div></section>';
      const mom = E.liftMomentum(state.sessions, now);
      const ins = E.weightInsights(ws, { stalled: mom.stalled.length, climbing: mom.climbing.length });
      if (ins.length) h += '<section class="card"><div class="eyebrow">Coach</div>' + ins.map(insightHtml).join('') + '</section>';
    }

    h += plan && !ui.goalDraft ? goalSummary(ws) : goalNow() === 'gain' || ui.goalDraft ? goalForm(ws) : goalCard(ws);

    if (ws.daily.length) {
      const rows = ws.daily.slice().reverse();
      h += '<section class="card"><div class="eyebrow">Weigh-ins</div>' + rows.slice(0, ui.wHist).map(p =>
        '<div class="li"><span>' + fmtDate(p.day) + '<br><small class="muted num">trend ' + f1(p.trend) + (p.waist ? ' · waist ' + f1(p.waist) + ' cm' : '') + '</small></span>' +
        '<span><b class="num">' + f1(p.kg) + ' kg</b> <button class="icon-btn sm danger" data-act="w-del" data-day="' + p.day + '" data-confirm="Delete?" aria-label="Delete weigh-in">' + ICON.x + '</button></span></div>').join('') +
        (rows.length > ui.wHist ? '<button class="btn ghost" data-act="w-more">Show more</button>' : '') + '</section>';
    }
    return h;
  }

  function goalCard(ws) {
    const N = window.Nutrition, g = goalNow(), gd = N.guard(g, ws.rate ? ws.rate.kgPerWeek : null, ws.trend);
    return '<section class="card"><div class="eyebrow">Goal</div><h3>' + esc(N.GOALS[g].label) + '</h3>' +
      '<p class="muted small">' + (g === 'recomp' ? 'Weight should stay roughly flat while your lifts climb and your waist holds or shrinks.' : 'Weight should fall slowly, by no more than about 1% a week.') + ' Food targets, this page and the coach all follow this one goal.</p>' +
      (gd ? '<div class="insight ' + (gd.level === 'ok' ? 'good' : 'warn') + '"><p>' + esc(gd.text) + '</p></div>' : '') +
      '<div class="btn-row"><button class="btn ghost" data-act="food-targets">Change goal</button><button class="btn ghost" data-act="goal-new">Plan a lean gain</button></div></section>';
  }
  function goalSummary(ws) {
    const p = ws.plan, now = Date.now();
    const weeksIn = Math.max(0, Math.min(p.weeks, Math.floor((now - p.startAt) / (7 * E.DAY))));
    return '<section class="card"><div class="eyebrow">Goal · ' + esc(p.label) + ' gain</div>' +
      '<h3>Week ' + Math.min(p.weeks, weeksIn + 1) + ' of ' + p.weeks + '</h3>' +
      '<div class="li"><span>Started</span><b class="num">' + kg(p.startKg) + ' · ' + fmtShort(p.startAt) + '</b></div>' +
      '<div class="li"><span>Target rate</span><b class="num">' + num(p.lo) + '–' + num(p.hi) + ' kg/week</b></div>' +
      (ws.band ? '<div class="li"><span>Planned range today</span><b class="num">' + num(ws.band[0]) + '–' + num(ws.band[1]) + ' kg' +
        (ws.offPlan ? ' <span class="chip ' + (ws.offPlan < 0 ? 'warn' : 'warn') + '">' + sgn(ws.offPlan) + '</span>' : '') + '</b></div>' : '') +
      '<div class="li"><span>End (' + fmtShort(p.endAt) + ')</span><b class="num">' + num(p.endLo) + '–' + num(p.endHi) + ' kg</b></div>' +
      (ws.protein ? '<div class="li"><span>Protein</span><b class="num">' + ws.protein[0] + '–' + ws.protein[1] + ' g/day</b></div>' : '') +
      (ws.waist ? '<div class="li"><span>Waist</span><b class="num">' + f1(ws.waist.from) + ' → ' + f1(ws.waist.to) + ' cm (' + sgn(ws.waist.change) + ')</b></div>' : '') +
      '<p class="muted small">Judge the rate, not the gap: if you are behind, don’t binge to catch up, just get the rate into the band. The scale can’t tell muscle from fat, so read it alongside your lifts and waist.</p>' +
      '<div class="btn-row"><button class="btn ghost" data-act="goal-edit">Edit goal</button><button class="btn ghost danger" data-act="goal-end" data-confirm="Tap again to end goal">End goal</button></div></section>';
  }

  function goalDraft(ws) {
    if (!ui.goalDraft) ui.goalDraft = { startKg: ws.trend != null ? num(ws.trend) : '', weeks: 26, pace: 'moderate', editing: false };
    return ui.goalDraft;
  }
  function goalPreview() {
    const g = ui.goalDraft, start = parseFloat(String(g.startKg).replace(',', '.'));
    if (!(start > 30 && start < 300)) return '<p class="muted small">Enter your starting weight.</p>';
    const p = E.goalPlan({ startKg: start, startAt: Date.now(), weeks: g.weeks, pace: g.pace });
    return '<p class="lead num">Gain <b>' + num(p.lo) + '–' + num(p.hi) + ' kg a week</b>, finishing around <b>' + num(p.endLo) + '–' + num(p.endHi) + ' kg</b> by ' + fmtShort(p.endAt) + '.</p>' +
      '<p class="muted small">' + esc(E.PACES[p.pace].desc) + ' Protein: about ' + Math.round(start * 1.6) + '–' + Math.round(start * 2.2) + ' g a day (1.6–2.2 g/kg).</p>';
  }
  function goalForm(ws) {
    const g = goalDraft(ws);
    return '<section class="card" id="goal-form"><div class="eyebrow">' + (g.editing ? 'Edit goal' : 'Weight-gain goal') + '</div><h3>Lean gain plan</h3>' +
      '<div class="gform"><label class="fld">Starting weight (kg)<input id="g-start" inputmode="decimal" value="' + esc(g.startKg) + '"></label>' +
      '<label class="fld">Length<select data-act-change="g-weeks">' + [[13, '3 months'], [17, '4 months'], [26, '6 months'], [39, '9 months'], [52, '12 months']]
        .map(o => '<option value="' + o[0] + '"' + (o[0] === g.weeks ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label></div>' +
      '<div class="eyebrow pad">Pace</div><div class="paces">' + Object.keys(E.PACES).map(k => '<button class="pace ' + (g.pace === k ? 'on' : '') + '" data-act="g-pace" data-v="' + k + '"><b>' + E.PACES[k].label +
        '</b><small class="num">' + E.PACES[k].lo + '–' + E.PACES[k].hi + '%/wk</small></button>').join('') + '</div>' +
      '<div id="g-preview">' + goalPreview() + '</div>' +
      '<div class="btn-row"><button class="btn" data-act="goal-save">' + (g.editing ? 'Save goal' : 'Start goal') + '</button>' +
      (g.editing || goalNow() !== 'gain' ? '<button class="btn ghost" data-act="goal-cancel">Cancel</button>' : '') + '</div></section>';
  }

  function logWeight() {
    const v = wDraft();
    const k = parseFloat(String(v.kg).trim().replace(',', '.'));
    if (!(k > 20 && k < 400)) return toast('Enter your weight in kg');
    const wRaw = String(v.waist || '').trim().replace(',', '.');
    const waist = wRaw === '' ? null : parseFloat(wRaw);
    if (waist != null && !(waist > 30 && waist < 250)) return toast('Waist should be in cm');
    const t = todayEntry();
    if (t) { t.kg = E.round2(k); t.at = Date.now(); if (waist != null) t.waist = E.round2(waist); }
    else state.weighIns.push(Object.assign({ id: 'w-' + uid(), at: Date.now(), kg: E.round2(k) }, waist != null ? { waist: E.round2(waist) } : {}));
    const ws = wStatus();
    if (ws.trend) state.settings.bodyweight = Math.round(ws.trend * 10) / 10;
    ui.wDraft = null;
    save(); render();
    toast((t ? 'Updated: ' : 'Logged: ') + num(k) + ' kg');
  }

  function weightChart(ws, now) {
    const pts = ws.daily;
    if (pts.length < 2) return '<div class="chart-empty muted">Log a second weigh-in to see your trend.</div>';
    const plan = ws.plan;
    const W = 340, H = 180, L = 38, R = 12, T = 12, B = 24;
    let x0 = pts[0].day, x1 = Math.max(pts[pts.length - 1].day, E.dayStart(now)) + 2 * E.DAY;
    if (plan) x0 = Math.min(x0, E.dayStart(plan.startAt));
    const ys = pts.map(p => p.kg).concat(pts.map(p => p.trend));
    let band = null;
    if (plan) {
      const a = Math.max(x0, plan.startAt), b = Math.min(x1, plan.endAt);
      if (b > a) { const pa = E.planAt(plan, a), pb = E.planAt(plan, b); band = { a, b, pa, pb }; ys.push(pa[0], pb[1]); }
    }
    let lo = Math.min(...ys), hi = Math.max(...ys);
    const pad = Math.max((hi - lo) * 0.12, 0.4); lo -= pad; hi += pad;
    const X = t => L + (W - L - R) * (t - x0) / Math.max(1, x1 - x0);
    const Y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let g = '';
    for (let k = 0; k <= 3; k++) {
      const v = lo + (hi - lo) * k / 3, y = Y(v);
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y + '" y2="' + y + '" class="grid"/><text x="' + (L - 6) + '" y="' + (y + 4) + '" class="axis" text-anchor="end">' + v.toFixed(1) + '</text>';
    }
    if (band) g += '<polygon class="wband" points="' + [[band.a, band.pa[0]], [band.b, band.pb[0]], [band.b, band.pb[1]], [band.a, band.pa[1]]].map(q => X(q[0]).toFixed(1) + ',' + Y(q[1]).toFixed(1)).join(' ') + '"/>';
    g += pts.map(p => '<circle cx="' + X(p.day).toFixed(1) + '" cy="' + Y(p.kg).toFixed(1) + '" r="2.6" class="wdot"><title>' + fmtShort(p.day) + ': ' + f1(p.kg) + ' kg</title></circle>').join('');
    g += '<path class="line" d="' + pts.map((p, i) => (i ? 'L' : 'M') + X(p.day).toFixed(1) + ' ' + Y(p.trend).toFixed(1)).join(' ') + '"/>';
    const lp = pts[pts.length - 1];
    g += '<text x="' + (L + 2) + '" y="' + (H - 6) + '" class="axis">' + fmtShort(x0) + '</text><text x="' + (W - R) + '" y="' + (H - 6) + '" class="axis" text-anchor="end">' + fmtShort(x1) + '</text>' +
      '<text x="' + Math.min(X(lp.day), W - R) + '" y="' + Math.max(Y(lp.trend) - 9, 10) + '" class="val" text-anchor="end">' + f1(lp.trend) + ' kg</text>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Bodyweight trend">' + g + '</svg>';
  }

  // ------------------------------------------------------------ PROGRAMS
  function viewPrograms() {
    let h = '<section class="card"><div class="eyebrow">Programs</div><h2>Your training blocks</h2><p class="muted">Run a program for its full length, then rotate. Built-in programs are locked; duplicate one to make your own version.</p>' +
      '<button class="btn" data-act="new-program">' + ICON.plus + ' Create custom program</button></section>';
    allPrograms().forEach(p => { h += programCard(p); });
    return h;
  }
  function viewProgram() {
    const p = getProgram(ui.programId);
    if (!p) { ui.view = 'programs'; return viewPrograms(); }
    const run = activeRun(), active = run && run.programId === p.id;
    let h = '<button class="back" data-act="nav" data-v="programs">' + ICON.left + ' Programs</button>' +
      '<section class="card"><div class="eyebrow">' + (p.builtin ? 'Built-in program' : 'Custom program') + (active ? ' · active' : '') + '</div><h2>' + esc(p.name) + '</h2>' +
      '<div class="muted num">' + p.weeks + ' weeks · ' + p.days.length + ' days/week' + (p.deloadFinal ? ' · deload in the final week' : '') + '</div>' +
      (p.desc ? '<p class="lead">' + esc(p.desc) + '</p>' : '') +
      (p.notes && p.notes.length ? '<ul class="notes">' + p.notes.map(n => '<li>' + esc(n) + '</li>').join('') + '</ul>' : '') +
      '<div class="btn-row">' + (active ? '<button class="btn ghost" data-act="end-run" data-confirm="Tap again to end this program">End program</button>'
        : '<button class="btn" data-act="start-run" data-id="' + p.id + '"' + (run ? ' data-confirm="Tap again to switch"' : '') + '>Start this program</button>') +
      '<button class="btn ghost" data-act="dup-program" data-id="' + p.id + '">Duplicate &amp; edit</button>' +
      (!p.builtin ? '<button class="btn ghost" data-act="edit-program" data-id="' + p.id + '">Edit</button><button class="btn ghost danger" data-act="del-program" data-id="' + p.id + '" data-confirm="Tap again to delete">Delete</button>' : '') + '</div></section>';
    p.days.forEach(d => {
      h += '<section class="card"><div class="eyebrow">Day ' + esc(d.id) + '</div><h3>' + esc(d.name) + '</h3>' +
        d.slots.map(s => '<button class="li" data-act="info" data-ex="' + s.exId + '"><span>' + esc(exName(s.exId)) + (s.ss ? ' <span class="tag ss">SS</span>' : '') + '</span><span class="num muted">' + s.sets + ' × ' + s.low + '–' + s.high + ' · ' + fmtRest(s.rest) + '</span></button>').join('') + '</section>';
    });
    return h;
  }

  // ------------------------------------------------------------ BUILDER
  function viewBuilder() {
    const b = ui.builder;
    if (!b) { ui.view = 'programs'; return viewPrograms(); }
    let h = '<button class="back" data-act="cancel-builder">' + ICON.left + ' Cancel</button>' +
      '<section class="card"><div class="eyebrow">' + (b.editing ? 'Edit program' : 'New program') + '</div>' +
      '<label class="fld">Name<input data-b="name" value="' + esc(b.name) + '" maxlength="40"></label>' +
      '<label class="fld">Length<select data-b="weeks">' + [4, 5, 6, 7, 8, 10, 12].map(w => '<option' + (w === b.weeks ? ' selected' : '') + '>' + w + '</option>').join('') + '</select></label>' +
      '<label class="chk"><input type="checkbox" data-b="deload"' + (b.deloadFinal ? ' checked' : '') + '> Deload in the final week (recommended)</label>' +
      '<p class="muted small">Aim for each muscle to be trained at least twice a week, with about 10–20 hard sets per muscle per week, and one heavy compound first in each session.</p></section>';
    b.days.forEach((d, di) => {
      h += '<section class="card"><div class="row-between"><div class="eyebrow">Day ' + (di + 1) + '</div>' +
        (b.days.length > 1 ? '<button class="link danger" data-act="b-del-day" data-d="' + di + '" data-confirm="Remove day?">Remove day</button>' : '') + '</div>' +
        '<label class="fld">Day name<input data-b="dayname" data-d="' + di + '" value="' + esc(d.name) + '" maxlength="30"></label>';
      d.slots.forEach((s, si) => {
        h += '<div class="slot"><div class="row-between"><b>' + esc(exName(s.exId)) + '</b><span class="slot-btns">' +
          '<button class="icon-btn sm" data-act="b-move" data-d="' + di + '" data-s="' + si + '" data-dir="-1" aria-label="Move up"' + (si === 0 ? ' disabled' : '') + '>' + ICON.up + '</button>' +
          '<button class="icon-btn sm" data-act="b-move" data-d="' + di + '" data-s="' + si + '" data-dir="1" aria-label="Move down"' + (si === d.slots.length - 1 ? ' disabled' : '') + '>' + ICON.down + '</button>' +
          '<button class="icon-btn sm danger" data-act="b-del" data-d="' + di + '" data-s="' + si + '" aria-label="Remove">' + ICON.x + '</button></span></div>' +
          '<div class="slot-f">' + ['sets', 'low', 'high', 'rest'].map(k => '<label>' + { sets: 'Sets', low: 'Reps min', high: 'Reps max', rest: 'Rest s' }[k] +
            '<input inputmode="numeric" data-b="slot" data-d="' + di + '" data-s="' + si + '" data-k="' + k + '" value="' + s[k] + '"></label>').join('') + '</div></div>';
      });
      h += '<button class="btn ghost" data-act="pick" data-mode="builder" data-d="' + di + '">' + ICON.plus + ' Add exercise</button></section>';
    });
    if (b.days.length < 6) h += '<button class="btn ghost" data-act="b-add-day">' + ICON.plus + ' Add day</button>';
    h += '<button class="btn big" data-act="b-save">Save program</button>';
    return h;
  }
  function openBuilder(src, editing) {
    const p = src ? clone(src) : { name: 'My program', weeks: 6, deloadFinal: true, days: [{ id: 'A', name: 'Day A', slots: [] }] };
    ui.builder = { id: editing ? p.id : null, editing: !!editing, name: editing ? p.name : (src ? p.name + ' (copy)' : p.name), weeks: p.weeks, deloadFinal: p.deloadFinal !== false,
      days: p.days.map(d => ({ id: d.id, name: d.name, slots: d.slots.map(s => ({ exId: s.exId, sets: s.sets, low: s.low, high: s.high, rest: s.rest, ss: !!s.ss })) })) };
    setView('builder');
  }
  function saveBuilder() {
    const b = ui.builder;
    const name = (b.name || '').trim();
    if (!name) return toast('Give the program a name');
    if (!b.days.length || b.days.some(d => !d.slots.length)) return toast('Every day needs at least one exercise');
    for (const d of b.days) for (const s of d.slots) {
      const v = ['sets', 'low', 'high', 'rest'].map(k => parseInt(s[k], 10));
      if (v.some(x => !(x > 0)) || v[0] > 10 || v[1] > v[2] || v[2] > 100 || v[3] > 600) return toast('Check ' + exName(s.exId) + ': sets 1–10, reps min ≤ max');
      s.sets = v[0]; s.low = v[1]; s.high = v[2]; s.rest = v[3];
    }
    const prog = { id: b.id || 'custom-' + uid(), builtin: false, name, subtitle: 'Custom · ' + b.days.length + ' days', weeks: +b.weeks, deloadFinal: !!b.deloadFinal,
      desc: '', notes: [], days: b.days.map((d, i) => ({ id: String.fromCharCode(65 + i), name: (d.name || '').trim() || 'Day ' + String.fromCharCode(65 + i), focus: d.slots.slice(0, 3).map(s => exName(s.exId)).join(' · '), slots: d.slots })) };
    const i = state.customPrograms.findIndex(p => p.id === prog.id);
    if (i > -1) state.customPrograms[i] = prog; else state.customPrograms.push(prog);
    ui.builder = null;
    save(); toast('Program saved');
    setView('program', { programId: prog.id });
  }

  // ------------------------------------------------------------ MORE
  function viewMore() {
    const hl = Store.health;
    const f = E.finished(state.sessions);
    let h = '<section class="card"><div class="eyebrow">Backup</div><h2>Your data</h2>' +
      '<p class="muted">Everything is stored on this phone in two places at once, with automatic snapshots. A backup file you keep elsewhere (Google Drive is ideal) is the final safety net.</p>' +
      '<div class="li"><span>Last backup</span><b>' + (state.lastBackupAt ? fmtDate(state.lastBackupAt) : 'Never') + '</b></div>' +
      '<div class="btn-row"><button class="btn" data-act="share-backup">Back up / share</button><button class="btn ghost" data-act="export">Download file</button></div>' +
      '<label class="btn ghost file">Restore from backup file<input type="file" accept=".json,application/json" data-act-change="import"></label>' +
      '<p class="muted small">Restoring merges with what is already here. Nothing is overwritten, and a snapshot is taken first.</p></section>';

    h += '<section class="card"><div class="eyebrow">Storage health</div>' +
      health('Main database (IndexedDB)', hl.idb) + health('Mirror copy (localStorage)', hl.ls) +
      health('Protected from automatic clearing', hl.persisted, hl.persisted ? '' : '<button class="btn-sm ghost" data-act="persist">Request</button>') +
      '<div class="li"><span>Sessions stored</span><b class="num">' + f.length + '</b></div>' +
      '<button class="btn ghost" data-act="snaps">' + (ui.snaps ? 'Refresh snapshots' : 'View snapshots') + '</button>' +
      (ui.snaps ? (ui.snaps.length ? ui.snaps.map(s => '<div class="li"><span>' + fmtDate(s.at) + ' ' + new Date(s.at).toLocaleTimeString('en-AU', { hour: 'numeric', minute: '2-digit' }) + '<br><small class="muted">' + esc(s.reason) + ' · ' + s.sessions + ' sessions</small></span>' +
        '<button class="btn-sm ghost" data-act="snap-restore" data-id="' + s.id + '" data-confirm="Restore?">Restore</button></div>').join('') : '<p class="muted small">No snapshots yet.</p>') : '') + '</section>';

    h += '<section class="card"><div class="eyebrow">Settings</div>' +
      '<label class="fld">Bodyweight (kg). Used for chin-up, dip and other bodyweight-lift strength estimates. Updates itself from your weigh-ins<input id="set-bw" inputmode="decimal" value="' + esc(state.settings.bodyweight == null ? '' : state.settings.bodyweight) + '" placeholder="optional"></label>' +
      '<label class="chk"><input type="checkbox" data-set="sound"' + (state.settings.sound ? ' checked' : '') + '> Sound and vibration when rest ends</label>' +
      '<label class="chk"><input type="checkbox" data-set="wakeLock"' + (state.settings.wakeLock ? ' checked' : '') + '> Keep screen on during workouts</label></section>';

    h += EXT.moreCards.map(fn => fn() || '').join('');
    h += '<section class="card"><div class="eyebrow">Block II</div><p class="muted">Block II stays a separate app. Importing copies its history into Block III (read-only: Block II is never changed). Safe to repeat: nothing is duplicated.</p>' +
      (state.importedB2At ? '<div class="li"><span>Last import</span><b>' + fmtDate(state.importedB2At) + '</b></div>' : '') +
      '<button class="btn ghost" data-act="import-b2">Import from Block II on this phone</button></section>';

    h += '<section class="card"><div class="eyebrow">About</div><div class="li"><span>Version</span><b class="num">' + esc(VERSION) + '</b></div>' +
      '<div class="li"><span>Exercise library</span><b class="num">' + EXERCISES.length + '</b></div>' +
      '<div class="li"><span>Programs</span><b class="num">' + allPrograms().length + '</b></div>' +
      '<button class="btn ghost danger" data-act="wipe" data-confirm="Tap again: erase everything on this phone">Erase all data</button></section>';
    return h;
  }
  const health = (label, ok, extra) => '<div class="li"><span>' + label + '</span><span>' + (extra || '') + '<b class="' + (ok ? 'ok' : ok === false ? 'bad' : 'muted') + '">' + (ok ? '✓' : ok === false ? '✕' : '…') + '</b></span></div>';

  // ------------------------------------------------------------ sheets
  function sheetHtml() {
    const s = ui.sheet;
    if (!s) return '';
    let body = '';
    if (s.type === 'info') body = infoSheet(s.exId);
    else if (s.type === 'pick') body = pickSheet();
    else if (s.type === 'sess') body = sessSheet(s.id);
    else if (s.type === 'quick') body = quickSheet();
    else if (EXT.sheets[s.type]) body = EXT.sheets[s.type](s);
    return '<div class="sheet-wrap"><div class="sheet-bg" data-act="close-sheet"></div><div class="sheet" role="dialog" aria-modal="true">' +
      '<button class="icon-btn sheet-x" data-act="close-sheet" aria-label="Close">' + ICON.x + '</button>' + body + '</div></div>';
  }

  function infoSheet(id) {
    const d = EX[id];
    if (!d) return '<p>Unknown exercise.</p>';
    const exps = E.exposures(state.sessions, id);
    const ser = E.liftSeries(state.sessions, id, EX, state.settings.bodyweight);
    const best = ser.points.reduce((m, p) => Math.max(m, p.e1rm), 0);
    const yt = 'https://www.youtube.com/results?search_query=' + encodeURIComponent(d.name + ' exercise technique');
    return '<div class="eyebrow">' + esc(PATTERNS[d.pattern] || '') + ' · ' + esc(d.equip) + '</div><h2>' + esc(d.name) + '</h2>' +
      (d.note ? '<span class="chip">' + esc(d.note) + '</span>' : '') +
      '<div class="mmap">' + muscleMap(d.pri, d.sec) + '<div class="mmap-key small"><span><i class="k1"></i>Primary: ' + d.pri.map(m => MUSCLES[m]).join(', ') + '</span>' +
      (d.sec.length ? '<span><i class="k2"></i>Secondary: ' + d.sec.map(m => MUSCLES[m]).join(', ') + '</span>' : '') + '</div></div>' +
      '<a class="btn ghost" href="' + yt + '" target="_blank" rel="noopener">▶ Watch technique videos</a>' +
      (EXT.infoExtras || []).map(fn => fn(id) || '').join('') +
      '<h3>How to do it</h3><ol class="steps">' + d.steps.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>' +
      '<h3>Coaching cues</h3><ul class="cues">' + d.cues.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
      '<h3>Common mistakes</h3><ul class="cues bad">' + d.mistakes.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>' +
      '<h3>Your history</h3>' + (exps.length
        ? '<div class="li"><span>Sessions</span><b class="num">' + exps.length + '</b></div>' + (best && !d.band ? '<div class="li"><span>Best est. 1RM</span><b class="num">' + kg(Math.round(best)) + '</b></div>' : '') +
          '<div class="li"><span>Last (' + fmtShort(exps[exps.length - 1].at) + ')</span><b class="num">' + exps[exps.length - 1].sets.map(s => (d.band ? 'B' : '') + num(s.w) + '×' + s.r).join(' · ') + '</b></div>'
        : '<p class="muted">Not logged yet.</p>');
  }

  // Simple front/back body map: primary muscles in solid accent, secondary in tint.
  function muscleMap(pri, sec) {
    const c = m => (pri.indexOf(m) > -1 ? 'm1' : sec.indexOf(m) > -1 ? 'm2' : 'm0');
    const front = (ox) =>
      '<circle cx="' + ox + '" cy="16" r="11" class="mb"/>' +
      '<ellipse cx="' + (ox - 22) + '" cy="44" rx="10" ry="8" class="' + c('shoulders') + '"/><ellipse cx="' + (ox + 22) + '" cy="44" rx="10" ry="8" class="' + c('shoulders') + '"/>' +
      '<rect x="' + (ox - 17) + '" y="38" width="16" height="22" rx="6" class="' + c('chest') + '"/><rect x="' + (ox + 1) + '" y="38" width="16" height="22" rx="6" class="' + c('chest') + '"/>' +
      '<ellipse cx="' + (ox - 29) + '" cy="68" rx="6" ry="13" class="' + c('biceps') + '"/><ellipse cx="' + (ox + 29) + '" cy="68" rx="6" ry="13" class="' + c('biceps') + '"/>' +
      '<ellipse cx="' + (ox - 32) + '" cy="96" rx="5" ry="12" class="mb"/><ellipse cx="' + (ox + 32) + '" cy="96" rx="5" ry="12" class="mb"/>' +
      '<rect x="' + (ox - 13) + '" y="62" width="26" height="36" rx="7" class="' + c('core') + '"/>' +
      '<ellipse cx="' + (ox - 10) + '" cy="130" rx="9" ry="24" class="' + c('quads') + '"/><ellipse cx="' + (ox + 10) + '" cy="130" rx="9" ry="24" class="' + c('quads') + '"/>' +
      '<ellipse cx="' + (ox - 10) + '" cy="176" rx="6" ry="16" class="mb"/><ellipse cx="' + (ox + 10) + '" cy="176" rx="6" ry="16" class="mb"/>';
    const back = (ox) =>
      '<circle cx="' + ox + '" cy="16" r="11" class="mb"/>' +
      '<ellipse cx="' + (ox - 22) + '" cy="44" rx="10" ry="8" class="' + c('shoulders') + '"/><ellipse cx="' + (ox + 22) + '" cy="44" rx="10" ry="8" class="' + c('shoulders') + '"/>' +
      '<path d="M' + (ox - 17) + ' 36 L' + (ox + 17) + ' 36 L' + (ox + 13) + ' 96 L' + (ox - 13) + ' 96 Z" class="' + c('back') + '"/>' +
      '<ellipse cx="' + (ox - 29) + '" cy="68" rx="6" ry="13" class="' + c('triceps') + '"/><ellipse cx="' + (ox + 29) + '" cy="68" rx="6" ry="13" class="' + c('triceps') + '"/>' +
      '<ellipse cx="' + (ox - 32) + '" cy="96" rx="5" ry="12" class="mb"/><ellipse cx="' + (ox + 32) + '" cy="96" rx="5" ry="12" class="mb"/>' +
      '<ellipse cx="' + (ox - 10) + '" cy="108" rx="10" ry="10" class="' + c('glutes') + '"/><ellipse cx="' + (ox + 10) + '" cy="108" rx="10" ry="10" class="' + c('glutes') + '"/>' +
      '<ellipse cx="' + (ox - 10) + '" cy="138" rx="8" ry="19" class="' + c('hamstrings') + '"/><ellipse cx="' + (ox + 10) + '" cy="138" rx="8" ry="19" class="' + c('hamstrings') + '"/>' +
      '<ellipse cx="' + (ox - 10) + '" cy="176" rx="6.5" ry="15" class="' + c('calves') + '"/><ellipse cx="' + (ox + 10) + '" cy="176" rx="6.5" ry="15" class="' + c('calves') + '"/>';
    return '<svg class="bodymap" viewBox="0 0 220 200" role="img" aria-label="Muscles worked">' + front(55) + back(165) +
      '<text x="55" y="199" class="axis" text-anchor="middle">Front</text><text x="165" y="199" class="axis" text-anchor="middle">Back</text></svg>';
  }

  function pickSheet() {
    const s = ui.sheet;
    const title = s.mode === 'swap' ? 'Swap exercise' : 'Add exercise';
    return '<div class="eyebrow">Exercise library · ' + EXERCISES.length + '</div><h2>' + title + '</h2>' +
      '<input id="pick-q" class="search" type="search" placeholder="Search exercises or muscles" value="' + esc(ui.pickQuery) + '" autocomplete="off">' +
      '<div id="pick-body">' + pickBody() + '</div>';
  }
  function pickBody() {
    const s = ui.sheet;
    const q = ui.pickQuery.trim().toLowerCase();
    const chips = '<div class="chips">' + ['all'].concat(Object.keys(MUSCLES)).map(m => '<button class="chipb ' + ((ui.pickMuscle || 'all') === m ? 'on' : '') + '" data-act="pick-m" data-m="' + m + '">' + (m === 'all' ? 'All' : MUSCLES[m]) + '</button>').join('') + '</div>';
    const eq = ui.pickEquip || 'all';
    const equipChips = '<div class="chips">' + [['all', 'Any kit'], ['home', 'Home'], ['band', 'Bands'], ['bodyweight', 'Bodyweight']].map(e => '<button class="chipb ' + (eq === e[0] ? 'on' : '') + '" data-act="pick-eq" data-e="' + e[0] + '">' + e[1] + '</button>').join('') + '</div>';
    const eqOk = d => eq === 'all' || (eq === 'home' ? isHome(d) : d.equip === eq);
    const match = d => (!q || d.name.toLowerCase().indexOf(q) > -1 || d.pri.concat(d.sec).some(m => MUSCLES[m].toLowerCase().indexOf(q) > -1) || (PATTERNS[d.pattern] || '').toLowerCase().indexOf(q) > -1 || d.equip.indexOf(q) > -1) &&
      (!ui.pickMuscle || ui.pickMuscle === 'all' || d.pri.indexOf(ui.pickMuscle) > -1) && eqOk(d);
    const row = d => '<button class="li pick" data-act="pick-ex" data-ex="' + d.id + '"><span><b>' + esc(d.name) + '</b><br><small class="muted">' + d.pri.map(m => MUSCLES[m]).join(', ') + ' · ' + esc(d.equip === 'band' ? 'bands' : d.equip) + '</small></span><span class="num muted small">' + d.low + '–' + d.high + '</span></button>';
    let html = equipChips + chips;
    if (s.mode === 'swap' && state.active && state.active.exercises[state.active.cursor]) {
      const curId = state.active.exercises[state.active.cursor].exId, pat = EX[curId].pattern;
      const sim = EXERCISES.filter(d => d.pattern === pat && d.id !== curId && match(d));
      if (sim.length) html += '<div class="eyebrow pad">Same movement</div>' + sim.map(row).join('');
      html += '<div class="eyebrow pad">Everything</div>';
    }
    const list = EXERCISES.filter(match).slice().sort((a, b) => a.name.localeCompare(b.name));
    return html + (list.length ? list.map(row).join('') : '<p class="muted">No matches.</p>');
  }
  function onPick(exId) {
    const s = ui.sheet, d = EX[exId];
    if (s.mode === 'builder') {
      ui.builder.days[s.day].slots.push({ exId, sets: 3, low: d.low, high: d.high, rest: d.rest, ss: false });
      ui.sheet = null; ui.pickQuery = ''; render(); return;
    }
    const a = state.active;
    if (!a) { ui.sheet = null; return render(); }
    ui.undo = clone(a);
    if (s.mode === 'swap' && a.exercises[a.cursor]) {
      const old = a.exercises[a.cursor];
      const same = EX[old.exId].pattern === d.pattern;
      const remaining = Math.max(1, old.planned - old.sets.length);
      const ne = makeEx({ exId, sets: remaining, low: same ? old.low : d.low, high: same ? old.high : d.high, rest: same ? old.rest : d.rest }, false);
      if (a.deload) ne.target.reason = 'Deload week: same load, fewer sets. ' + ne.target.reason;
      if (old.sets.length) { old.planned = old.sets.length; a.exercises.splice(a.cursor + 1, 0, ne); a.cursor += 1; }
      else a.exercises[a.cursor] = ne;
      toast('Swapped to ' + d.name, 'Undo', 'undo');
    } else {
      const ne = makeEx({ exId, sets: a.deload ? 2 : 3, low: d.low, high: d.high, rest: d.rest }, false);
      const at = a.exercises.length ? a.cursor + 1 : 0;
      a.exercises.splice(at, 0, ne); a.cursor = at;
      toast('Added ' + d.name, 'Undo', 'undo');
    }
    ui.sheet = null; ui.pickQuery = ''; ui.editing = null;
    save(); render();
  }

  function sessSheet(id) {
    const s = state.sessions.find(x => x.id === id);
    if (!s) return '<p>Session not found.</p>';
    return '<div class="eyebrow">' + fmtDate(s.finishedAt) + '</div><h2>' + esc(s.dayName) + '</h2>' +
      s.exercises.map(e => '<div class="li"><span>' + esc(exName(e.exId)) + '</span><span class="num small">' + e.sets.map(x => ((EX[e.exId] || {}).band ? 'B' : '') + num(x.w) + '×' + x.r + (x.pr ? '🏆' : '')).join('  ') + '</span></div>').join('') +
      '<button class="btn ghost danger" data-act="del-sess" data-id="' + esc(id) + '" data-confirm="Tap again to delete this session">Delete session</button>' +
      '<p class="muted small">A snapshot is taken before deleting, so you can restore it from More.</p>';
  }

  // ------------------------------------------------------------ backup
  function backupPayload() {
    return JSON.stringify({ app: 'Block III', format: 3, version: VERSION, exported: new Date().toISOString(), state }, null, 1);
  }
  function backupName() {
    const d = new Date();
    return 'block-iii-backup-' + d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') + '.json';
  }
  function markBackedUp() { state.lastBackupAt = Date.now(); save(); render(); }
  function download() {
    const blob = new Blob([backupPayload()], { type: 'application/json' });
    const N = window.B3Native;
    if (N && N.isNative()) return N.saveFile(blob, backupName(), 'Block III backup').then(() => { markBackedUp(); toast('Backup saved'); }, () => toast('Backup not saved'));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = backupName();
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    markBackedUp(); toast('Backup downloaded');
  }
  function shareBackup() {
    const N = window.B3Native;
    if (N && N.isNative()) return download();
    let file = null;
    try { file = new File([backupPayload()], backupName(), { type: 'application/json' }); } catch (e) { file = null; }
    if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'Block III backup' })
        .then(() => { markBackedUp(); toast('Backup shared'); })
        .catch(err => { if (!err || err.name !== 'AbortError') download(); });
    } else download();
  }
  function importFile(file) {
    const fr = new FileReader();
    fr.onload = () => {
      let o;
      try { o = JSON.parse(fr.result); } catch (e) { return toast('That file is not a valid backup'); }
      let incoming = null;
      if (o && o.state && E.validateState(o.state)) incoming = normalise(o.state);
      else if (o && E.validateState(o)) incoming = normalise(o);
      else {
        const mig = E.migrateV2(o, getProgram('block-2'));
        if (mig) { incoming = defaultState(); incoming.runs = mig.runs; incoming.sessions = mig.sessions; if (mig.runs[0]) incoming.activeRunId = mig.runs[0].id; }
      }
      if (!incoming) return toast('That file is not a valid backup');
      const before = state.sessions.length;
      snap('before restore').then(() => {
        state = normalise(E.mergeState(state, incoming));
        if (!activeRun() && incoming.activeRunId && state.runs.find(r => r.id === incoming.activeRunId && !r.endedAt)) state.activeRunId = incoming.activeRunId;
        save().then(() => { render(); toast('Restored: ' + (state.sessions.length - before) + ' sessions added'); });
      });
    };
    fr.onerror = () => toast('Could not read that file');
    fr.readAsText(file);
  }

  // ------------------------------------------------------------ actions
  function act(name, ds, el) {
    const a = state.active;
    const cur = a && a.exercises[a.cursor];
    switch (name) {
      case 'nav': return setView(ds.v);
      case 'resume': return setView('workout');
      case 'minimise': return setView('home');
      case 'home-day': ui.homeDay = +ds.i; return render();
      case 'start-session': return startSession(+ds.i);
      case 'open-program': return setView('program', { programId: ds.id });
      case 'start-run': {
        const now = Date.now();
        const old = activeRun();
        if (old) old.endedAt = now;
        const run = { id: uid(), programId: ds.id, startedAt: now, endedAt: null };
        state.runs.push(run); state.activeRunId = run.id; ui.homeDay = null;
        save(); toast('Started ' + getProgram(ds.id).name);
        return setView('home');
      }
      case 'end-run': { const r = activeRun(); if (r) r.endedAt = Date.now(); state.activeRunId = null; save(); return setView('home'); }
      case 'deload-toggle': { const r = activeRun(); if (r) { r.skipDeload = !r.skipDeload; save(); render(); toast(r.skipDeload ? 'Training as normal this week' : 'Deload on: fewer sets this week'); } return; }
      case 'dup-program': return openBuilder(getProgram(ds.id), false);
      case 'edit-program': return openBuilder(getProgram(ds.id), true);
      case 'new-program': return openBuilder(null, false);
      case 'del-program': {
        snap('before deleting a program');
        state.customPrograms = state.customPrograms.filter(p => p.id !== ds.id);
        state.deleted.push(ds.id);
        const r = activeRun(); if (r && r.programId === ds.id) { r.endedAt = Date.now(); state.activeRunId = null; }
        save(); toast('Program deleted'); return setView('programs');
      }
      case 'cancel-builder': ui.builder = null; return setView('programs');
      case 'b-add-day': { const n = ui.builder.days.length; ui.builder.days.push({ id: String.fromCharCode(65 + n), name: 'Day ' + String.fromCharCode(65 + n), slots: [] }); return render(); }
      case 'b-del-day': ui.builder.days.splice(+ds.d, 1); return render();
      case 'b-del': ui.builder.days[+ds.d].slots.splice(+ds.s, 1); return render();
      case 'b-move': {
        const sl = ui.builder.days[+ds.d].slots, i = +ds.s, j = i + (+ds.dir);
        if (j >= 0 && j < sl.length) { const t = sl[i]; sl[i] = sl[j]; sl[j] = t; }
        return render();
      }
      case 'b-save': return saveBuilder();
      case 'pick': ui.sheet = { type: 'pick', mode: ds.mode, day: +ds.d || 0 }; ui.pickQuery = ''; ui.pickMuscle = null; ui.pickEquip = state.active && state.active.quick && ds.mode !== 'builder' ? (ui.pickEquip || 'home') : 'all'; return render();
      case 'pick-eq': ui.pickEquip = ds.e; { const b = document.getElementById('pick-body'); if (b) b.innerHTML = pickBody(); } return;
      case 'quick-open': ui.sheet = { type: 'quick' }; return render();
      case 'quick-start': return startQuick(ds.t || null, ds.s || null);
      case 'pick-m': ui.pickMuscle = ds.m; { const b = document.getElementById('pick-body'); if (b) b.innerHTML = pickBody(); } return;
      case 'pick-ex': return onPick(ds.ex);
      case 'info': ui.sheet = { type: 'info', exId: ds.ex }; return render();
      case 'close-sheet': ui.sheet = null; return render();
      case 'sess': ui.sheet = { type: 'sess', id: ds.id }; return render();
      case 'more-hist': ui.histLimit += 20; return render();
      case 'del-sess':
        return snap('before deleting a session').then(() => {
          state.sessions = state.sessions.filter(s => s.id !== ds.id);
          state.deleted.push(ds.id);
          ui.sheet = null; save({ allowShrink: true }); render(); toast('Session deleted');
        });
      // workout
      case 'goto': if (a) { a.cursor = Math.max(0, Math.min(a.exercises.length - 1, +ds.i)); ui.editing = null; save(); render(); } return;
      case 'prev': if (a && a.cursor > 0) { a.cursor--; ui.editing = null; save(); render(); } return;
      case 'next': if (a && a.cursor < a.exercises.length - 1) { a.cursor++; ui.editing = null; save(); render(); } return;
      case 'step': {
        if (!cur) return;
        const v = editorVals(a, cur), f = ds.f, dir = +ds.d;
        if (f === 'w') { let x = parseFloat(String(v.w).replace(',', '.')); if (isNaN(x)) x = (cur.target && cur.target.weight) || 0; v.w = num(Math.max(EX[cur.exId].band ? 1 : 0, x + dir * cur.inc)); }
        else { let x = parseInt(v.r, 10); if (isNaN(x)) x = cur.low; v.r = String(Math.max(1, x + dir)); }
        const inp = document.getElementById('in-' + f); if (inp) inp.value = v[f];
        return saveSoon();
      }
      case 'rir': {
        if (!cur) return;
        const v = editorVals(a, cur); v.rir = v.rir === +ds.v ? null : +ds.v;
        document.querySelectorAll('.rir-b').forEach(b => b.classList.toggle('on', +b.dataset.v === v.rir));
        return saveSoon();
      }
      case 'log': return logSet();
      case 'edit-set': if (cur && cur.sets[+ds.i]) { ui.editing = +ds.i; const s = cur.sets[+ds.i]; ui.editVals = { w: num(s.w), r: String(s.r), rir: s.rir }; render(); } return;
      case 'cancel-edit': ui.editing = null; ui.editVals = null; return render();
      case 'del-set': {
        if (!cur) return;
        ui.undo = clone(a);
        const i = +ds.i;
        if (i < cur.sets.length) cur.sets.splice(i, 1);
        cur.planned = Math.max(cur.sets.length, cur.planned - 1);
        ui.editing = null; ui.editVals = null;
        save(); render(); return toast('Set removed', 'Undo', 'undo');
      }
      case 'add-set': if (cur) { cur.planned++; save(); render(); } return;
      case 'del-ex': {
        if (!cur) return;
        ui.undo = clone(a);
        a.exercises.splice(a.cursor, 1);
        a.cursor = Math.min(a.cursor, Math.max(0, a.exercises.length - 1));
        ui.editing = null; save(); render(); return toast('Exercise removed', 'Undo', 'undo');
      }
      case 'undo': if (ui.undo && state.active) { state.active = ui.undo; ui.undo = null; save(); render(); } return;
      case 'rest-add': if (a && a.rest) { a.rest.endsAt += (+ds.s) * 1000; a.rest.total = Math.max(1, a.rest.total + (+ds.s)); a.rest.done = false; save(); tick(); } return;
      case 'rest-skip': if (a) { a.rest = null; save(); render(); } return;
      case 'finish': return finishSession();
      case 'discard': state.deleted.push(a.id); state.active = null; ui.editing = null; save(); toast('Workout discarded'); return setView('home');
      // bodyweight
      case 'w-step': {
        const v = wDraft(); let x = parseFloat(String(v.kg).replace(',', '.'));
        if (isNaN(x)) x = state.settings.bodyweight || 70;
        v.kg = num(Math.max(20, x + (+ds.d) * 0.1));
        const inp = document.getElementById('w-kg'); if (inp) inp.value = v.kg;
        return;
      }
      case 'w-log': return logWeight();
      case 'w-more': ui.wHist += 30; return render();
      case 'w-del': {
        const day = +ds.day;
        const gone = state.weighIns.filter(x => E.dayStart(x.at) === day);
        state.weighIns = state.weighIns.filter(x => E.dayStart(x.at) !== day);
        gone.forEach(x => state.deleted.push(x.id));
        ui.wDraft = null; save(); render(); return toast('Weigh-in deleted');
      }
      case 'g-pace': ui.goalDraft.pace = ds.v; return render();
      case 'goal-edit': { const gl = state.weightGoal; ui.goalDraft = { startKg: num(gl.startKg), weeks: gl.weeks, pace: gl.pace, editing: true }; render(); const el2 = document.getElementById('goal-form'); if (el2 && el2.scrollIntoView) el2.scrollIntoView(); return; }
      case 'goal-new': goalDraft(wStatus()); render(); { const gf = document.getElementById('goal-form'); if (gf && gf.scrollIntoView) gf.scrollIntoView(); } return;
      case 'goal-cancel': ui.goalDraft = null; return render();
      case 'goal-save': {
        const g = ui.goalDraft, start = parseFloat(String(g.startKg).replace(',', '.'));
        if (!(start > 30 && start < 300)) return toast('Enter your starting weight');
        const old = state.weightGoal;
        state.weightGoal = g.editing && old ? Object.assign({}, old, { startKg: E.round2(start), weeks: g.weeks, pace: g.pace })
          : { id: 'goal-' + uid(), startKg: E.round2(start), startAt: Date.now(), weeks: g.weeks, pace: g.pace };
        setGoal('gain');
        ui.goalDraft = null; save(); render(); return toast(g.editing ? 'Goal updated' : 'Goal started');
      }
      case 'goal-end': if (state.weightGoal) { state.deleted.push(state.weightGoal.id); state.weightGoal = null; } setGoal('recomp'); ui.goalDraft = null; save(); render(); return toast('Back to recomp at maintenance. Weigh-ins kept');
      // more
      case 'export': return download();
      case 'share-backup': return shareBackup();
      case 'persist': return Store.requestPersist().then(p => { render(); toast(p ? 'Storage protected' : 'Chrome declined. Install the app to the home screen and try again'); });
      case 'snaps': return Store.listSnapshots().then(l => { ui.snaps = l; render(); });
      case 'snap-restore':
        return Store.getSnapshot(+ds.id).then(d => {
          if (!d) return toast('Snapshot unreadable');
          return snap('before restoring a snapshot').then(() => { state = normalise(d); save({ allowShrink: true, replace: true }); ui.snaps = null; render(); toast('Snapshot restored'); });
        });
      case 'import-b2': return importB2();
      case 'import-b2-skip': state.importedB2At = -1; save(); return render();
      case 'wipe':
        return snap('before erase').then(() => { state = defaultState(); save({ allowShrink: true, replace: true }); setView('home'); toast('All data erased. A snapshot was kept'); });
      default:
        if (EXT.actions[name]) return EXT.actions[name](ds, el);
    }
  }

  // ------------------------------------------------------------ Block II import (read-only)
  function importCard() {
    if (state.importedB2At) return '';
    return '<section class="card accent"><div class="eyebrow">Welcome to Block III</div><h2>Bring your Block II history?</h2>' +
      '<p class="muted">Copies your sessions, weigh-ins and programs from Block II on this phone, so progression picks up where you left off. Block II itself is not changed.</p>' +
      '<div class="btn-row"><button class="btn" data-act="import-b2">Import</button><button class="btn ghost" data-act="import-b2-skip">Start fresh</button></div></section>';
  }
  function importB2() {
    return Store.readBlockII().then(b2 => {
      if (!b2 || !(b2.sessions || []).length && !(b2.weighIns || []).length) { toast('No Block II data found on this phone. You can restore a Block II backup file under More instead'); state.importedB2At = state.importedB2At || -1; save(); return render(); }
      return snap('before Block II import').then(() => {
        const inc = clone(b2);
        // Block II's runs become history here; its in-progress workout stays in Block II.
        inc.activeRunId = null; inc.active = null;
        const last = (inc.sessions || []).reduce((t, x) => Math.max(t, x.finishedAt || 0), 0) || Date.now();
        (inc.runs || []).forEach(r => { if (!r.endedAt) r.endedAt = last; });
        const before = state.sessions.length;
        state = normalise(E.mergeState(state, inc));
        state.importedB2At = Date.now();
        save(); render();
        toast('Imported ' + (state.sessions.length - before) + ' sessions from Block II');
      });
    });
  }

  // ------------------------------------------------------------ events
  app.addEventListener('click', ev => {
    const el = ev.target.closest('[data-act]');
    if (!el || !app.contains(el) || el.disabled) return;
    if (el.dataset.confirm && el.dataset.armed !== '1') {
      el.dataset.armed = '1'; el.dataset.orig = el.innerHTML; el.textContent = el.dataset.confirm; el.classList.add('armed');
      setTimeout(() => { if (el.isConnected && el.dataset.armed === '1') { el.dataset.armed = ''; el.innerHTML = el.dataset.orig; el.classList.remove('armed'); } }, 4000);
      return;
    }
    act(el.dataset.act, el.dataset, el);
  });
  app.addEventListener('input', ev => {
    const t = ev.target;
    if (t.id === 'in-w' || t.id === 'in-r') {
      const a = state.active, cur = a && a.exercises[a.cursor];
      if (!cur) return;
      editorVals(a, cur)[t.id === 'in-w' ? 'w' : 'r'] = t.value;
      Store.flushSync(state); saveSoon();
    } else if (t.id === 'pick-q') {
      ui.pickQuery = t.value;
      const b = document.getElementById('pick-body'); if (b) b.innerHTML = pickBody();
    } else if (t.dataset.b && ui.builder) {
      const b = ui.builder;
      if (t.dataset.b === 'name') b.name = t.value;
      else if (t.dataset.b === 'dayname') b.days[+t.dataset.d].name = t.value;
      else if (t.dataset.b === 'slot') b.days[+t.dataset.d].slots[+t.dataset.s][t.dataset.k] = t.value;
    } else if (t.id === 'w-kg' || t.id === 'w-waist') {
      wDraft()[t.id === 'w-kg' ? 'kg' : 'waist'] = t.value;
    } else if (t.id === 'g-start' && ui.goalDraft) {
      ui.goalDraft.startKg = t.value;
      const pv = document.getElementById('g-preview'); if (pv) pv.innerHTML = goalPreview();
    } else if (EXT.inputs.some(fn => fn(t))) {
      /* handled by a module */
    } else if (t.id === 'set-bw') {
      const v = parseFloat(t.value.replace(',', '.'));
      state.settings.bodyweight = v > 20 && v < 400 ? E.round2(v) : null; saveSoon();
    }
  });
  app.addEventListener('change', ev => {
    const t = ev.target;
    if (t.dataset.actChange === 'chart-ex') { ui.chartEx = t.value; render(); }
    else if (t.dataset.actChange === 'import' && t.files && t.files[0]) importFile(t.files[0]);
    else if (t.dataset.actChange === 'g-weeks' && ui.goalDraft) { ui.goalDraft.weeks = +t.value; const pv = document.getElementById('g-preview'); if (pv) pv.innerHTML = goalPreview(); }
    else if (t.dataset.b === 'weeks' && ui.builder) ui.builder.weeks = +t.value;
    else if (t.dataset.b === 'deload' && ui.builder) ui.builder.deloadFinal = t.checked;
    else if (EXT.changes.some(fn => fn(t))) { /* handled by a module */ }
    else if (t.dataset.set) { state.settings[t.dataset.set] = t.checked; save(); }
  });
  // Enter on the weight/reps keyboard logs the set
  app.addEventListener('keydown', ev => {
    if (ev.key === 'Enter' && (ev.target.id === 'in-w' || ev.target.id === 'in-r')) { ev.preventDefault(); logSet(); }
    if (ev.key === 'Enter' && (ev.target.id === 'w-kg' || ev.target.id === 'w-waist')) { ev.preventDefault(); logWeight(); }
  });

  // ------------------------------------------------------------ timer, sound, wake lock
  let actx = null;
  function chime() {
    if (!state.settings.sound) return;
    if (document.visibilityState === 'hidden' && window.B3Remind && window.B3Remind.restArmed()) return;   // the notification does it
    try { if (navigator.vibrate) navigator.vibrate([150, 80, 150]); } catch (e) { /* ignore */ }
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.2].forEach(off => {
        const o = actx.createOscillator(), g = actx.createGain();
        o.frequency.value = 880; o.type = 'sine';
        g.gain.setValueAtTime(0.0001, actx.currentTime + off);
        g.gain.exponentialRampToValueAtTime(0.25, actx.currentTime + off + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + off + 0.18);
        o.connect(g); g.connect(actx.destination); o.start(actx.currentTime + off); o.stop(actx.currentTime + off + 0.2);
      });
    } catch (e) { /* audio unavailable */ }
  }
  function tick() {
    if (!loaded || !state.active) return;
    const a = state.active;
    const el = document.getElementById('elapsed'); if (el) el.textContent = elapsed(a);
    const r = a.rest; if (!r) return;
    const rem = (r.endsAt - Date.now()) / 1000;
    if (rem <= 0 && !r.done) { r.done = true; chime(); save(); }
    const t = document.getElementById('rest-time'), bar = document.getElementById('rest-bar'), box = document.getElementById('rest');
    if (t) t.textContent = rem > 0 ? mmss(rem) : 'Go';
    if (bar) bar.style.width = Math.max(0, Math.min(100, rem / r.total * 100)) + '%';
    if (box) box.classList.toggle('done', rem <= 0);
  }
  setInterval(tick, 500);

  let wl = null;
  function wakeOn() {
    if (!state.settings.wakeLock || wl || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(l => { wl = l; l.addEventListener('release', () => { wl = null; }); }).catch(() => {});
  }
  function wakeOff() { if (wl) { wl.release().catch(() => {}); wl = null; } }

  const flush = () => { if (loaded) { syncRemote(); Store.flushSync(state); } };
  window.addEventListener('pagehide', flush);
  window.addEventListener('beforeunload', flush);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
    else if (loaded) {
      if (syncRemote()) { if (!state.active && ui.view === 'workout') ui.view = 'home'; render(); }
      if (ui.view === 'workout' && state.active) wakeOn();
      tick();
    }
  });
  // Another copy of the app (another tab or window) saved: pull its changes in straight away.
  window.addEventListener('storage', ev => {
    if (ev.key !== Store.KEY || !loaded) return;
    if (syncRemote()) {
      if (!state.active && ui.view === 'workout') ui.view = 'home';
      const typing = document.activeElement && /^(in-w|in-r|pick-q|set-bw|w-kg|w-waist|g-start)$/.test(document.activeElement.id);
      if (!typing && ui.view !== 'builder') render();
    }
  });

  // ------------------------------------------------------------ boot
  Store.load().then(res => {
    state = res.state ? normalise(res.state) : defaultState();
    loaded = true;
    if (state.active) ui.view = 'workout';
    const today = E.dayStart(Date.now());
    if (state.sessions.length && state.lastSnapDay !== today) { state.lastSnapDay = today; snap('daily'); save(); }
    render();
    if (res.recovered) toast('Recovered your data from a snapshot');
    Store.requestPersist();
  }).catch(err => {
    // Never write an empty state over storage we failed to read.
    app.innerHTML = '<main class="page"><section class="card"><h2>Could not open storage</h2><p class="muted">' + esc(String(err)) + '</p><p>Your data has not been touched. Close the app fully and reopen it.</p></section></main>';
  });

  window.__app = { get state() { return state; }, ui, act, render, get loaded() { return loaded; } };
  // Helpers shared with feature modules.
  window.B3 = { get state() { return state; }, ui, save, saveSoon, snap, render, setView, toast, esc, num, kg, fmtDate, fmtShort, uid, clone, ICON, stat,
    exName, getProgram, activeRun, wStatus, backupPayload, sheet: (type, extra) => { ui.sheet = Object.assign({ type }, extra || {}); render(); }, closeSheet: () => { ui.sheet = null; render(); } };
})();
