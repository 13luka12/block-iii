// Bodyweight tracking: trend, rate, goal verdicts, merge safety, and the UI flow.
const { t, done } = require('./h');
const E = require('../js/engine.js');
const { device, boot } = require('./dom');
const DAY = E.DAY;
const now = new Date(2026, 11, 4, 8, 0).getTime();
// Deterministic noisy series: base + rate*day + ±0.6 kg wobble
const series = (days, start, perWeek, from) => Array.from({ length: days }, (_, i) => ({ id: 'w' + i, at: (from || now - (days - 1) * DAY) + i * DAY,
  kg: E.round2(start + perWeek / 7 * i + [0.6, -0.4, 0.1, -0.6, 0.3, -0.1, 0.4][i % 7]) }));
const goal = (o) => Object.assign({ id: 'g1', startKg: 74, startAt: now - 27 * DAY, weeks: 26, pace: 'moderate' }, o || {});

(async () => {
  // ---- engine
  const d = E.dailyWeights([{ id: 'a', at: now, kg: 74 }, { id: 'b', at: now + 3600e3, kg: 75 }, { id: 'c', at: now - DAY, kg: 999 }]);
  t('same-day weigh-ins averaged, junk dropped', d.length === 1 && d[0].kg === 74.5, d);
  const tr = E.weightTrend(E.dailyWeights(series(28, 74, 0.2)));
  const raw = tr.map(p => p.kg), sm = tr.map(p => p.trend);
  const sd = a => { const m = a.reduce((x, y) => x + y) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const diffs = a => a.slice(1).map((v, i) => v - a[i]);
  t('trend is smoother than raw', sd(diffs(sm)) < sd(diffs(raw)) / 3);
  const r = E.weightRate(E.dailyWeights(series(28, 74, 0.2)), now);
  t('rate recovers +0.2 kg/wk through noise', r && Math.abs(r.kgPerWeek - 0.2) < 0.06, r);
  t('rate needs 4 days over 10+ days', E.weightRate(E.dailyWeights(series(5, 74, 0.2)), now) === null);

  const p = E.goalPlan(goal());
  t('moderate plan at 74 kg = 0.15–0.26 kg/wk', p.lo === 0.15 && p.hi === 0.26, p);
  t('6-month end range', p.endLo === 77.8 && p.endHi === 80.7, p);

  const st = (perWeek, o) => E.weightStatus(series(28, 74, perWeek), goal(o), now);
  t('on pace', st(0.2).status === 'on' && st(0.2).kcal === 0, st(0.2).rate);
  t('too slow -> +150', st(0.05).status === 'slow' && st(0.05).kcal === 150);
  t('losing -> +250', st(-0.3).status === 'losing' && st(-0.3).kcal === 250);
  t('too fast -> -150', st(0.33).status === 'fast' && st(0.33).kcal === -150, st(0.33).rate);
  t('way too fast -> -250', st(0.6).status === 'fast' && st(0.6).kcal === -250);
  t('learning with little data', E.weightStatus(series(3, 74, 0.2), goal(), now).status === 'learning');
  t('no goal still gives trend', E.weightStatus(series(10, 74, 0.2), null, now).status === 'nogoal');
  t('ended after goal period', E.weightStatus(series(10, 74, 0.2), goal({ startAt: now - 30 * 7 * DAY }), now).status === 'ended');
  t('projection exists', typeof st(0.2).projected === 'number' && st(0.2).projected > 77 && st(0.2).projected < 81, st(0.2).projected);
  t('protein 1.6–2.2 g/kg', st(0.2).protein[0] === Math.round(st(0.2).trend * 1.6));
  const wi = series(28, 74, 0.2); wi[0].waist = 80; wi[27].waist = 84;
  const sw = E.weightStatus(wi, goal(), now);
  t('waist change tracked', sw.waist && sw.waist.change === 4, sw.waist);
  t('big waist rise flagged', E.weightInsights(sw, {}).some(i => /Waist up/.test(i.title)));
  const slowIns = E.weightInsights(st(0.05), { stalled: 3 });
  t('slow + stalls links the two', slowIns[0].tone === 'warn' && /stalling/.test(slowIns[0].body));
  t('fast + no climbing says food not buying strength', /not buying/.test(E.weightInsights(st(0.6), { climbing: 0 })[0].body));
  const stale = E.weightStatus(series(28, 74, 0.2, now - 33 * DAY), goal(), now);
  t('weigh-in reminder after 4+ days', E.weightInsights(stale, {}).some(i => /No weigh-in/.test(i.title)), stale.daysSince);

  // merge: never lose weigh-ins, deleted stays deleted, ended goal stays ended
  const base = { schema: 3, sessions: [], runs: [], customPrograms: [], weighIns: [{ id: 'x1', at: 1, kg: 74 }], weightGoal: null, deleted: ['g1', 'x9'] };
  const inc = { schema: 3, sessions: [], runs: [], customPrograms: [], weighIns: [{ id: 'x2', at: 2, kg: 74.4 }, { id: 'x9', at: 3, kg: 70 }], weightGoal: goal(), deleted: [] };
  const m = E.mergeState(base, inc);
  t('merge unions weigh-ins and honours tombstones', m.weighIns.map(x => x.id).join() === 'x1,x2', m.weighIns);
  t('ended goal not resurrected by stale copy', m.weightGoal === null);
  t('goal adopted from other copy', E.mergeState(Object.assign({}, base, { deleted: [] }), inc).weightGoal.id === 'g1');
  t('old states without weighIns merge fine', Array.isArray(E.mergeState({ schema: 3, sessions: [], runs: [] }, { schema: 3, sessions: [], runs: [] }).weighIns));

  // ---- UI
  const dev = device();
  let A = await boot(dev);
  t('home shows bodyweight card on first run', !!A.$('.wcard') && !!A.$('#w-kg'));
  A.type('#w-kg', '74.0'); A.click('[data-act="w-log"]'); await A.settle();
  t('weigh-in logged', A.state().weighIns.length === 1 && A.state().weighIns[0].kg === 74, A.state().weighIns);
  t('bodyweight setting follows trend', A.state().settings.bodyweight === 74);
  t('home shows today done', /Today: 74 kg/.test(A.text()));
  A.click('[data-act="nav"][data-v="weight"]');
  A.click('[data-act="goal-new"]');
  t('weight view opens', A.text().includes('Weight-gain goal') && !!A.$('#g-start'));
  A.type('#w-kg', '74.3'); A.type('#w-waist', '81'); A.click('[data-act="w-log"]'); await A.settle();
  t('second log same day updates, not duplicates', A.state().weighIns.length === 1 && A.state().weighIns[0].kg === 74.3 && A.state().weighIns[0].waist === 81, A.state().weighIns);
  A.type('#w-kg', 'abc'); A.click('[data-act="w-log"]');
  t('rejects bad weight', /weight/i.test(A.toast()));
  A.click('[data-act="g-pace"][data-v="lean"]');
  t('pace selectable, preview updates', A.$('.pace.on').textContent.includes('Lean') && /kg a week/.test(A.$('#g-preview').textContent));
  A.type('#g-start', '74'); A.click('[data-act="goal-save"]'); await A.settle();
  const g = A.state().weightGoal;
  t('goal saved', g && g.startKg === 74 && g.pace === 'lean' && g.weeks === 26, g);
  t('goal summary shown', A.text().includes('Week 1 of 26') && A.text().includes('Protein'));
  // seed 3 weeks of history and check verdict and chart
  A.state().weighIns = series(21, 74, 0.05, Date.now() - 20 * DAY).map((x, i) => Object.assign(x, { id: 'h' + i }));
  A.state().weightGoal.startAt = Date.now() - 20 * DAY; A.state().weightGoal.pace = 'moderate';
  A.w.__app.ui.wDraft = null; A.w.__app.render();
  t('chart with band renders', !!A.$('.chart .wband') && A.$$('.chart .wdot').length === 21 && !!A.$('.chart .line'));
  t('slow verdict in weight coach', A.text().includes('Gaining slower than planned'));
  A.confirm('[data-act="w-del"]'); await A.settle();
  t('delete weigh-in tombstones it', A.state().weighIns.length === 20 && A.state().deleted.some(id => /^h/.test(id)));
  A.click('[data-act="goal-edit"]'); A.click('[data-act="g-pace"][data-v="fast"]'); A.click('[data-act="goal-save"]'); await A.settle();
  t('goal edit keeps start date and id', A.state().weightGoal.id === g.id && A.state().weightGoal.pace === 'fast');
  A.click('[data-act="nav"][data-v="progress"]');
  t('progress shows bodyweight summary', !!A.$('.wcard') && !A.$('.wcard #w-kg'));
  t('no errors', A.errors.length === 0, A.errors);
  A.kill(); await A.settle(80);
  const B = await boot(dev);
  t('relaunch keeps weigh-ins and goal', B.state().weighIns.length === 20 && B.state().weightGoal && B.state().weightGoal.pace === 'fast');
  B.click('[data-act="nav"][data-v="weight"]'); B.confirm('[data-act="goal-end"]'); await B.settle();
  t('end goal keeps weigh-ins', B.state().weightGoal === null && B.state().weighIns.length === 20);
  t('relaunch no errors', B.errors.length === 0, B.errors);
  done('weight');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
