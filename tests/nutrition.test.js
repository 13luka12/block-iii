// Nutrition engine: dates, food maths, label parsing, search, maintenance learning, targets, guardrails.
const { t, done } = require('./h');
const N = require('../js/nutrition.js');
const DB = require('../js/foods-db.js');
const E = require('../js/engine.js');
const DAY = 864e5;

// ---- dates
t('dayKey is local', N.dayKey(new Date(2026, 11, 7, 23, 30).getTime()) === '2026-12-07');
t('addDays across DST start (5 Oct 2025 Sydney)', N.addDays('2025-10-04', 2) === '2025-10-06');
t('addDays across month and year', N.addDays('2026-12-31', 1) === '2027-01-01' && N.addDays('2027-03-01', -1) === '2027-02-28');
t('daysBetween across DST end', N.daysBetween('2026-04-04', '2026-04-06') === 2);

// ---- food maths
const chicken = N.fromDbRow(DB.rows.find(r => r[1] === 'Chicken, breast, lean flesh, grilled, no added fat'));
const n150 = N.scale(chicken.per, 150);
t('AFCD food loads', chicken && chicken.per.p === 29.8 && chicken.per.kcal === 143);
t('scale to 150 g', n150.p === 44.7 && n150.kcal === 215, n150);
t('db has ~1,588 foods', DB.rows.length > 1500);
t('db rows all plausible energy', DB.rows.filter(r => !N.plausible(N.fromDbRow(r).per)).length < DB.rows.length * 0.03, DB.rows.filter(r => !N.plausible(N.fromDbRow(r).per)).length);

// ---- Open Food Facts parsing
const off = N.fromOff({ product_name: 'Greek Yoghurt Natural', brands: 'Chobani, Other', serving_size: '170 g', serving_quantity: '170',
  nutriments: { energy_100g: 418, proteins_100g: 9.6, carbohydrates_100g: 4, fat_100g: 4.5, 'saturated-fat_100g': 2.9, salt_100g: 0.1 } }, '9300633603092');
t('OFF: kJ-only label converts to kcal', off.per.kcal === 100, off.per);
t('OFF: salt converts to sodium mg', off.per.na === 40);
t('OFF: brand and serve', off.brand === 'Chobani' && off.serve.g === 170 && off.id === 'off:9300633603092');
t('OFF: no energy -> null', N.fromOff({ product_name: 'x', nutriments: {} }, '1') === null);
t('plausible catches per-serve mistakes', !N.plausible({ kcal: 100, p: 30, c: 40, f: 20 }) && N.plausible(off.per));

// ---- search
const pools = [[{ id: 'my:1', name: 'Protein shake (my mix)', per: { kcal: 400, p: 80, c: 10, f: 5 } }], [], DB.rows.map(N.fromDbRow)];
let res = N.search('chicken breast grilled', pools);
t('search: all words must match', res.length > 0 && res.every(f => /chicken/i.test(f.name) && /breast/i.test(f.name) && /grilled/i.test(f.name)));
res = N.search('protein shake', pools);
t('search: own foods rank first', res[0].id === 'my:1');
res = N.search('banana', pools);
t('search: generic raw item near top', res.slice(0, 3).some(f => /Banana, cavendish, peeled, raw/.test(f.name)), res.slice(0, 3).map(f => f.name));
t('search: too short returns nothing', N.search(' ', pools).length === 0);

// ---- energy needs
const now = new Date(2026, 11, 17, 9).getTime();
const prof = { sex: 'm', birthYear: 1990, heightCm: 180, activity: 1.55 };
t('Mifflin-St Jeor male', Math.round(N.bmr(prof, 80, now)) === Math.round(10 * 80 + 6.25 * 180 - 5 * 36 + 5));
t('bmr needs profile', N.bmr({}, 80, now) === null);

function mkState(days, intake, ratePerWeek, extra) {
  const st = Object.assign({ profile: prof, nutrition: { goal: 'recomp' }, foodLog: [], weighIns: [], deleted: [], settings: {} }, extra || {});
  const today = N.dayKey(now);
  for (let i = 1; i <= days; i++) {
    const k = N.addDays(today, -i);
    st.foodLog.push({ id: 'f' + i, day: k, at: N.keyDate(k).getTime() + 12 * 36e5, n: { kcal: intake, p: 160, c: 250, f: 80, fib: 30, na: 0, sat: 0, alc: 0 } });
    st.weighIns.push({ id: 'w' + i, at: N.keyDate(k).getTime() + 7 * 36e5, kg: 80 - ratePerWeek / 7 * i });
  }
  return st;
}
let m = N.maintenance(mkState(0, 0, 0, { weighIns: [{ id: 'w', at: now - DAY, kg: 80 }] }), now);
const prior = Math.round(N.bmr(prof, 80, now) * 1.55 / 10) * 10;
t('no logs: maintenance = formula', m.tdee === prior && m.est === null && m.conf === 0, m);
m = N.maintenance(mkState(28, 2500, -0.35), now);
const expect = 2500 + 0.35 / 7 * 7700;
t('learned maintenance from intake + weight trend', Math.abs(m.est - expect) <= 20, [m.est, expect]);
t('full confidence after 3+ weeks', m.conf === 1 && m.tdee === m.est);
t('rate reported in kg/week', Math.abs(m.rate - -0.35) < 0.01, m.rate);
m = N.maintenance(mkState(12, 2500, 0), now);
t('partial data blends toward formula', m.conf > 0 && m.conf < 1 && m.tdee !== m.est && Math.min(prior, m.est) <= m.tdee && m.tdee <= Math.max(prior, m.est), m);
m = N.maintenance(mkState(9, 2500, 0), now);
t('needs 10 logged days', m.est === null);
const skipped = mkState(28, 2500, 0);
skipped.foodLog.slice(0, 20).forEach(e => { e.n.kcal = 900; });
const skipDays = {}; skipped.foodLog.slice(0, 20).forEach(e => { skipDays[e.day] = 1; });
skipped.nutrition.skipDays = skipDays;
m = N.maintenance(skipped, now);
t('incomplete days excluded', m.loggedDays === 8 && m.est === null);
const outlier = mkState(28, 9000, 0);
m = N.maintenance(outlier, now);
t('implausible estimate is bounded', m.est <= prior * 1.6 + 10, [m.est, prior * 1.6]);

// ---- targets
let tg = N.targets(mkState(28, 2500, 0), now);
t('recomp targets at maintenance', tg.ready && tg.kcal === tg.m.tdee && tg.p === Math.round(1.8 * 80), tg);
t('macros add up to calories', Math.abs(tg.p * 4 + tg.c * 4 + tg.f * 9 - tg.kcal) <= 6, tg);
t('protein minimum 1.6 g/kg', tg.proteinMin === 128);
tg = N.targets(mkState(28, 4000, 0, { nutrition: { goal: 'cut' } }), now);
t('cut deficit capped at 500 kcal', tg.m.tdee - tg.kcal === 500, [tg.m.tdee, tg.kcal]);
tg = N.targets(mkState(28, 2500, 0, { nutrition: { goal: 'recomp', kcalManual: 2300 } }), now);
t('manual calories override', tg.kcal === 2300);
t('not ready without profile', N.targets({ foodLog: [], weighIns: [], deleted: [] }, now).ready === false);

// ---- guardrails
t('recomp flat is ok', N.guard('recomp', 0.05, 80).level === 'ok');
t('recomp losing fast warns', N.guard('recomp', -0.4, 80).level === 'warn');
t('cut too fast warns', N.guard('cut', -1.0, 80).level === 'warn' && N.guard('cut', -0.6, 80).level === 'ok');
t('gain too fast warns', N.guard('gain', 0.5, 80).level === 'warn');

// ---- week summary
const ws = mkState(28, 2400, 0, { sessions: [{ id: 's1', finishedAt: now - 2 * DAY, exercises: [{ sets: [1, 2, 3] }] }], sleep: [{ id: 'a', day: N.addDays(N.dayKey(now), -1), hours: 6.5 }, { id: 'b', day: N.addDays(N.dayKey(now), -2), hours: 7.5 }],
  daily: [{ id: 'd', day: N.addDays(N.dayKey(now), -1), steps: 8000 }], habitLog: [{ id: 'h', key: 'creatine', day: N.addDays(N.dayKey(now), -3) }] });
const w = N.week(ws, now);
t('week: sessions, sets, food days', w.sessions === 1 && w.sets === 3 && w.daysLogged === 7 && w.kcal === 2400);
t('week: sleep, steps, creatine', w.sleep === 7 && w.steps === 8000 && w.creatineDays === 1);
t('week: protein days hit', w.proteinDaysHit === 7);

// ---- merging edited records across two open copies
const a = { sessions: [], runs: [], deleted: [], foodLog: [{ id: 'x', g: 100, updatedAt: 1 }, { id: 'y', g: 50, updatedAt: 1 }], nutrition: { goal: 'recomp', updatedAt: 5 } };
const b = { sessions: [], runs: [], deleted: ['y'], foodLog: [{ id: 'x', g: 150, updatedAt: 2 }, { id: 'z', g: 10, updatedAt: 3 }], nutrition: { goal: 'cut', updatedAt: 4 } };
const mg = E.mergeState(a, b);
t('merge: newer edit wins', mg.foodLog.find(e => e.id === 'x').g === 150);
t('merge: new entries kept, deleted removed', mg.foodLog.some(e => e.id === 'z') && !mg.foodLog.some(e => e.id === 'y'));
t('merge: newer settings object wins', mg.nutrition.goal === 'recomp');
done('nutrition');
