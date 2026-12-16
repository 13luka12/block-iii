// Produces a realistic 10-session state for visual testing.
const { device, boot } = require('./dom');
const DAY = 864e5;
(async () => {
  const dev = device(); const start = Date.now() - 24 * DAY;
  let A = await boot(dev, { now: start });
  A.click(A.$$('[data-act="start-run"][data-id="block-2"]')[0]); await A.settle();
  const W = { trap_bar_deadlift: 120, incline_db_press: 24, chest_supported_row: 50, bulgarian_split_squat: 16, seated_leg_curl: 35, cable_lateral_raise: 6, front_squat: 70, weighted_chin_up: 0, close_grip_bench: 60, leg_press: 140, overhead_cable_ext: 20, incline_db_curl: 10, ohp: 45, paused_bench: 70, rdl: 90, lat_pulldown: 55, back_extension_45: 0, face_pull: 12 };
  for (let s = 0; s < 10; s++) {
    A = await boot(dev, { now: start + s * 2.3 * DAY });
    A.click('[data-act="start-session"]'); await A.settle(10);
    for (let g = 0; g < 40; g++) {
      const a = A.state().active; const i = a.exercises.findIndex(e => e.sets.length < e.planned); if (i < 0) break;
      if (a.cursor !== i) A.click('[data-act="goto"][data-i="' + i + '"]');
      const tg = a.exercises[i].target; const w = tg.weight == null ? W[a.exercises[i].exId] : tg.weight;
      A.type('#in-w', String(w)); A.type('#in-r', String((s + g) % 5 ? tg.reps : tg.reps - 1)); A.click('[data-act="rir"][data-v="' + (g % 3 ? 1 : 2) + '"]'); A.click('[data-act="log"]');
    }
    A.click('[data-act="finish"]'); await A.settle(40); A.kill();
  }
  require('fs').writeFileSync('/tmp/seed.json', dev.ls.getItem('b3:state'));
  console.log('seed written', JSON.parse(dev.ls.getItem('b3:state')).data.sessions.length, 'sessions');
  process.exit(0);
})();
