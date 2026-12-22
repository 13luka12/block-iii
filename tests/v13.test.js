// v1.3: one goal, leg volume, recomp scorecard, auto backup, background rest timer, incomplete days, cardio, optional deload.
const { t, done } = require('./h');
const { device, boot } = require('./dom');
const N = require('../js/nutrition.js');
const E = require('../js/engine.js');
const DAY = 864e5;
const iso = ms => new Date(ms).toISOString();
(async () => {
  const now = Date.now(), T = N.dayKey(now), base = () => ({ schema: 3, sessions: [], runs: [], customPrograms: [], deleted: [], active: null, settings: { sound: true, wakeLock: false }, weighIns: [], foodLog: [], foodDays: [], foodDaysFrom: T, importedB2At: -1 });
  const start = async (st, o) => { const d = device(); d.ls.setItem('b3:state', JSON.stringify({ savedAt: now, instance: 'x', data: st })); const A = await boot(d, o); A.dev = d; return A; };

  // ---- program volume
  let A = await start(base());
  const p3 = A.w.PROGRAMS.find(p => p.id === 'block-3'), vol = {};
  p3.days.forEach(d => d.slots.forEach(s => { A.w.EX[s.exId].pri.forEach(m => { vol[m] = (vol[m] || 0) + s.sets; }); A.w.EX[s.exId].sec.forEach(m => { vol[m] = (vol[m] || 0) + s.sets / 2; }); }));
  t('Block III: every main muscle gets 8+ weekly sets, legs 10+', ['chest', 'back', 'shoulders', 'biceps', 'triceps'].every(m => vol[m] >= 8) && ['quads', 'hamstrings', 'glutes'].every(m => vol[m] >= 10), vol);

  // ---- one goal
  const g = base(); g.weightGoal = { id: 'g1', startKg: 80, startAt: now - 30 * DAY, weeks: 26, pace: 'moderate' };
  for (let i = 0; i < 20; i++) g.weighIns.push({ id: 'w' + i, at: now - i * DAY, kg: 80 });
  A = await start(g);
  t('imported gain plan is ignored on a recomp', A.w.B3.wStatus().status === 'nogoal' && !/Too slow|slower than planned/.test(A.text()));
  A.click('[data-act="nav"][data-v="weight"]'); await A.settle();
  t('weight page shows the shared goal', A.text().includes('Recomp at maintenance') && !A.$('#goal-form'));
  A.click('[data-act="goal-new"]'); A.click('[data-act="goal-save"]'); await A.settle();
  t('starting a gain plan switches the one goal', A.state().nutrition.goal === 'gain' && A.w.B3.wStatus().plan);
  A.confirm('[data-act="goal-end"]'); await A.settle();
  t('ending it returns to recomp', A.state().nutrition.goal === 'recomp' && !A.state().weightGoal);

  // ---- scorecard
  const mk = (gain, kgWk, waist) => {
    const st = base();
    for (let i = 0; i < 28; i += 2) st.weighIns.push({ id: 'w' + i, at: now - i * DAY, kg: 80 - kgWk / 7 * i });
    if (waist) st.waists = [{ id: 'a', day: N.addDays(T, -35), cm: 88 }, { id: 'b', day: N.addDays(T, -1), cm: 88 + waist }];
    for (let i = 0; i < 6; i++) st.sessions.push({ id: 's' + i, dayName: 'A', dayId: 'A', startedAt: now - (40 - i * 7) * DAY - 36e5, finishedAt: now - (40 - i * 7) * DAY,
      exercises: ['db_bench', 'hack_squat', 'seated_cable_row'].map(x => ({ exId: x, low: 8, high: 12, sets: [{ w: 50 * (1 + gain * i), r: 8, rir: 1 }] })) });
    return st;
  };
  const sc = A.w.B3Recomp.score;
  let r = sc(mk(0.02, 0, -2), now);
  t('scorecard: stronger, smaller waist, flat weight', r.title === 'Recomp is working' && r.waist === -2 && r.strength > 5, r);
  t('scorecard: surplus warning', sc(mk(0.02, 0.4, 2), now).title === 'Drifting into a surplus');
  t('scorecard: falling too fast', /too fast/.test(sc(mk(0, -0.8, -2), now).title));
  t('scorecard: nothing moving', sc(mk(0, 0, 0.5), now).title === 'Not much change yet');
  t('scorecard: says what is missing', /waist measurement/.test(sc(mk(0.02, 0, null), now).text) && !sc(base(), now).ready);
  A = await start(mk(0.02, 0, null));
  t('waist prompt on Today', !!A.$('[data-act="waist-later"]'));
  A.click('[data-act="waist-open"]'); A.$('#waist-cm').value = '87,5'; A.click('[data-act="waist-save"]'); await A.settle();
  t('waist saved without a weigh-in, prompt gone', A.state().waists[0].cm === 87.5 && A.state().weighIns.length === 14 && !A.$('[data-act="waist-later"]'));
  A.click('[data-act="nav"][data-v="progress"]'); await A.settle();
  t('scorecard on Progress', A.text().includes('Recomp scorecard') && A.errors.length === 0, A.errors);

  // ---- incomplete days
  const inc = base(), n = k => ({ kcal: k, p: 100, c: 100, f: 50, fib: 20, na: 0, sat: 0, alc: 0, sug: 10, fsug: 5 });
  [1, 2, 3].forEach(i => { inc.foodLog.push({ id: 'f' + i, day: N.addDays(T, -i), at: 1, n: n(i === 3 ? 600 : 2400) }); N.submitDay(inc, N.addDays(T, -i), now); });
  inc.nutrition = { goal: 'recomp', skipDays: { [N.addDays(T, -3)]: 1 } };
  let w = N.week(inc, now);
  t('incomplete day left out of averages, still counted as submitted', w.kcal === 2400 && w.daysLogged === 3 && w.daysFull === 2 && N.sugarDays(inc, now, 7).filter(d => d.partial).length === 1, w);

  // ---- cardio
  A = await start(base());
  A.click('[data-act="cardio-open"]'); A.click('[data-act="cardio-set"][data-v="Run"]'); A.type('#cd-min', '30'); A.click('[data-act="cardio-save"]'); await A.settle();
  t('cardio logged, vigorous counts double', A.state().cardio[0].vig && N.cardioMin(A.state(), T, T) === 60 && /60 of 150/.test(A.$('.move').textContent));
  A.click('[data-act="move-goals"]'); A.click('[data-act="move-set"][data-k="cardio"][data-v="90"]'); A.click('.sheet [data-act="close-sheet"].btn'); await A.settle();
  t('cardio goal can be changed', /60 of 90/.test(A.$('.move').textContent));
  const at = N.keyDate(T).getTime() + 7 * 36e5, H = A.w.B3Health, W = [{ workoutType: 'walking', duration: 2400, startDate: iso(at), platformId: 'p1' }, { workoutType: 'running', duration: 1800, startDate: iso(at), platformId: 'p2' }, { workoutType: 'strengthTraining', duration: 2700, startDate: iso(at), platformId: 'p3' }];
  H.ingest(A.state(), { workouts: W }, now); H.ingest(A.state(), { workouts: W }, now);
  t('Garmin: walk added once, strength ignored, typed-in run wins', A.state().cardio.filter(c => c.src === 'hc').map(c => c.name).join() === 'Walk', A.state().cardio);
  A.w.__app.render(); A.confirm('[data-act="cardio-del"][data-id="hc-c-p1"]'); await A.settle();
  H.ingest(A.state(), { workouts: W }, now);
  t('a deleted Garmin session stays deleted', N.cardioMin(A.state(), T, T) === 60);
  A.state().cardio.forEach(c => { c.day = N.addDays(T, -1); });
  A.w.__app.act('nav', { v: 'checkin' }); await A.settle();
  t('check-in shows cardio and recomp', A.text().includes('Cardio (goal 90 min)') && A.text().includes('Recomp:') && /Cardio: 60 min/.test(A.w.B3Today.reviewText()) && A.errors.length === 0, A.errors);

  // ---- optional deload
  const dl = base(); dl.runs = [{ id: 'r', programId: 'block-3', startedAt: now - 40 * DAY }]; dl.activeRunId = 'r';
  for (let i = 0; i < 15; i++) dl.sessions.push({ id: 'd' + i, runId: 'r', programId: 'block-3', dayId: 'ABC'[i % 3], dayName: 'D', startedAt: now - (38 - i * 2.4) * DAY, finishedAt: now - (38 - i * 2.4) * DAY + 1, exercises: [{ exId: 'db_bench', low: 8, high: 12, sets: [{ w: 30 + i, r: 10, rir: 1 }] }] });
  A = await start(dl);
  t('deload week offers a choice', A.text().includes('Deload week is optional') && !!A.$('.chip.warn'));
  A.click('[data-act="deload-toggle"]'); await A.settle();
  A.click('[data-act="start-session"]'); await A.settle();
  t('skipping it gives full sets', A.state().active.deload === false && A.state().active.exercises[0].planned === 4);

  // ---- Android: auto backup + background rest timer
  const files = {}, sched = {}; let ok = true, vis = 'visible';
  Object.defineProperty(A.w.document, 'visibilityState', { get: () => vis, configurable: true });
  const flip = async v => { vis = v; A.w.document.dispatchEvent(new A.w.Event('visibilitychange')); await A.settle(60); };
  A.w.Capacitor = { isNativePlatform: () => true, Plugins: {
    Filesystem: { writeFile: o => { if (!ok) return Promise.reject(new Error('disk full')); files[o.path] = o; return Promise.resolve({ uri: 'x' }); }, deleteFile: o => { delete files[o.path]; return Promise.resolve(); } },
    LocalNotifications: { checkPermissions: () => Promise.resolve({ display: 'granted' }), requestPermissions: () => Promise.resolve({ display: 'granted' }), createChannel: () => Promise.resolve(), addListener() {},
      cancel: o => { o.notifications.forEach(x => delete sched[x.id]); return Promise.resolve(); }, schedule: o => { o.notifications.forEach(x => { sched[x.id] = x; }); return Promise.resolve({}); } } } };
  await A.w.B3Backup.run();
  const f1 = Object.values(files)[0];
  t('weekly backup written to Documents and restorable', f1 && f1.directory === 'DOCUMENTS' && f1.recursive && E.validateState(JSON.parse(f1.data).state) && JSON.parse(f1.data).state.sessions.length === 15);
  await A.w.B3Backup.run();
  t('not again within the week', Object.keys(files).length === 1);
  A.state().settings.autoBackup.files = ['a', 'b', 'c', 'd']; ['a', 'b', 'c', 'd'].forEach(x => { files[x] = {}; });
  A.state().settings.autoBackup.at = now - 8 * DAY; await A.w.B3Backup.run();
  t('keeps the last 4 copies', A.state().settings.autoBackup.files.length === 4 && !files.a && files.d);
  ok = false; await A.w.B3Backup.run(true); A.click('[data-act="minimise"]'); A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  t('failed backup is shown', A.text().includes('disk full') && !A.w.B3Backup.healthy());
  A.click('[data-act="resume"]'); A.type('#in-w', '100'); A.type('#in-r', '8'); A.click('[data-act="log"]'); await A.settle();
  t('no rest notification while the app is open', !sched[8200]);
  await flip('hidden');
  t('locking the phone hands the rest to Android, exactly', sched[8200] && sched[8200].isExactNotification && Math.abs(+sched[8200].schedule.at - A.state().active.rest.endsAt) < 5 && A.w.B3Remind.restArmed());
  await flip('visible');
  t('coming back cancels it', !sched[8200] && !A.w.B3Remind.restArmed());
  A.click('[data-act="rest-skip"]'); await flip('hidden');
  t('no notification without a rest', !sched[8200]);
  t('no errors', A.errors.length === 0, A.errors);
  done('v1.3');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
