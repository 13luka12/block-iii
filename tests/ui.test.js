const { t, done } = require('./h');
const { device, boot } = require('./dom');

(async () => {
  const dev = device();
  let A = await boot(dev);
  t('boots without errors', A.errors.length === 0, A.errors);
  t('first run shows program chooser', A.text().includes('Choose a program') && A.$$('[data-act="start-run"]').length === 3);
  t('Block II import offered on first run', !!A.$('[data-act="import-b2"]'));
  t('days-since shows dash', A.$('.hero-num').textContent.trim() === '—');

  // start Block II
  A.click(A.$$('[data-act="start-run"][data-id="block-2"]')[0]);
  await A.settle();
  t('program started', A.state().runs.length === 1 && A.state().runs[0].programId === 'block-2');
  t('home shows week 1 of 6', A.text().includes('Week 1 of 6'));
  t('up next is day A', A.text().includes('Hinge & Horizontal'));
  t('6 week segments', A.$$('.segbar i').length === 6);

  // pick another day then back
  A.click(A.$$('[data-act="home-day"]')[2]); t('day chip switches', A.text().includes('Press & Posterior'));
  A.click(A.$$('[data-act="home-day"]')[0]);

  // start workout
  A.click('[data-act="start-session"]'); await A.settle();
  t('workout view', !!A.$('.wk') && !A.$('.nav'));
  t('six exercise dots', A.$$('.dot').length === 6);
  t('focus on first exercise', A.$('.exname').textContent === 'Trap Bar Deadlift');
  t('next exercise shown', A.$('.wk-next-txt').textContent.includes('Incline Dumbbell Press'));
  t('calibrate coach on first time', !!A.$('.coach.calibrate'));
  t('form tips link', !!A.$('[data-act="info"]'));

  // validation
  A.type('#in-w', ''); A.click('[data-act="log"]');
  t('refuses blank weight', /weight/i.test(A.toast()) && A.state().active.exercises[0].sets.length === 0, A.toast());
  A.type('#in-w', '100'); A.type('#in-r', '0'); A.click('[data-act="log"]');
  t('refuses zero reps', A.state().active.exercises[0].sets.length === 0);

  // log set 1
  A.type('#in-w', '100'); A.type('#in-r', '6'); A.click('[data-act="rir"][data-v="1"]'); A.click('[data-act="log"]'); await A.settle();
  let cur = A.state().active.exercises[0];
  t('set logged with RIR', cur.sets.length === 1 && cur.sets[0].w === 100 && cur.sets[0].r === 6 && cur.sets[0].rir === 1, cur.sets);
  t('rest timer started (3:00)', !!A.$('#rest') && /^(3:00|2:59)$/.test(A.$('#rest-time').textContent), A.$('#rest-time') && A.$('#rest-time').textContent);
  t('next set prefilled with same weight', A.$('#in-w').value === '100');
  t('rir reset for next set', !A.$('.rir-b.on'));
  A.click('[data-act="rest-add"][data-s="30"]');
  t('+30s works', A.state().active.rest.total === 210);
  A.click('[data-act="rest-skip"]'); t('skip clears rest', !A.state().active.rest && !A.$('#rest'));

  // remove an unlogged set, undo
  A.click(A.$$('[data-act="del-set"]')[3]); await A.settle();
  t('removed planned set', A.state().active.exercises[0].planned === 3);
  A.click('#toast [data-toast="undo"]'); await A.settle();
  t('undo restores set', A.state().active.exercises[0].planned === 4);
  A.click('[data-act="add-set"]'); t('add set', A.state().active.exercises[0].planned === 5);
  A.click(A.$$('[data-act="del-set"]')[4]); t('remove extra set', A.state().active.exercises[0].planned === 4);

  // edit a logged set
  A.click('[data-act="edit-set"][data-i="0"]');
  t('edit mode opens', A.$('.editor .eyebrow').textContent.includes('Edit set 1') && A.$('#in-r').value === '6');
  A.type('#in-r', '7'); A.click('[data-act="log"]'); await A.settle();
  t('edit saved, no extra set', A.state().active.exercises[0].sets.length === 1 && A.state().active.exercises[0].sets[0].r === 7);
  // remove a logged set
  A.click(A.$$('[data-act="del-set"]')[0]);
  t('remove logged set', A.state().active.exercises[0].sets.length === 0 && A.state().active.exercises[0].planned === 3);
  A.click('#toast [data-toast="undo"]');
  t('undo logged-set removal', A.state().active.exercises[0].sets.length === 1);

  // swap with logged sets -> new exercise inserted after
  A.click('[data-act="pick"][data-mode="swap"]');
  t('picker opens with library', A.$$('.pick').length >= 72 && A.text().includes('Same movement'));
  A.type('#pick-q', 'romanian'); t('search filters', A.$$('.pick').length >= 2 && A.$$('.pick').every(b => /Romanian|RDL/i.test(b.textContent)), A.$$('.pick').map(b => b.textContent));
  A.type('#pick-q', '');
  A.click('[data-act="pick-m"][data-m="hamstrings"]'); t('muscle filter', A.$$('.pick').every(b => /Hamstrings/.test(b.textContent)));
  A.click('[data-act="pick-ex"][data-ex="rdl"]'); await A.settle();
  let ex = A.state().active.exercises;
  t('swap after logged sets keeps data & inserts', ex.length === 7 && ex[0].exId === 'trap_bar_deadlift' && ex[0].planned === 1 && ex[1].exId === 'rdl' && A.state().active.cursor === 1, ex.map(e => e.exId + ':' + e.planned));
  t('swapped exercise keeps slot rep range (same pattern)', ex[1].low === 4 && ex[1].high === 6 && ex[1].planned === 3);
  // swap with nothing logged -> replace in place
  A.click('[data-act="pick"][data-mode="swap"]'); A.click('[data-act="pick-ex"][data-ex="good_morning"]');
  ex = A.state().active.exercises;
  t('swap without logs replaces in place', ex.length === 7 && ex[1].exId === 'good_morning');
  // add exercise
  A.click('[data-act="pick"][data-mode="add"]'); A.click('[data-act="pick-ex"][data-ex="standing_calf_raise"]');
  ex = A.state().active.exercises;
  t('add exercise inserts after current', ex.length === 8 && ex[2].exId === 'standing_calf_raise' && A.state().active.cursor === 2 && ex[2].low === 8);
  // remove exercise (two-tap)
  A.click('[data-act="del-ex"]'); t('remove needs confirm', A.state().active.exercises.length === 8);
  A.click('[data-act="del-ex"]'); t('remove exercise', A.state().active.exercises.length === 7);
  A.click('[data-act="goto"][data-i="1"]'); A.click('[data-act="del-ex"]'); A.click('[data-act="del-ex"]');
  t('removed good morning, back to plan', A.state().active.exercises.map(e => e.exId).join() === 'trap_bar_deadlift,incline_db_press,chest_supported_row,bulgarian_split_squat,seated_leg_curl,cable_lateral_raise');
  A.click('[data-act="goto"][data-i="0"]'); A.click('[data-act="add-set"]');
  t('re-add sets to first exercise', A.state().active.exercises[0].planned === 2);

  // info sheet
  A.click('[data-act="info"]');
  t('info sheet: steps, cues, mistakes', A.$$('.steps li').length === 3 && A.$$('.cues li').length >= 4);
  t('info sheet: body map highlights', A.$$('.bodymap .m1').length > 0);
  t('info sheet: video link', /youtube\.com\/results/.test(A.$('a.btn').href));
  A.click('.sheet-bg'); t('sheet closes', !A.$('.sheet'));

  // minimise / resume
  A.click('[data-act="minimise"]'); await A.settle();
  t('minimise shows home + resume banner', !!A.$('.resume') && !!A.$('.nav'));
  t('home start button becomes resume', !A.$('[data-act="start-session"]'));
  A.click('.resume'); t('resume', !!A.$('.wk'));

  // type a draft, then kill the app mid-workout
  A.click('[data-act="goto"][data-i="1"]');
  A.type('#in-w', '26'); A.type('#in-r', '9');
  A.type('#in-w', '26'); // second input event
  A.click('[data-act="log"]'); await A.settle(); // log one set -> rest running
  A.type('#in-w', '28');
  const restEnds = A.state().active.rest.endsAt;
  A.kill(); await A.settle(60);
  t('no errors before kill', A.errors.length === 0, A.errors);

  let B = await boot(dev);
  t('relaunch reopens workout', !!B.$('.wk') && B.state().active);
  t('logged sets survived kill', B.state().active.exercises[0].sets.length === 1 && B.state().active.exercises[1].sets.length === 1);
  t('typed (unlogged) value survived kill', B.$('#in-w').value === '28', B.$('#in-w') && B.$('#in-w').value);
  t('rest timer survived kill', B.state().active.rest && B.state().active.rest.endsAt === restEnds);
  t('cursor survived', B.state().active.cursor === 1);

  // finish early requires confirm
  B.click('[data-act="finish"]'); t('finish early asks to confirm', !!B.state().active);
  // complete everything
  async function completeAll(api, w, r) {
    for (let guard = 0; guard < 60; guard++) {
      const a = api.state().active; if (!a) return;
      const i = a.exercises.findIndex(e => e.sets.length < e.planned); if (i < 0) return;
      if (a.cursor !== i) api.click('[data-act="goto"][data-i="' + i + '"]');
      api.type('#in-w', String(w)); api.type('#in-r', String(r)); api.click('[data-act="rir"][data-v="2"]'); api.click('[data-act="log"]');
    }
  }
  await completeAll(B, 40, 10);
  t('all sets done shows finish', !!B.$('.alldone') && B.$('.alldone').textContent.includes('Finish'));
  B.click('[data-act="finish"]'); await B.settle(80);
  t('summary screen', B.text().includes('Session complete') && /\+\d+ XP/.test(B.text()));
  t('session saved', B.state().sessions.length === 1 && !B.state().active);
  t('first badge unlocked on summary', B.text().includes('First Rep'));
  B.click('[data-act="nav"][data-v="home"]');
  t('home after session: trained today', B.$('.hero-num').textContent.trim() === '0' && B.text().includes('1/18 sessions'));
  t('next up rotates to B', B.text().includes('Squat & Vertical Pull'));

  // second session on day A to test targets + PR
  B.click(B.$$('[data-act="home-day"]')[0]);
  B.click('[data-act="start-session"]'); await B.settle();
  t('target uses history', !!B.$('.coach.add-reps, .coach.load-up, .coach.repeat'), B.$('.coach').className);
  t('last-time line shown', B.text().includes('Last '));
  B.type('#in-w', '110'); B.type('#in-r', '6'); B.click('[data-act="log"]'); await B.settle();
  t('PR detected on set', B.state().active.exercises[0].sets[0].pr === true && /PR/.test(B.toast()), B.toast());
  t('PR tag rendered', !!B.$('.prtag'));
  B.click('[data-act="discard"]'); B.click('[data-act="discard"]'); await B.settle();
  t('discard needs confirm then clears', !B.state().active && B.state().sessions.length === 1);

  // progress page
  B.click('[data-act="nav"][data-v="progress"]'); await B.settle();
  t('progress: level card', !!B.$('.lvl-badge'));
  t('progress: chart area', !!B.$('.chart, .chart-empty'));
  t('progress: volume bars for 10 muscles', B.$$('.vol-row').length === 10);
  t('progress: heatmap 84 cells', B.$$('.heat rect').length === 84);
  t('progress: 16 badges', B.$$('.badge').length === 16 && B.$$('.badge.on').length >= 1);
  t('progress: history row', B.$$('.hist').length === 1);
  B.click('.hist'); t('session detail sheet', B.text().includes('Delete session'));
  B.click('.sheet-bg');
  const sel = B.$('select[data-act-change="chart-ex"]');
  sel.value = 'incline_db_press'; sel.dispatchEvent(new B.w.Event('change', { bubbles: true }));
  t('lift selector changes chart', B.ui.chartEx === 'incline_db_press');

  // programs + builder
  B.click('[data-act="nav"][data-v="programs"]');
  t('programs list', B.$$('.prog').length === 3 && !!B.$('.prog.active'));
  B.click('[data-act="open-program"][data-id="block-1"]');
  t('program detail shows evidence notes', B.$$('.notes li').length === 3 && B.text().includes('Back Squat'));
  B.click('[data-act="dup-program"]');
  t('builder opened from duplicate', B.ui.view === 'builder' && B.$$('.slot').length === 18);
  B.type('input[data-b="name"]', 'Luka Custom');
  B.click('[data-act="b-del"][data-d="0"][data-s="5"]');
  t('builder remove slot', B.ui.builder.days[0].slots.length === 5);
  B.click('[data-act="b-move"][data-d="0"][data-s="1"][data-dir="-1"]');
  t('builder reorder', B.ui.builder.days[0].slots[0].exId === 'rdl');
  B.click('[data-act="pick"][data-mode="builder"][data-d="0"]'); B.click('[data-act="pick-ex"][data-ex="hip_thrust"]');
  t('builder add from library', B.ui.builder.days[0].slots[5].exId === 'hip_thrust');
  B.type('input[data-b="slot"][data-d="0"][data-s="5"][data-k="low"]', '20'); B.click('[data-act="b-save"]');
  t('builder validates min>max', /Check/.test(B.toast()) && B.ui.view === 'builder');
  B.type('input[data-b="slot"][data-d="0"][data-s="5"][data-k="low"]', '8');
  B.click('[data-act="b-add-day"]'); B.click('[data-act="b-save"]');
  t('builder requires exercises on every day', /at least one/.test(B.toast()));
  B.confirm('[data-act="b-del-day"][data-d="3"]');
  B.click('[data-act="b-save"]'); await B.settle();
  const cp = B.state().customPrograms;
  t('custom program saved', cp.length === 1 && cp[0].name === 'Luka Custom' && cp[0].days.length === 3 && B.ui.view === 'program');
  B.click('[data-act="start-run"]'); t('switching programs needs confirm', B.state().runs.length === 1);
  B.click('[data-act="start-run"]'); await B.settle();
  t('custom program now active', B.state().runs.length === 2 && B.state().runs[0].endedAt && B.text().includes('Luka Custom'));
  B.click('[data-act="nav"][data-v="programs"]'); B.click('[data-act="open-program"][data-id="' + cp[0].id + '"]');
  B.click('[data-act="edit-program"]'); B.type('input[data-b="name"]', 'Luka Custom v2'); B.click('[data-act="b-save"]');
  t('edit custom program in place', B.state().customPrograms.length === 1 && B.state().customPrograms[0].name === 'Luka Custom v2');
  B.confirm('[data-act="del-program"]'); await B.settle();
  t('delete custom program ends its run', B.state().customPrograms.length === 0 && !B.state().activeRunId);
  t('history kept after program delete', B.state().sessions.length === 1);

  // backup: export captures full state
  B.click('[data-act="nav"][data-v="more"]');
  let captured = null; B.w.Blob = function (parts) { captured = parts[0]; };
  B.click('[data-act="export"]'); await B.settle();
  const bk = JSON.parse(captured);
  t('export contains state', bk.format === 3 && bk.state.sessions.length === 1);
  t('last backup recorded', !!B.state().lastBackupAt);
  // import v2 backup -> merged
  const v2 = JSON.stringify({ app: 'Block II Trainer', v: 1, state: { history: [{ sessionId: 'A', date: Date.now() - 9e8, entries: { a1: [{ weight: 95, reps: 5, rir: 1 }] } }, { sessionId: 'B', date: Date.now() - 8e8, entries: { b1: [{ weight: 70, reps: 6 }] } }] } });
  function importText(api, txt) {
    api.w.FileReader = function () { this.readAsText = () => { this.result = txt; this.onload(); }; };
    const inp = api.$('input[data-act-change="import"]'); Object.defineProperty(inp, 'files', { value: [{}], configurable: true });
    inp.dispatchEvent(new api.w.Event('change', { bubbles: true }));
  }
  importText(B, v2); await B.settle(150);
  t('v2 import merges sessions', B.state().sessions.length === 3, B.state().sessions.length);
  t('v2 import activates Block II run', !!B.state().activeRunId);
  importText(B, v2); await B.settle(150);
  t('re-import does not duplicate', B.state().sessions.length === 3);
  importText(B, JSON.stringify(bk)); await B.settle(150);
  t('v3 import merges without dupes', B.state().sessions.length === 3);
  importText(B, 'garbage{'); await B.settle(80);
  t('junk import rejected', /not a valid/.test(B.toast()) && B.state().sessions.length === 3);

  // snapshots
  B.click('[data-act="snaps"]'); await B.settle(120);
  t('snapshots listed', B.$$('[data-act="snap-restore"]').length >= 2);
  // delete a session then restore snapshot
  B.click('[data-act="nav"][data-v="progress"]'); B.click('.hist'); B.confirm('[data-act="del-sess"]'); await B.settle(150);
  t('session deleted', B.state().sessions.length === 2);
  B.click('[data-act="nav"][data-v="more"]'); B.click('[data-act="snaps"]'); await B.settle(120);
  const rb = B.$$('[data-act="snap-restore"]')[0]; B.click(rb); B.click(rb); await B.settle(200);
  t('snapshot restore brings it back', B.state().sessions.length === 3, B.state().sessions.length);

  // settings
  B.type('#set-bw', '82'); await B.settle(400);
  t('bodyweight saved', B.state().settings.bodyweight === 82);
  t('no errors through whole run', B.errors.length === 0, B.errors);

  // persistence of everything after relaunch
  B.kill(); await B.settle(80);
  const C = await boot(dev);
  t('relaunch keeps sessions, settings, programs', C.state().sessions.length === 3 && C.state().settings.bodyweight === 82);
  t('relaunch no errors', C.errors.length === 0, C.errors);

  // deload week & completion with a seeded run
  const dev2 = device(); let D = await boot(dev2);
  D.click(D.$$('[data-act="start-run"][data-id="block-2"]')[0]); await D.settle();
  const run = D.state().runs[0];
  const DAY = 864e5, base = Date.now() - 40 * DAY;
  for (let i = 0; i < 15; i++) D.state().sessions.push({ id: 'x' + i, runId: run.id, programId: 'block-2', dayId: 'ABC'[i % 3], dayName: 'D', startedAt: base + i * 2 * DAY, finishedAt: base + i * 2 * DAY + 3e6, exercises: [{ exId: 'front_squat', low: 5, high: 7, inc: 5, planned: 1, sets: [{ w: 80 + i, r: 6 }] }] });
  D.w.__app.render();
  t('deload week chip on home', D.text().includes('Deload week') && D.text().includes('Week 6 of 6'));
  D.click('[data-act="start-session"]');
  t('deload session flagged with fewer sets', D.state().active.deload && D.state().active.exercises[0].planned === 2, D.state().active.exercises.map(e => e.planned));
  t('deload coach message', /Deload week/.test(D.$('.coach-why').textContent));
  D.confirm('[data-act="discard"]');
  for (let i = 15; i < 18; i++) D.state().sessions.push({ id: 'x' + i, runId: run.id, programId: 'block-2', dayId: 'ABC'[i % 3], dayName: 'D', startedAt: base + i * 2 * DAY, finishedAt: base + i * 2 * DAY + 3e6, deload: true, exercises: [{ exId: 'front_squat', low: 5, high: 7, inc: 5, planned: 1, sets: [{ w: 80, r: 6 }] }] });
  D.w.__app.render();
  t('program complete card', D.text().includes('Program complete') && D.text().includes('Choose next program'));
  D.click('[data-act="nav"][data-v="progress"]');
  t('progress with data renders chart line', !!D.$('.chart .line'));
  t('Block Complete badge earned', D.$$('.badge.on').some(b => b.textContent.includes('Block Complete')));
  t('deload points hollow in chart', D.$$('.chart circle.dl').length >= 1);
  t('no errors seeded run', D.errors.length === 0, D.errors);

  done('ui');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
