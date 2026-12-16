// Runs a whole 6-week Block II through the real UI: a lifter who follows the coach,
// misses a rep on ~25% of sets, and relaunches the app between every session.
const { t, done } = require('./h');
const { device, boot } = require('./dom');
const DAY = 864e5;
(async () => {
  const dev = device();
  let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const start = Date.now() - 45 * DAY;
  const START_W = { trap_bar_deadlift: 120, incline_db_press: 24, chest_supported_row: 50, bulgarian_split_squat: 16, seated_leg_curl: 35, cable_lateral_raise: 6,
    front_squat: 70, weighted_chin_up: 0, close_grip_bench: 60, leg_press: 140, overhead_cable_ext: 20, incline_db_curl: 10,
    ohp: 45, paused_bench: 70, rdl: 90, lat_pulldown: 55, back_extension_45: 0, face_pull: 12 };
  const track = {}; let errors = [];
  let A = await boot(dev, { now: start });
  A.click(A.$$('[data-act="start-run"][data-id="block-2"]')[0]); await A.settle();
  for (let s = 0; s < 18; s++) {
    A = await boot(dev, { now: start + s * 2.3 * DAY });
    A.click('[data-act="start-session"]'); await A.settle(20);
    for (let guard = 0; guard < 40; guard++) {
      const a = A.state().active; const i = a.exercises.findIndex(e => e.sets.length < e.planned); if (i < 0) break;
      if (a.cursor !== i) A.click('[data-act="goto"][data-i="' + i + '"]');
      const ex = a.exercises[i], tg = ex.target;
      const w = tg.weight == null ? START_W[ex.exId] : tg.weight;
      const r = rnd() < 0.75 ? tg.reps : Math.max(1, tg.reps - 1);
      A.type('#in-w', String(w)); A.type('#in-r', String(r)); A.click('[data-act="rir"][data-v="' + (rnd() < 0.7 ? 1 : 2) + '"]'); A.click('[data-act="log"]');
      (track[ex.exId] = track[ex.exId] || []).push(w);
    }
    A.click('[data-act="finish"]'); await A.settle(60);
    errors = errors.concat(A.errors);
    A.kill(); await A.settle(30);
  }
  A = await boot(dev, { now: start + 18 * 2.3 * DAY });
  const st = A.state();
  t('18 sessions stored after 18 relaunches', st.sessions.length === 18, st.sessions.length);
  t('program shows complete', A.text().includes('Program complete'));
  t('deload sessions in final week', st.sessions.filter(s => s.deload).length === 3, st.sessions.map(s => s.deload ? 'D' : '.').join(''));
  t('deload sessions had fewer sets', st.sessions.filter(s => s.deload).every(s => s.exercises[0].sets.length === 2));
  const firstLast = Object.keys(track).map(k => [k, track[k][0], track[k][track[k].length - 1]]);
  const back = firstLast.filter(x => x[2] < x[1]);
  t('no lift went backwards over the block', back.length === 0, back);
  t('main lifts progressed', ['trap_bar_deadlift', 'front_squat', 'ohp'].every(k => track[k][track[k].length - 1] > track[k][0]));
  t('no runtime errors across 18 sessions', errors.length === 0, errors.slice(0, 3));
  A.click('[data-act="nav"][data-v="progress"]');
  t('progress page renders after full block', !!A.$('.chart .line') && A.$$('.badge.on').length >= 3);
  console.log('  first → last working weight:');
  firstLast.forEach(([k, a, b]) => console.log('   ', k.padEnd(24), a + ' → ' + b));
  console.log('  level:', A.$('.lvl-badge').textContent, A.$('.lvl h2').textContent, '| badges:', A.$$('.badge.on').map(b => b.querySelector('b').textContent).join(', '));
  done('sim');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
