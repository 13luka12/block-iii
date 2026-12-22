/* Recomp scorecard. At maintenance the scale should barely move, so progress is read from three signals
   together: weight trend (flat), waist (down or steady) and strength across your lifts (up). */
(function () {
  'use strict';
  const X = window.B3EXT, N = window.Nutrition, E = window.Engine, EX = window.EX;
  const B = () => window.B3, S = () => B().state, DAY = 864e5, WIN = 56;
  // Waist can be logged on its own or with a weigh-in: one value per day, oldest first.
  function waists(st) {
    const by = {};
    N.live(st.weighIns, st.deleted).forEach(w => { if (w.waist > 30) by[N.dayKey(w.at)] = w.waist; });
    N.live(st.waists, st.deleted).forEach(w => { by[w.day] = w.cm; });
    return Object.keys(by).sort().map(day => ({ day, cm: by[day] }));
  }
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  // Median change in estimated 1RM over 8 weeks, for lifts done at least 3 times. Bodyweight and band lifts
  // are left out: their logged load isn't the whole load.
  function strength(st, now) {
    const ids = {}, out = [];
    E.finished(N.live(st.sessions, st.deleted)).filter(s => s.finishedAt > now - WIN * DAY).forEach(s => s.exercises.forEach(e => { ids[e.exId] = 1; }));
    Object.keys(ids).forEach(id => {
      const d = EX[id]; if (!d || d.added || d.band || d.equip === 'bodyweight') return;
      const v = E.exposures(st.sessions, id).filter(x => !x.deload && x.at > now - WIN * DAY).map(x => E.summarise(x.sets).bestE1rm).filter(x => x > 0);
      if (v.length < 3) return;
      const k = v.length >= 4 ? 2 : 1;
      out.push((avg(v.slice(-k)) / avg(v.slice(0, k)) - 1) * 100);
    });
    if (out.length < 3) return { lifts: out.length, pct: null };
    out.sort((a, b) => a - b);
    const m = out.length >> 1, med = out.length % 2 ? out[m] : (out[m - 1] + out[m]) / 2;
    return { lifts: out.length, pct: Math.round(med * 10) / 10 };
  }
  function score(st, now) {
    const w = E.weightRate(E.dailyWeights(N.live(st.weighIns, st.deleted)), now, 28);
    const ws = waists(st).filter(x => N.daysBetween(x.day, N.dayKey(now)) <= WIN), s = strength(st, now);
    const span = ws.length > 1 ? N.daysBetween(ws[0].day, ws[ws.length - 1].day) : 0;
    const waist = span >= 14 ? Math.round((ws[ws.length - 1].cm - ws[0].cm) * 10) / 10 : null;
    const rate = w ? w.kgPerWeek : null, pct = w ? w.pctPerWeek : null, up = s.pct != null && s.pct >= 2.5;
    let level = 'info', title = 'Still collecting data', text;
    const need = [];
    if (rate == null) need.push('4 weigh-ins over 10+ days');
    if (waist == null) need.push(ws.length ? 'another waist measurement 2+ weeks after the first' : 'a waist measurement');
    if (s.pct == null) need.push('3 lifts done 3+ times');
    if (need.length) text = 'Needs ' + need.join(', ') + '.';
    else if (pct < -0.5) { level = 'warn'; title = 'Losing weight too fast for a recomp'; text = 'Eat closer to maintenance: a deficit makes it harder to add muscle.'; }
    else if (waist >= 1 && pct > 0.1) { level = 'warn'; title = 'Drifting into a surplus'; text = 'Weight and waist are both rising. Check for unlogged snacks and drinks, or trim about 150 kcal a day.'; }
    else if (up && waist <= -1) { level = 'good'; title = 'Recomp is working'; text = 'Stronger with a smaller waist, at a steady weight. Change nothing.'; }
    else if (up) { level = 'good'; title = 'On track'; text = 'Strength is climbing with no clear change at the waist. Recomp is slow, so give it another month.'; }
    else if (waist <= -1) { level = 'good'; title = 'Waist down, strength holding'; text = 'Probably losing fat. To push strength up, get your last sets within 1–2 reps of failure and hit your protein.'; }
    else { level = 'warn'; title = 'Not much change yet'; text = 'Check the basics in order: sessions done each week, effort on the last sets, protein, then sleep.'; }
    return { rate, pct, waist, waistNow: ws.length ? ws[ws.length - 1].cm : null, strength: s.pct, lifts: s.lifts, level, title, text, ready: !need.length };
  }
  const sg = v => (v > 0 ? '+' : '') + B().num(v);
  function card() {
    if (N.goalOf(S()) !== 'recomp') return '';
    const b = B(), r = score(S(), Date.now()), v = (x, u) => (x == null ? '—' : sg(x) + u);
    return '<section class="card"><div class="row-between"><div class="eyebrow">Recomp scorecard · last 8 weeks</div><button class="link" data-act="waist-open">Log waist</button></div>' +
      '<div class="stats3">' + b.stat(v(r.rate, ''), 'Weight kg/week') + b.stat(v(r.waist, ''), 'Waist cm', r.waist <= -1 ? 'go' : r.waist >= 1 ? 'warn' : '') + b.stat(v(r.strength, '%'), 'Strength', r.strength >= 2.5 ? 'go' : '') + '</div>' +
      '<div class="insight ' + r.level + '"><b>' + b.esc(r.title) + '</b><p>' + b.esc(r.text) + '</p></div>' +
      '<p class="muted small">Weight uses the last 4 weeks. Waist changes under 1 cm are within measuring error. Strength is the middle change in estimated 1RM across lifts you\'ve done at least 3 times.</p></section>';
  }
  function due() {
    const st = S();
    if (N.goalOf(st) !== 'recomp' || !(st.weighIns.length || st.sessions.length) || Date.now() < (st.settings.waistSnooze || 0)) return false;
    const w = waists(st), l = w[w.length - 1];
    return !l || N.daysBetween(l.day, N.dayKey(Date.now())) >= 14;
  }
  X.homeCards.push(() => (!due() ? '' : '<section class="card"><b>Measure your waist</b><p class="muted small">Once a fortnight. On a recomp it shows fat loss that the scale can\'t.</p>' +
    '<div class="btn-row"><button class="btn" data-act="waist-open">Log waist</button><button class="btn ghost" data-act="waist-later">Not this week</button></div></section>'));
  X.sheets.waist = () => {
    const w = waists(S()), l = w[w.length - 1];
    return '<div class="eyebrow">Waist</div><h2>Log your waist</h2><p class="muted small">Tape level with your navel, standing relaxed, after a normal breath out. Morning before food is most consistent. Measure twice and use the average.</p>' +
      '<label class="field"><span class="small muted">Waist cm' + (l ? ' · last ' + B().num(l.cm) + ' on ' + B().fmtShort(N.keyDate(l.day)) : '') + '</span><input id="waist-cm" type="text" inputmode="decimal" autocomplete="off"></label>' +
      '<button class="btn big" data-act="waist-save">Save</button>';
  };
  X.actions['waist-open'] = () => B().sheet('waist');
  X.actions['waist-later'] = () => { S().settings.waistSnooze = Date.now() + 7 * DAY; B().save(); B().render(); };
  X.actions['waist-save'] = () => {
    const cm = parseFloat(String((document.getElementById('waist-cm') || {}).value).replace(',', '.'));
    if (!(cm > 30 && cm < 250)) return B().toast('Enter your waist in cm');
    const day = N.dayKey(Date.now()), ex = N.live(S().waists, S().deleted).find(x => x.day === day);
    if (ex) { ex.cm = cm; ex.updatedAt = Date.now(); } else S().waists.push({ id: 'wa-' + B().uid(), day, cm, updatedAt: Date.now() });
    B().save(); B().closeSheet(); B().toast('Waist saved: ' + B().num(cm) + ' cm');
  };
  const checkinLine = () => { if (N.goalOf(S()) !== 'recomp') return ''; const r = score(S(), Date.now()); return '<div class="insight ' + r.level + '"><b>Recomp: ' + B().esc(r.title.charAt(0).toLowerCase() + r.title.slice(1)) + '</b><p>' + B().esc(r.text) + '</p></div>'; };
  const reviewLine = () => { const r = score(S(), Date.now()); return 'Recomp signals over 8 weeks: waist ' + (r.waist == null ? 'not enough data' : sg(r.waist) + ' cm') + ', strength ' + (r.strength == null ? 'not enough data' : sg(r.strength) + '% (median est. 1RM, ' + r.lifts + ' lifts)') + '.'; };
  window.B3Recomp = { card, score, waists, strength, checkinLine, reviewLine };
})();
