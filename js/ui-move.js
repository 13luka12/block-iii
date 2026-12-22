/* Cardio and steps. Weekly aerobic minutes against the WHO range (150 moderate, vigorous counts double) and
   average daily steps. Garmin fills both in the Android app; cardio can also be typed in. */
(function () {
  'use strict';
  const X = window.B3EXT, N = window.Nutrition, E = window.Engine;
  const B = () => window.B3, S = () => B().state, ui = () => B().ui;
  const today = () => N.dayKey(Date.now());
  const goals = () => Object.assign({ cardio: 150, steps: 7000 }, S().move || {});
  const TYPES = ['Walk', 'Run', 'Ride', 'Swimming', 'Rowing', 'Other'];
  const bar = (v, t) => '<i class="mbar p"><b style="width:' + Math.min(100, Math.round(v / t * 100)) + '%"></b></i>';
  function card() {
    const st = S(), b = B(), g = goals(), from = N.dayKey(E.weekStart(Date.now())), t = today();
    const min = N.cardioMin(st, from, t), list = N.cardioIn(st, from, t);
    const sd = N.live(st.daily, st.deleted).filter(d => d.steps > 0 && d.day < t && d.day >= N.addDays(t, -7));
    const av = sd.length ? Math.round(sd.reduce((x, d) => x + d.steps, 0) / sd.length) : null;
    return '<section class="card move"><div class="row-between"><div class="eyebrow">Movement</div><button class="link" data-act="move-goals">Goals</button></div>' +
      '<div class="mv"><span><b class="num">' + min + '</b> of ' + g.cardio + ' cardio minutes this week</span>' + bar(min, g.cardio) + '</div>' +
      (av != null ? '<div class="mv"><span><b class="num">' + av.toLocaleString('en-AU') + '</b> steps a day, goal ' + g.steps.toLocaleString('en-AU') + '</span>' + bar(av, g.steps) + '<small class="muted">Goal reached on ' + sd.filter(d => d.steps >= g.steps).length + ' of the last ' + sd.length + ' days</small></div>' : '') +
      list.slice().sort((a, c) => (a.day < c.day ? 1 : -1)).map(x => '<div class="li"><span>' + b.esc(x.name) + (x.vig ? ' (vigorous)' : '') + '<br><small class="muted">' + b.fmtDate(N.keyDate(x.day)) + (x.src === 'hc' ? ', from Garmin' : '') + '</small></span><span class="num">' + x.min + ' min <button class="icon-btn sm danger" data-act="cardio-del" data-id="' + b.esc(x.id) + '" data-confirm="Delete?" aria-label="Delete">' + b.ICON.x + '</button></span></div>').join('') +
      '<button class="btn ghost" data-act="cardio-open">Log cardio</button></section>';
  }
  X.homeCards.push(card);
  X.sheets.cardio = () => {
    const d = ui().cd, chip = (k, v, l) => '<button class="chipb ' + (d[k] === v ? 'on' : '') + '" data-act="cardio-set" data-k="' + k + '" data-v="' + v + '">' + l + '</button>';
    return '<div class="eyebrow">Cardio</div><h2>Log cardio</h2><div class="chips wrap">' + TYPES.map(x => chip('name', x, x)).join('') + '</div>' +
      '<div class="gform"><label class="field"><span class="small muted">Minutes</span><input id="cd-min" type="text" inputmode="numeric" autocomplete="off" value="' + B().esc(d.min) + '"></label>' +
      '<label class="field"><span class="small muted">Day</span><input id="cd-day" type="date" max="' + today() + '" value="' + d.day + '"></label></div>' +
      '<div class="eyebrow pad">Effort</div><div class="chips">' + chip('eff', 'mod', 'Moderate') + chip('eff', 'vig', 'Vigorous') + '</div>' +
      '<p class="muted small">Moderate: you can talk but not sing. Vigorous: only a few words at a time, and each minute counts as two.</p><button class="btn big" data-act="cardio-save">Save</button>';
  };
  X.sheets['move-goals'] = () => {
    const g = goals(), row = (k, vs, u) => '<div class="chips wrap">' + vs.map(v => '<button class="chipb ' + (g[k] === v ? 'on' : '') + '" data-act="move-set" data-k="' + k + '" data-v="' + v + '">' + v.toLocaleString('en-AU') + u + '</button>').join('') + '</div>';
    return '<div class="eyebrow">Movement goals</div><h2>Weekly targets</h2><div class="eyebrow pad">Cardio per week</div>' + row('cardio', [60, 90, 120, 150, 200, 300], ' min') +
      '<p class="muted small">WHO recommends 150–300 moderate minutes, or half that if vigorous. If you\'re well under, start lower and step up.</p>' +
      '<div class="eyebrow pad">Steps per day</div>' + row('steps', [5000, 6000, 7000, 8000, 10000], '') +
      '<p class="muted small">About 7,000 a day is where much of the benefit showed up in a 2025 review of observational studies. Cardio didn\'t reduce muscle or strength gains in a 2022 meta-analysis; do hard cardio after weights or on another day to keep your legs fresh.</p>' +
      '<button class="btn big" data-act="close-sheet">Done</button>';
  };
  Object.assign(X.actions, {
    'move-goals': () => B().sheet('move-goals'),
    'move-set': ds => { S().move = Object.assign(goals(), { [ds.k]: +ds.v, updatedAt: Date.now() }); B().save(); B().render(); },
    'cardio-open': () => { ui().cd = { name: 'Walk', min: '', day: today(), eff: 'mod' }; B().sheet('cardio'); },
    'cardio-set': ds => { const d = ui().cd; d[ds.k] = ds.v; if (ds.k === 'name') d.eff = ds.v === 'Run' ? 'vig' : 'mod'; B().render(); },
    'cardio-save': () => {
      const d = ui().cd, min = parseInt(d.min, 10);
      if (!(min > 0 && min <= 600)) return B().toast('Enter the minutes');
      if (!/^\d{4}-\d\d-\d\d$/.test(d.day) || d.day > today()) return B().toast('Pick a day up to today');
      // Typing in something the watch also recorded replaces the watch's copy.
      N.live(S().cardio, S().deleted).filter(x => x.src === 'hc' && x.day === d.day && x.name === d.name).forEach(x => S().deleted.push(x.id));
      S().cardio.push({ id: 'cd-' + B().uid(), at: Date.now(), updatedAt: Date.now(), day: d.day, name: d.name, min, vig: d.eff === 'vig' });
      B().save(); B().closeSheet(); B().toast('Cardio saved');
    },
    'cardio-del': ds => { S().deleted.push(ds.id); B().save(); B().render(); }
  });
  X.inputs.push(t => { if (t.id === 'cd-min' && ui().cd) { ui().cd.min = t.value; return true; } return false; });
  X.changes.push(t => { if (t.id === 'cd-day' && ui().cd) { ui().cd.day = t.value; return true; } return false; });
  window.B3Move = {
    checkinLine: w => '<div class="li"><span>Cardio (goal ' + goals().cardio + ' min)</span><b class="num">' + w.cardio + ' min</b></div>',
    reviewLine: w => 'Cardio: ' + w.cardio + ' min in 7 days (vigorous counted double), goal ' + goals().cardio + '. Step goal: ' + goals().steps + ' a day.'
  };
})();
