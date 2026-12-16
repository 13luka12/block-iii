const { t, done } = require('./h');
const { device, boot } = require('./dom');
const E = require('../js/engine.js');

(async () => {
  // ---- engine: band progression
  const band = { low: 12, high: 20, inc: 1, band: true };
  const exp = (sets, extra) => Object.assign({ sets, low: 12, high: 20 }, extra);
  let r = E.suggestTarget(band, null, 0);
  t('band: calibrate asks for a band', r.action === 'calibrate' && /band/i.test(r.reason) && r.weight === null);
  r = E.suggestTarget(band, exp([{ w: 2, r: 20 }, { w: 2, r: 18 }, { w: 2, r: 16 }]), 0);
  t('band: top of range moves up exactly one band', r.action === 'load-up' && r.weight === 3 && !/kg/.test(r.reason), r);
  r = E.suggestTarget(band, exp([{ w: 2, r: 20, rir: 4 }, { w: 2, r: 20, rir: 4 }]), 0);
  t('band: no double jump even with 3+ RIR', r.weight === 3);
  r = E.suggestTarget(band, exp([{ w: 3, r: 9 }, { w: 3, r: 8 }]), 0);
  t('band: well short drops one band', r.action === 'deload' && r.weight === 2);
  r = E.suggestTarget(band, exp([{ w: 1, r: 8 }]), 0);
  t('band: never below band 1', r.weight === 1);
  r = E.suggestTarget(band, exp([{ w: 2, r: 14 }, { w: 2, r: 13 }]), 0);
  t('band: add reps keeps band', r.action === 'add-reps' && r.weight === 2 && r.reps === 15);
  r = E.suggestTarget(band, exp([{ w: 2, r: 14 }]), 3);
  t('band: three stalls drops a band', r.action === 'deload' && r.weight === 1);
  const sBand = { finishedAt: 5, exercises: [{ exId: 'band_row', band: true, sets: [{ w: 3, r: 15 }] }, { exId: 'push_up', sets: [{ w: 10, r: 10 }] }] };
  t('band sets excluded from tonnage', E.tonnage([sBand]) === 100);
  const EXM = require('../js/exercises.js').EX;
  t('band lift charts as band score', E.liftSeries([sBand], 'band_row', EXM).metric === 'band');
  t('bank has home kit', ['band_row', 'band_pulldown', 'band_curl', 'band_pushdown', 'bw_bulgarian', 'negative_pull_up', 'pike_push_up'].every(id => EXM[id]));
  const Q = require('../js/programs.js').QUICK_TEMPLATES;
  t('quick templates reference real exercises', Q.length >= 2 && Q.every(q => q.slots.every(s => EXM[s.exId] && s.low < s.high)));

  // ---- UI
  const dev = device();
  let A = await boot(dev);
  A.click(A.$$('[data-act="start-run"][data-id="block-2"]')[0]); await A.settle();
  const run0 = A.state().runs[0].id;
  t('quick card on home', !!A.$('[data-act="quick-open"]'));
  A.click('[data-act="quick-open"]');
  t('quick sheet opens with blank + templates', !!A.$('[data-act="quick-start"][data-t=""]') && A.$$('[data-act="quick-start"][data-t^="q-"]').length === 2);

  // blank workout, built as you go
  A.type('#quick-name', 'Lounge room');
  A.click('[data-act="quick-start"][data-t=""]'); await A.settle();
  let a = A.state().active;
  t('blank quick workout started', a && a.quick && a.exercises.length === 0 && a.dayName === 'Lounge room' && a.programId === null);
  t('picker opens straight away', A.ui.sheet && A.ui.sheet.type === 'pick');
  t('picker defaults to home kit', A.$('[data-act="pick-eq"].on').dataset.e === 'home' && !A.$('[data-act="pick-ex"][data-ex="back_squat"]') && !!A.$('[data-act="pick-ex"][data-ex="pull_up"]') && !A.$('[data-act="pick-ex"][data-ex="back_extension_45"]') && !A.$('[data-act="pick-ex"][data-ex="dip"]'));
  A.click('[data-act="pick-eq"][data-e="all"]');
  t('any-kit filter shows gym lifts', !!A.$('[data-act="pick-ex"][data-ex="back_squat"]'));
  A.click('[data-act="pick-eq"][data-e="band"]');
  t('bands filter shows only bands', A.$$('[data-act="pick-ex"]').every(b => /bands/.test(b.textContent)));
  A.click('[data-act="pick-eq"][data-e="home"]');
  A.click('[data-act="pick-ex"][data-ex="pull_up"]'); await A.settle();
  t('first exercise added', A.state().active.exercises.length === 1 && A.$('.exname').textContent === 'Pull-Up');
  t('bodyweight target is 0 kg added at home', A.state().active.exercises[0].target.weight === 0 && /Bodyweight is fine/.test(A.$('.coach-why').textContent));
  A.type('#in-w', '0'); A.type('#in-r', '8'); A.click('[data-act="log"]'); await A.settle();
  t('pull-up set logged', A.state().active.exercises[0].sets.length === 1);

  // add a band exercise mid-workout
  A.click('[data-act="pick"][data-mode="add"]');
  t('picker remembers home filter', A.$('[data-act="pick-eq"].on').dataset.e === 'home');
  A.click('[data-act="pick-ex"][data-ex="band_row"]'); await A.settle();
  t('band exercise shows band coach', A.$('.exname').textContent === 'Band Row' && A.$('.coach-t').textContent.includes('Pick a band') && A.text().includes('Band level'));
  A.type('#in-w', '2.5'); A.type('#in-r', '15'); A.click('[data-act="log"]');
  t('refuses half bands', /band level/i.test(A.toast()) && A.state().active.exercises[1].sets.length === 0, A.toast());
  A.type('#in-w', '0'); A.click('[data-act="log"]');
  t('refuses band 0', A.state().active.exercises[1].sets.length === 0);
  A.type('#in-w', '2'); A.type('#in-r', '15'); A.click('[data-act="log"]'); await A.settle();
  t('band set logged', A.state().active.exercises[1].sets[0].w === 2 && A.$('.set.logged .set-val').textContent.includes('Band 2'));
  A.click('[data-act="rest-skip"]');
  A.click('[data-act="step"][data-f="w"][data-d="-1"]'); A.click('[data-act="step"][data-f="w"][data-d="-1"]');
  t('band stepper bottoms out at 1', A.$('#in-w').value === '1');

  // survives a kill mid-workout
  A.kill(); await A.settle(80);
  A = await boot(dev);
  t('quick workout survives app kill', A.state().active && A.state().active.quick && A.state().active.exercises.length === 2 && A.text().includes('Lounge room'));
  if (A.$('[data-act="resume"]')) A.click('[data-act="resume"]');
  A.click('[data-act="finish"]'); A.click('[data-act="finish"]'); await A.settle(80);
  const st = A.state();
  const q = st.sessions[st.sessions.length - 1];
  t('quick session saved', q && q.quick && q.dayName === 'Lounge room' && q.runId === null && q.exercises.length === 2);
  t('band flagged on saved exercise', q.exercises[1].band === true);
  t('summary shown without errors', A.text().includes('Session complete') && A.errors.length === 0, A.errors);
  t('volume excludes band sets', A.ui.summary.tonnage === 0);
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  t('program untouched: still week 1, 0 sessions', A.text().includes('Week 1 of 6') && A.text().includes('0/18 sessions') && st.activeRunId === run0);
  t('up next still day A', A.text().includes('Hinge & Horizontal'));
  t('days since resets to 0', A.$('.hero-num').textContent.trim() === '0');

  // repeat a recent one + template
  A.click('[data-act="quick-open"]');
  t('recent quick workout offered', !!A.$('[data-act="quick-start"][data-s="' + q.id + '"]'));
  A.click('[data-act="quick-start"][data-s="' + q.id + '"]'); await A.settle();
  a = A.state().active;
  t('repeat copies exercises', a.quick && a.exercises.map(e => e.exId).join() === 'pull_up,band_row' && a.dayName === 'Lounge room');
  t('band target now progresses from history', a.exercises[1].target.weight === 2 && a.exercises[1].target.action === 'add-reps', a.exercises[1].target);
  A.confirm('[data-act="discard"]'); await A.settle();
  A.click('[data-act="quick-open"]');
  A.click('[data-act="quick-start"][data-t="q-home-bands"]'); await A.settle();
  a = A.state().active;
  t('template workout loads 8 exercises', a.exercises.length === 8 && a.dayName === 'Home: bar + bands' && a.exercises[5].ss && a.exercises[6].ss);
  t('template workout renders', A.$('.exname').textContent === 'Pull-Up' && A.$$('.dot').length === 8 && A.errors.length === 0, A.errors);
  A.confirm('[data-act="discard"]'); await A.settle();

  // progress page and history
  A.click('[data-act="nav"][data-v="progress"]'); await A.settle();
  t('history marks quick sessions', A.$$('.li.hist').some(b => b.textContent.includes('Lounge room') && b.textContent.includes('Quick')));
  const sel = A.$('select[data-act-change="chart-ex"]');
  sel.value = 'band_row'; sel.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle();
  t('band chart labelled band score', A.text().includes('Band score') && A.errors.length === 0, A.errors);
  A.click(A.$$('.li.hist')[0]);
  t('session sheet shows band level', A.text().includes('B2×15'));
  done('quick');
})();
