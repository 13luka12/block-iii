const { t, done } = require('./h');
const E = require('../js/engine.js');
const { EX, EXERCISES } = require('../js/exercises.js');
const { PROGRAMS } = require('../js/programs.js');
const DAY = E.DAY;
const sq = { low: 4, high: 6, inc: 5 }, row = { low: 8, high: 10, inc: 2.5 };
const S = (w, r, rir) => ({ w, r, rir: rir === undefined ? null : rir });
const last = (sets, slot) => ({ sets, low: (slot || sq).low, high: (slot || sq).high });

// progression rules
let r = E.suggestTarget(sq, null, 0);
t('calibrate with no history', r.action === 'calibrate' && r.weight === null && r.reps === 4);
r = E.suggestTarget(sq, last([S(100, 6, 1), S(100, 6, 1), S(100, 6, 1), S(100, 6, 2)]), 0);
t('load-up after clean top', r.action === 'load-up' && r.weight === 105 && r.reps === 4, r);
r = E.suggestTarget(sq, last([S(100, 6, 1), S(100, 6, 1), S(100, 5, 0), S(100, 5, 0)]), 0);
t('fatigue drop-off still loads up', r.action === 'load-up', r);
r = E.suggestTarget(sq, last([S(100, 6, 0), S(100, 4), S(100, 4), S(100, 4)]), 0);
t('collapsed after top set -> add reps', r.action === 'add-reps' && r.weight === 100, r);
r = E.suggestTarget(sq, last([S(100, 6, 4), S(100, 6, 3), S(100, 6, 3)]), 0);
t('easy (3+ RIR) -> double jump', r.weight === 110, r);
r = E.suggestTarget(sq, last([S(100, 5), S(100, 4)]), 0);
t('mid range -> add reps, goal best+1', r.action === 'add-reps' && r.reps === 6, r);
r = E.suggestTarget(row, last([S(70, 7), S(70, 6)], row), 0);
t('below floor -> repeat', r.action === 'repeat' && r.weight === 70, r);
r = E.suggestTarget(sq, last([S(100, 2), S(100, 2)]), 0);
t('badly short -> deload 10%', r.action === 'deload' && r.weight === 90, r);
r = E.suggestTarget(sq, last([S(100, 5), S(100, 5)]), 3);
t('3 stalls -> deload', r.action === 'deload' && r.weight === 90, r);
r = E.suggestTarget(sq, last([S(100, 6), S(100, 6)]), 3);
t('3 stalls but hit top -> load-up wins', r.action === 'load-up', r);
r = E.suggestTarget({ low: 15, high: 20, inc: 1 }, { sets: [S(5, 12)], low: 15, high: 20 }, 0);
t('deload always reduces load', r.weight < 5 && r.weight >= 0, r);
r = E.suggestTarget({ low: 6, high: 8, inc: 2.5 }, { sets: [S(0, 4)], low: 6, high: 8 }, 0);
t('bodyweight deload stays at 0', r.weight === 0 && r.action === 'deload', r);
r = E.suggestTarget({ low: 6, high: 8, inc: 2.5 }, { sets: [S(0, 8), S(0, 8), S(0, 8)], low: 6, high: 8 }, 0);
t('bodyweight load-up adds 2.5 added kg', r.weight === 2.5, r);
r = E.suggestTarget({ low: 4, high: 6, inc: 2.5 }, { sets: [S(60, 10), S(60, 10)], low: 8, high: 10 }, 0);
t('rep range change -> recalibrate from e1RM', r.action === 'recalibrate' && r.weight > 60 && r.weight < 75, r);
r = E.suggestTarget(sq, last([S(37.5, 6), S(37.5, 6)]), 0);
t('load-up does not round odd loads badly', r.weight === 42.5, r);
r = E.suggestTarget(sq, last([S(100, 6), S(80, 8), S(80, 8)]), 0);
t('back-off sets do not lower reference', r.weight === 105, r);
t('garbage sets -> calibrate', E.suggestTarget(sq, last([{ w: null, r: null }, { w: 'x', r: 5 }]), 0).action === 'calibrate');
t('missing RIR tolerated', E.suggestTarget(sq, last([S(100, 6), S(100, 6)]), 0).action === 'load-up');

// stalls
t('stall: same', E.isStall([S(100, 5)], [S(100, 5)]));
t('no stall: more reps', !E.isStall([S(100, 5)], [S(100, 6)]));
t('no stall: heavier', !E.isStall([S(100, 5)], [S(105, 4)]));
t('no stall: bodyweight more reps', !E.isStall([S(0, 6)], [S(0, 7)]));
t('stall: bodyweight same', E.isStall([S(0, 6)], [S(0, 6)]));
t('counter resets on load-up/deload/recalibrate', ['load-up', 'deload', 'recalibrate', 'calibrate'].every(a => E.nextStallCount(a, true, 2) === 0));
t('counter increments', E.nextStallCount('add-reps', true, 1) === 2 && E.nextStallCount('add-reps', false, 2) === 0);

// sessions helpers
let clock = new Date(2026, 9, 5, 18, 0).getTime(); // Monday 5 Oct 2026
const mkSess = (id, at, exId, sets, o) => Object.assign({ id, runId: 'r1', dayId: 'A', dayName: 'A', startedAt: at - 3600000, finishedAt: at, deload: false,
  exercises: [{ exId, low: 4, high: 6, inc: 5, planned: sets.length, sets }] }, o || {});

let ss = [mkSess('1', clock, 'back_squat', [S(100, 6), S(100, 6), S(100, 6)])];
let tg = E.targetFor(ss, 'back_squat', sq);
t('targetFor uses history', tg.action === 'load-up' && tg.weight === 105, tg);
ss.push(mkSess('2', clock + DAY * 2, 'back_squat', [S(105, 4), S(105, 4)], { deload: true }));
t('deload sessions ignored for targets', E.targetFor(ss, 'back_squat', sq).weight === 105);
t('exposures sorted & merged', E.exposures(ss, 'back_squat').length === 2);

// time & consistency
const mon = new Date(2026, 9, 5, 12).getTime();
t('weekStart is Monday', new Date(E.weekStart(mon + 3 * DAY)).getDay() === 1 && E.weekStart(mon + 3 * DAY) === E.weekStart(mon));
t('sunday belongs to previous Monday week', E.weekStart(new Date(2026, 9, 11, 22).getTime()) === E.weekStart(mon));
const week = (k, n) => Array.from({ length: n }, (_, i) => mkSess('w' + k + i, mon - k * 7 * DAY + i * DAY * 2, 'back_squat', [S(100, 5)]));
let hist = [].concat(week(1, 3), week(2, 3), week(3, 3), week(4, 2));
t('streak counts full weeks back', E.weekStreak(hist, 3, mon) === 3, E.weekStreak(hist, 3, mon));
t('best streak', E.bestWeekStreak(hist, 3, mon) === 3, E.bestWeekStreak(hist, 3, mon));
t('days since', E.daysSince(hist, mon + 2 * DAY) >= 2);
t('days since none', E.daysSince([], mon) === null);
const c = E.consistency(hist, 3, mon, 0);
t('consistency in 0..1', c > 0.8 && c <= 1, c);
t('consistency null on day 1 of program', E.consistency([], 3, mon, mon - 3600000) === null);

// run progress
const prog = PROGRAMS[1], run = { id: 'r1', programId: prog.id, startedAt: mon - 40 * DAY };
const runSess = n => Array.from({ length: n }, (_, i) => mkSess('rs' + i, mon - 30 * DAY + i * DAY * 2, 'front_squat', [S(80, 6)], { dayId: prog.days[i % 3].id }));
let p = E.runProgress(run, prog, runSess(0), mon);
t('fresh run week 1, day A', p.week === 1 && p.nextDayIdx === 0 && !p.deload);
p = E.runProgress(run, prog, runSess(7), mon);
t('7 sessions -> week 3, next B', p.week === 3 && p.nextDayIdx === 1, p);
p = E.runProgress(run, prog, runSess(15), mon);
t('week 6 -> deload', p.week === 6 && p.deload, p);
p = E.runProgress(run, prog, runSess(18), mon);
t('18 sessions -> complete, no deload', p.complete && !p.deload, p);

// volume, PRs, XP
const ws = E.weeklySets([mkSess('v', mon, 'bench_press', [S(80, 5), S(80, 5), S(80, 5)])], EX, mon + 1000, 7);
t('weekly sets primary', ws.chest === 3, ws);
t('weekly sets secondary half', ws.triceps === 1.5, ws);
const prs = E.prList([mkSess('p1', mon, 'bench_press', [S(80, 5), S(85, 5)]), mkSess('p2', mon + DAY * 2, 'bench_press', [S(85, 6), S(80, 5)])]);
t('PRs exclude baseline session, count beats', prs.length === 1 && prs[0].sessionId === 'p2', prs);
t('level 1 at 0xp', E.level(0).level === 1);
t('level 2 at 200xp', E.level(200).level === 2 && E.level(199).level === 1);
t('level span positive', E.level(5000).span > 0);
const st = E.stats({ sessions: hist, runs: [] }, PROGRAMS, mon);
t('stats sessions', st.sessions === hist.length);
t('badges first + streak', E.earnedBadges(st).indexOf('first') > -1 && E.earnedBadges(st).indexOf('st4') === -1);
const series = E.liftSeries(hist, 'back_squat', EX, null);
t('series e1rm metric', series.metric === 'e1rm' && series.points.length === hist.length);
const bwSeries = E.liftSeries([mkSess('b', mon, 'weighted_chin_up', [S(0, 8)])], 'weighted_chin_up', EX, null);
t('bodyweight series falls back to reps', bwSeries.metric === 'reps');
t('bodyweight series uses bw when set', E.liftSeries([mkSess('b', mon, 'weighted_chin_up', [S(0, 8)])], 'weighted_chin_up', EX, 80).metric === 'e1rm');

// insights
const ins = E.insights({ sessions: hist, EX, now: mon + 6 * DAY, progress: null, consistency: 0.5 });
t('insights returns list', Array.isArray(ins) && ins.length > 0);
t('gap warning after 4+ days', ins.some(i => /days since/.test(i.title)), ins.map(i => i.title));
t('low volume flagged (squat only program)', ins.some(i => /Low volume/.test(i.title)));
t('sorted bad/warn first', ins.length < 2 || ['bad', 'warn'].indexOf(ins[0].tone) > -1);
const grind = Array.from({ length: 6 }, (_, i) => mkSess('g' + i, mon - i * DAY * 2, 'bench_press', [S(80, 5, 0), S(80, 5, 0), S(80, 5, 0), S(80, 5, 0)]));
t('grinding flagged', E.insights({ sessions: grind, EX, now: mon, progress: null }).some(i => /Grinding/.test(i.title)));
t('no insights with no sessions', E.insights({ sessions: [], EX, now: mon }).length === 0);
t('every insight has title/body/tone', ins.every(i => i.title && i.body && ['bad', 'warn', 'good', 'info'].indexOf(i.tone) > -1));

// integrity
t('validate ok', E.validateState({ schema: 3, sessions: [], runs: [] }));
t('validate rejects junk', !E.validateState(null) && !E.validateState({ sessions: [] }) && !E.validateState('x'));
const m = E.mergeState({ schema: 3, sessions: [{ id: 'a', finishedAt: 2 }], runs: [{ id: 'r' }], customPrograms: [], settings: { bodyweight: null } },
  { schema: 3, sessions: [{ id: 'a', finishedAt: 2 }, { id: 'b', finishedAt: 1 }], runs: [{ id: 'r' }, { id: 'r2' }], customPrograms: [{ id: 'c' }], settings: { bodyweight: 80 } });
t('merge unions without dupes', m.sessions.length === 2 && m.runs.length === 2 && m.customPrograms.length === 1 && m.sessions[0].id === 'b');
t('merge fills bodyweight', m.settings.bodyweight === 80);
const v2 = { app: 'Block II Trainer', state: { history: [
  { sessionId: 'A', date: 1000, entries: { a1: [{ weight: 100, reps: 6, rir: 1 }], a2: [{ weight: 24, reps: 10 }] } },
  { sessionId: 'B', date: 5000, entries: { b1: [{ weight: 70, reps: 5 }] } }] } };
const mig = E.migrateV2(v2, PROGRAMS.find(p => p.id === 'block-2'));
t('v2 migrates sessions', mig.sessions.length === 2 && mig.runs.length === 1);
t('v2 maps exercise ids', mig.sessions[0].exercises[0].exId === 'trap_bar_deadlift' && mig.sessions[1].exercises[0].exId === 'front_squat');
t('v2 keeps values', mig.sessions[0].exercises[0].sets[0].w === 100 && mig.sessions[0].exercises[0].sets[0].rir === 1);
t('v2 ids stable (dedupe on re-import)', E.migrateV2(v2, PROGRAMS.find(p => p.id === 'block-2')).sessions[0].id === mig.sessions[0].id);
t('v2 rejects junk', E.migrateV2({ foo: 1 }, PROGRAMS.find(p => p.id === 'block-2')) === null);

// library integrity
t('91 exercises', EXERCISES.length === 91);
t('all program slots exist in library', PROGRAMS.every(p => p.days.every(d => d.slots.every(s => EX[s.exId]))));
t('all muscles valid', EXERCISES.every(e => e.pri.concat(e.sec).every(m => ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'quads', 'hamstrings', 'glutes', 'calves', 'core'].indexOf(m) > -1)));
t('built-in programs fit ~45 min', PROGRAMS.every(p => p.days.every(d => d.slots.reduce((m, s) => m + s.sets * (s.rest + 40), 0) / 60 <= 52)),
  PROGRAMS.map(p => p.days.map(d => Math.round(d.slots.reduce((m, s) => m + s.sets * (s.rest + 40), 0) / 60))));

// long simulation: realistic lifter keeps progressing, no NaN, limited deloads
let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
let sim = [], at = mon, weights = [], acts = [];
for (let i = 0; i < 24; i++) {
  const tt = E.targetFor(sim, 'back_squat', sq);
  const w = tt.weight == null ? 100 : tt.weight;
  weights.push(w); acts.push(tt.action);
  const sets = [0, 1, 2, 3].map(k => S(w, rnd() < 0.75 ? tt.reps : Math.max(1, tt.reps - 1 - (k > 1 ? 1 : 0)), 1));
  sim.push(mkSess('s' + i, at, 'back_squat', sets)); at += 2 * DAY;
}
t('sim: load climbs', weights[23] > weights[0] + 10, weights);
t('sim: no NaN/negatives', weights.every(w => typeof w === 'number' && w > 0 && isFinite(w)));
t('sim: deloads rare', acts.filter(a => a === 'deload').length <= 3, acts);
console.log('  sim loads:', weights.join(' '));
done('engine');
