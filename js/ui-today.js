/* Today: plan (days, time, place), sleep, creatine, steps, weekly check-in and the "Review with Claude" summary.
   Behaviour-change techniques with the best evidence in exercise apps are goals + self-monitoring, and
   implementation intentions (a set when and where). This module is those, kept to a few taps a day. */
(function () {
  'use strict';
  const X = window.B3EXT, N = window.Nutrition, E = window.Engine, EX = window.EX, MUSCLES = window.MUSCLES;
  const B = () => window.B3;
  const S = () => B().state;
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const ICS_DAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const today = () => N.dayKey(Date.now());
  const live = k => N.live(S()[k], S().deleted);
  const touch = o => { o.updatedAt = Date.now(); return o; };
  const BARRIERS = [
    ['none', 'Nothing'], ['time', 'Time'], ['energy', 'Energy'], ['sleep', 'Sleep'], ['motivation', 'Motivation'],
    ['sick', 'Sick or sore'], ['travel', 'Away'], ['food', 'Food']
  ];
  const FIX = {
    time: 'Short on time: use a Quick workout (about 40 minutes at home), or do only the first three exercises of the day. Two-thirds of a session still keeps the week on track.',
    energy: 'Low energy: keep the session but stop sets at 2–3 reps in reserve instead of 0–1. Showing up matters more than any one session.',
    sleep: 'Sleep: a fixed wake time, even on days off, is the most reliable first step. Five nights of 4 hours lowered muscle protein synthesis in a lab study.',
    motivation: 'Motivation: link training to a fixed cue (after work, before dinner) and set the session in your calendar. A set when and where beats waiting to feel like it.',
    sick: 'Sick or sore: train around a niggle with pain-free exercises, and skip the session when you have a fever. Come back at the same loads with one fewer set.',
    travel: 'Away: the Home or Bodyweight quick templates need only a bar or floor.',
    food: 'Food: hit protein first. The rest of the targets can be loose for a week without costing muscle. For sugar, drinks are the easiest win: one can of soft drink has around 40 g.'
  };

  // ---------------------------------------------------------- home card
  function plan() { return S().plan || null; }
  function todayPlanned() {
    const p = plan();
    return p && Array.isArray(p.days) && p.days.indexOf(new Date().getDay()) > -1;
  }
  function sleepFor(day) { return live('sleep').filter(x => x.day === day).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null; }
  function dailyFor(day) { return live('daily').find(x => x.day === day) || null; }
  function habitOn(key, day) { return live('habitLog').some(x => x.key === key && x.day === day); }
  const bar = (v, t, cls) => '<i class="mbar ' + (cls || '') + '"><b style="width:' + (t > 0 ? Math.min(100, Math.round(v / t * 100)) : 0) + '%"></b></i>';

  function todayCard() {
    const st = S(), b = B(), k = today();
    const p = plan();
    let h = '<section class="card today"><div class="row-between"><div class="eyebrow">Today</div><button class="link" data-act="plan-open">' + (p ? 'Plan' : 'Set your plan') + '</button></div>';
    if (p && p.days && p.days.length) {
      const on = todayPlanned();
      h += '<div class="li"><span>' + (on ? '<b>Training day</b>' + (p.time ? ' · ' + b.esc(p.time) : '') + (p.place ? ' · ' + b.esc(p.place) : '') : 'Rest day') + '</span>' +
        (on && !st.active ? '<span class="chip go">Planned</span>' : '') + '</div>';
    }
    // nutrition snapshot
    const tg = N.targets(st, Date.now()), t = N.dayTotals(live('foodLog'), k);
    if (tg.ready) {
      h += '<button class="tile-btn" data-act="nav" data-v="food"><span class="tl"><b class="num">' + t.kcal + '</b> / ' + tg.kcal + ' kcal</span>' + bar(t.kcal, tg.kcal) +
        '<span class="tl"><b class="num">' + Math.round(t.p) + '</b> / ' + tg.p + ' g protein</span>' + bar(t.p, tg.p, 'p') +
        '<span class="tl"><b class="num">' + Math.round(t.fsug || 0) + '</b> / ' + tg.sugar + ' g added sugar limit</span>' + bar(t.fsug || 0, tg.sugar, 'sug' + ((t.fsug || 0) > tg.sugar ? ' over' : '')) + '</button>';
      h += submitRows(k);
    } else {
      h += '<button class="tile-btn" data-act="nav" data-v="food"><span class="tl">Set your food targets</span><span class="muted small">Takes 30 seconds</span></button>';
    }
    // sleep
    const sl = sleepFor(k);
    h += '<div class="li"><span>Sleep last night</span>' + (sl ? '<button class="link" data-act="sleep-open"><b class="num">' + b.num(sl.hours) + ' h</b>' + (sl.src === 'hc' ? ' · Garmin' : '') + '</button>'
      : '<span class="qrow">' + [6, 7, 8].map(hh => '<button class="btn-sm ghost" data-act="sleep-quick" data-h="' + hh + '">' + hh + 'h</button>').join('') + '<button class="btn-sm ghost" data-act="sleep-open">…</button></span>') + '</div>';
    const dl = dailyFor(k);
    if (dl && dl.steps != null) h += '<div class="li"><span>Steps today</span><b class="num">' + dl.steps.toLocaleString('en-AU') + '</b></div>';
    // creatine
    if (st.habits && st.habits.creatine) {
      const on = habitOn('creatine', k);
      h += '<div class="li"><span>Creatine 3–5 g</span><button class="tick ' + (on ? 'on' : '') + '" data-act="habit" data-k="creatine" aria-pressed="' + on + '">' + (on ? '✓ Done' : 'Tick') + '</button></div>';
    }
    // weekly check-in
    if (checkinDue()) h += '<button class="btn" data-act="nav" data-v="checkin">Weekly check-in · 2 minutes</button>';
    return h + '</section>';
  }
  // Food waiting to be submitted: earlier days any time, today from the reminder time on.
  function submitRows(k) {
    const st = S(), b = B(), rm = st.settings.foodReminder || {}, [hh, mm] = (rm.time || '20:30').split(':').map(Number), now = new Date();
    const rows = N.pendingDays(st, Date.now(), 7).slice(0, 3).map(d => [d.day, b.fmtDate(N.keyDate(d.day)), d.state]);
    const s = N.dayStatus(st, k).state;
    if ((s === 'draft' || s === 'changed') && now.getHours() * 60 + now.getMinutes() >= hh * 60 + mm) rows.unshift([k, 'today', s]);
    return rows.map(r => '<div class="li"><span>Food for ' + r[1] + '<br><small class="muted">' + (r[2] === 'changed' ? 'Changes not submitted' : 'Not submitted') + '</small></span><button class="btn-sm" data-act="food-goto" data-day="' + r[0] + '">Review</button></div>').join('');
  }
  function checkinDue() {
    const p = plan();
    const dow = p && p.checkinDow != null ? p.checkinDow : 0;
    const now = new Date();
    if (now.getDay() !== dow && !(now.getDay() === (dow + 1) % 7)) return false;
    const last = live('checkins').reduce((t, c) => Math.max(t, c.at || 0), 0);
    return Date.now() - last > 4 * 864e5;
  }

  // ---------------------------------------------------------- plan sheet
  function planSheet() {
    const b = B(), p = ui().planDraft || (ui().planDraft = Object.assign({ days: [1, 3, 5], time: '07:00', place: '', checkinDow: 0 }, b.clone(plan() || {})));
    const sentence = p.days.length ? 'When it\'s ' + p.days.slice().sort().map(d => DOW[d]).join(', ') + ' at ' + (p.time || '…') + ', I go to ' + (p.place || 'the gym') + ' and start the next session.' : '';
    return '<div class="eyebrow">Your plan</div><h2>When and where</h2>' +
      '<p class="muted small">A fixed day, time and place (an "implementation intention") makes it more likely you actually go. It modestly increased physical activity in a meta-analysis of trials.</p>' +
      '<div class="eyebrow pad">Training days</div><div class="chips wrap">' + DOW.map((d, i) => '<button class="chipb ' + (p.days.indexOf(i) > -1 ? 'on' : '') + '" data-act="plan-day" data-d="' + i + '">' + d + '</button>').join('') + '</div>' +
      '<div class="gform"><label class="field"><span class="small muted">Time</span><input id="plan-time" type="time" value="' + b.esc(p.time || '') + '"></label>' +
      '<label class="field"><span class="small muted">Place</span><input id="plan-place" type="text" maxlength="40" placeholder="e.g. Preston gym" value="' + b.esc(p.place || '') + '"></label></div>' +
      '<label class="field"><span class="small muted">Weekly check-in day</span><select id="plan-ci">' + DOW_LONG.map((d, i) => '<option value="' + i + '"' + (+p.checkinDow === i ? ' selected' : '') + '>' + d + '</option>').join('') + '</select></label>' +
      (sentence ? '<p class="plan-say">' + b.esc(sentence) + '</p>' : '') +
      '<button class="btn big" data-act="plan-save">Save plan</button>' +
      (plan() ? '<div class="eyebrow pad">Reminders in your calendar</div><p class="muted small">Adds a weekly repeating event with your phone\'s usual reminder.</p>' +
        plan().days.slice().sort().map(d => '<a class="btn ghost" target="_blank" rel="noopener" href="' + b.esc(gcalUrl(plan(), d)) + '">Add ' + DOW_LONG[d] + ' to Google Calendar</a>').join('') +
        '<button class="btn ghost" data-act="plan-ics">Download calendar file (.ics)</button>' : '');
  }
  const ui = () => B().ui;
  const pad = n => (n < 10 ? '0' : '') + n;
  function nextDate(dow, time) {
    const [hh, mm] = (time || '07:00').split(':').map(Number);
    const d = new Date(); d.setHours(hh || 0, mm || 0, 0, 0);
    let add = (dow - d.getDay() + 7) % 7; if (add === 0 && d < new Date()) add = 7;
    d.setDate(d.getDate() + add);
    return d;
  }
  const stamp = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + 'T' + pad(d.getHours()) + pad(d.getMinutes()) + '00';
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Melbourne'; } catch (e) { return 'Australia/Melbourne'; } };
  function gcalUrl(p, dow) {
    const s = nextDate(dow, p.time), e = new Date(s.getTime() + 60 * 6e4);
    const q = new URLSearchParams({ action: 'TEMPLATE', text: 'Training (Block III)', dates: stamp(s) + '/' + stamp(e), ctz: tz(),
      recur: 'RRULE:FREQ=WEEKLY;BYDAY=' + ICS_DAY[dow], details: 'Open Block III and start the next session.', location: p.place || '' });
    return 'https://calendar.google.com/calendar/render?' + q.toString();
  }
  function icsText(p, now) {
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Block III//EN', 'CALSCALE:GREGORIAN'];
    p.days.slice().sort().forEach(d => {
      const s = nextDate(d, p.time), e = new Date(s.getTime() + 60 * 6e4);
      lines.push('BEGIN:VEVENT', 'UID:b3-train-' + d + '-' + now + '@block-iii', 'DTSTAMP:' + new Date(now).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z',
        'DTSTART;TZID=' + tz() + ':' + stamp(s), 'DTEND;TZID=' + tz() + ':' + stamp(e), 'RRULE:FREQ=WEEKLY;BYDAY=' + ICS_DAY[d],
        'SUMMARY:Training (Block III)', 'LOCATION:' + (p.place || '').replace(/[,;\\]/g, ' '), 'DESCRIPTION:Open Block III and start the next session.',
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Training in 30 minutes', 'TRIGGER:-PT30M', 'END:VALARM', 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  // ---------------------------------------------------------- sleep sheet
  function sleepSheet() {
    const b = B(), k = today(), sl = sleepFor(k);
    const v = ui().sleepDraft || (ui().sleepDraft = { hours: sl ? sl.hours : 7.5, q: sl ? sl.q || 2 : 2 });
    return '<div class="eyebrow">Sleep</div><h2>Last night</h2>' +
      '<div class="steppers"><div class="stepper"><label for="sleep-h">Hours asleep</label><div class="st-row"><button data-act="sleep-step" data-d="-0.5" aria-label="Less">−</button>' +
      '<input id="sleep-h" type="text" inputmode="decimal" autocomplete="off" value="' + b.num(v.hours) + '"><button data-act="sleep-step" data-d="0.5" aria-label="More">+</button></div></div></div>' +
      '<div class="eyebrow pad">How rested do you feel?</div><div class="chips">' + [[1, 'Poor'], [2, 'OK'], [3, 'Good']].map(q => '<button class="chipb ' + (v.q === q[0] ? 'on' : '') + '" data-act="sleep-q" data-q="' + q[0] + '">' + q[1] + '</button>').join('') + '</div>' +
      '<button class="btn big" data-act="sleep-save">Save</button>' +
      '<p class="muted small">Adults are advised to get 7–9 hours. Short sleep lowers muscle protein synthesis and training performance, so the weekly check-in looks at it alongside your lifts.</p>';
  }
  function saveSleep(hours, q, src) {
    const k = today(), st = S();
    const ex = sleepFor(k);
    if (ex) { ex.hours = hours; ex.q = q; ex.src = src || 'manual'; touch(ex); }
    else st.sleep.push(touch({ id: 'sl-' + k + '-' + B().uid(), day: k, hours, q, src: src || 'manual' }));
  }

  // ---------------------------------------------------------- weekly check-in
  function viewCheckin() {
    const b = B(), st = S(), w = N.week(st, Date.now());
    const p = plan(), planned = p && p.days ? p.days.length : 3;
    const tg = w.targets;
    const d = ui().ciDraft || (ui().ciDraft = { barrier: null, note: '', focus: '' });
    const g = tg.ready ? N.guard(tg.goal, w.rate, w.kg) : null;
    let h = '<button class="back" data-act="nav" data-v="home">' + b.ICON.left + ' Today</button>' +
      '<section class="card"><div class="eyebrow">Weekly check-in · ' + b.fmtShort(N.keyDate(w.from)) + '–' + b.fmtShort(N.keyDate(w.to)) + '</div><h2>Your last 7 days</h2>' +
      '<div class="stats4">' + b.stat(w.sessions + '/' + planned, 'Sessions', w.sessions >= planned ? 'go' : w.sessions < planned - 1 ? 'warn' : '') +
      b.stat(w.daysLogged + '/7', 'Food days', w.pending ? 'warn' : '') + b.stat(w.sleep == null ? '—' : w.sleep + 'h', 'Sleep', w.sleep != null && w.sleep < 7 ? 'warn' : '') +
      b.stat(w.steps == null ? '—' : (w.steps / 1000).toFixed(1) + 'k', 'Steps') + '</div>';
    if (w.pending) h += '<div class="insight warn"><p>' + (w.pending === 1 ? '1 day of food isn\'t' : w.pending + ' days of food aren\'t') + ' submitted, so it\'s missing from these numbers.</p><button class="btn-sm" data-act="food-goto" data-day="' + N.pendingDays(st, Date.now(), 7)[0].day + '">Review</button></div>';
    if (tg.ready && w.daysFull) {
      h += '<div class="li"><span>Average intake</span><b class="num">' + w.kcal + ' / ' + tg.kcal + ' kcal</b></div>' +
        '<div class="li"><span>Protein (target ≥ ' + tg.proteinMin + ' g)</span><b class="num">' + w.p + ' g · hit ' + w.proteinDaysHit + '/' + w.daysFull + ' days</b></div>' +
        '<div class="li"><span>Fibre (target ' + tg.fib + ' g)</span><b class="num">' + w.fib + ' g</b></div>' +
        '<div class="li"><span>Added sugar (limit ' + tg.sugar + ' g)</span><b class="num">' + w.fsug + ' g · under ' + w.sugarDaysUnder + '/' + w.daysFull + ' days</b></div>';
    }
    if (w.rate != null) h += '<div class="li"><span>Weight trend</span><b class="num">' + (w.rate > 0 ? '+' : '') + b.num(Math.round(w.rate * 100) / 100) + ' kg/week</b></div>';
    if (g) h += '<div class="insight ' + (g.level === 'ok' ? 'good' : 'warn') + '"><p>' + b.esc(g.text) + '</p></div>';
    if (window.B3Move) h += window.B3Move.checkinLine(w);
    if (window.B3Recomp) h += window.B3Recomp.checkinLine();
    if (st.habits && st.habits.creatine) h += '<div class="li"><span>Creatine</span><b class="num">' + w.creatineDays + '/7 days</b></div>';
    const mom = E.liftMomentum(st.sessions, Date.now());
    if (mom.climbing.length) h += '<div class="li"><span>Climbing</span><span class="small">' + mom.climbing.slice(0, 3).map(c => b.esc(b.exName(c[0])) + ' +' + c[1] + '%').join(', ') + '</span></div>';
    if (mom.stalled.length) h += '<div class="li"><span>Stalled</span><span class="small">' + mom.stalled.slice(0, 3).map(id => b.esc(b.exName(id))).join(', ') + '</span></div>';
    h += '</section>';
    h += '<section class="card"><div class="eyebrow">What got in the way?</div><div class="chips wrap">' +
      BARRIERS.map(x => '<button class="chipb ' + (d.barrier === x[0] ? 'on' : '') + '" data-act="ci-barrier" data-b="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      (d.barrier && FIX[d.barrier] ? '<div class="insight"><p>' + b.esc(FIX[d.barrier]) + '</p></div>' : '') +
      '<label class="field"><span class="small muted">One focus for next week (optional)</span><input id="ci-focus" type="text" maxlength="80" placeholder="e.g. protein at breakfast" value="' + b.esc(d.focus) + '"></label>' +
      '<button class="btn big" data-act="ci-save">Save check-in</button>' +
      '<button class="btn ghost" data-act="review-claude">Review with Claude</button>' +
      '<p class="muted small">Sends a text summary of this week (no personal identifiers) to the Claude app through your share menu, so Claude can coach from the real numbers.</p></section>';
    const past = live('checkins').slice().sort((a, b2) => b2.at - a.at).slice(0, 4);
    if (past.length) h += '<section class="card"><div class="eyebrow">Earlier check-ins</div>' + past.map(c => '<div class="li"><span>' + b.fmtDate(c.at) + (c.focus ? '<br><small class="muted">Focus: ' + b.esc(c.focus) + '</small>' : '') + '</span><span class="small muted">' + b.esc((BARRIERS.find(x => x[0] === c.barrier) || [0, ''])[1]) + '</span></div>').join('') + '</section>';
    return h;
  }

  // Plain-text summary for Claude. Everything needed to coach; nothing that identifies the person.
  function reviewText() {
    const st = S(), b = B(), now = Date.now(), w = N.week(st, now), tg = w.targets;
    const run = b.activeRun(), prog = run ? b.getProgram(run.programId) : null;
    const f = E.finished(st.sessions);
    const L = [];
    L.push('Block III weekly review (' + w.from + ' to ' + w.to + '). Please act as an evidence-based strength and nutrition coach: say what is going well, the one or two changes most likely to improve muscle gain this week, and flag anything that looks off. Be specific to these numbers.');
    if (prog) { const pr = E.runProgress(run, prog, f, now); L.push('Program: ' + prog.name + ', week ' + pr.week + ' of ' + prog.weeks + (pr.deload ? ' (deload)' : '') + '.'); }
    L.push('Training: ' + w.sessions + ' sessions, ' + w.sets + ' working sets in 7 days. Planned days/week: ' + (plan() && plan().days ? plan().days.length : 'not set') + '.');
    const ws = E.weeklySets(st.sessions, EX, now, 7);
    const vol = Object.keys(ws).sort((a, c) => ws[c] - ws[a]).map(m => (MUSCLES[m] || m) + ' ' + ws[m]).join(', ');
    if (vol) L.push('Weekly sets per muscle (secondary counts half): ' + vol + '.');
    const mom = E.liftMomentum(st.sessions, now);
    if (mom.climbing.length) L.push('Climbing (best set, last 3 exposures): ' + mom.climbing.map(c => b.exName(c[0]) + ' +' + c[1] + '%').join(', ') + '.');
    if (mom.stalled.length) L.push('Stalled 2+ sessions: ' + mom.stalled.map(id => b.exName(id)).join(', ') + '.');
    const recent = f.slice(-3).map(s => b.fmtShort(s.finishedAt) + ' ' + s.dayName + ': ' + (s.exercises || []).map(e => b.exName(e.exId) + ' ' + (e.sets || []).map(x => b.num(x.w) + 'x' + x.r + (x.rir != null ? '@' + x.rir : '')).join(' ')).join('; '));
    if (recent.length) L.push('Last sessions (kg x reps @RIR):\n' + recent.join('\n'));
    if (tg.ready) {
      L.push('Nutrition goal: ' + N.GOALS[tg.goal].label + '. Targets: ' + tg.kcal + ' kcal, protein ' + tg.p + ' g, carbs ' + tg.c + ' g, fat ' + tg.f + ' g, fibre ' + tg.fib + ' g.');
      L.push('Submitted a food log on ' + w.daysLogged + '/7 days, ' + w.daysFull + ' of them complete. Averages on complete days: ' + (w.daysFull ? w.kcal + ' kcal, protein ' + w.p + ' g, carbs ' + w.c + ' g, fat ' + w.f + ' g, fibre ' + w.fib + ' g' : 'n/a') + '.');
      if (w.daysFull) L.push('Added (free) sugar: ' + w.fsug + ' g/day average against my limit of ' + tg.sugar + ' g; under the limit on ' + w.sugarDaysUnder + ' of ' + w.daysFull + ' days. Total sugar ' + w.sug + ' g/day. I want to bring added sugar down.');
      L.push('Estimated maintenance: ' + tg.m.tdee + ' kcal (formula ' + (tg.m.prior || 'n/a') + ', learned from data: ' + (tg.m.est || 'not enough data yet') + ', confidence ' + Math.round((tg.m.conf || 0) * 100) + '%).');
    }
    if (w.kg) L.push('Bodyweight (7-day mean): ' + w.kg + ' kg; trend ' + (w.rate == null ? 'not enough weigh-ins' : (w.rate > 0 ? '+' : '') + Math.round(w.rate * 100) / 100 + ' kg/week') + '.');
    L.push('Sleep: ' + (w.sleep == null ? 'not logged' : w.sleep + ' h average over ' + w.sleepNights + ' nights') + '. Steps: ' + (w.steps == null ? 'not tracked' : w.steps + '/day average') + '.');
    if (window.B3Move) L.push(window.B3Move.reviewLine(w));
    if (window.B3Recomp) L.push(window.B3Recomp.reviewLine());
    if (st.habits && st.habits.creatine) L.push('Creatine taken ' + w.creatineDays + '/7 days.');
    const fc = live('formChecks').filter(x => x.at > now - 7 * 864e5);
    if (fc.length) L.push('Form checks this week: ' + fc.map(x => b.exName(x.exId) + ' (' + x.reps.length + ' reps, depth/ROM ' + x.summary + ')').join('; ') + '.');
    const d = ui().ciDraft;
    if (d && d.barrier) L.push('What got in the way: ' + (BARRIERS.find(x => x[0] === d.barrier) || [0, d.barrier])[1] + (d.focus ? '. My focus next week: ' + d.focus : '') + '.');
    return L.join('\n');
  }
  function shareReview() {
    const text = reviewText();
    return window.B3Native.shareText('Block III weekly review', text).catch(err => { if (!err || err.name !== 'AbortError') copy(text); });
  }
  function copy(text) {
    const ok = () => B().toast('Summary copied. Paste it into a Claude chat');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, () => B().toast('Could not copy'));
    else B().toast('Sharing is not available here');
  }

  // ---------------------------------------------------------- more: habits
  function habitsCard() {
    const st = S(), on = !!(st.habits && st.habits.creatine);
    return '<section class="card"><div class="eyebrow">Daily habits</div>' +
      '<label class="chk"><input type="checkbox" data-habit="creatine"' + (on ? ' checked' : '') + '> Creatine tick on Today</label>' +
      '<p class="muted small">Only if you choose to take it. Across meta-analyses, creatine (typically 3–5 g a day) added to resistance training increases lean mass more than training alone. It is a tick, not a recommendation to start: check with your GP if you have kidney problems.</p></section>';
  }

  // ---------------------------------------------------------- wiring
  X.homeCards.push(todayCard);
  X.moreCards.push(habitsCard);
  X.views.checkin = viewCheckin;
  X.navOn.checkin = 'home';
  X.sheets.plan = planSheet;
  X.sheets.sleep = sleepSheet;
  Object.assign(X.actions, {
    'plan-open': () => { ui().planDraft = null; B().sheet('plan'); },
    'plan-day': ds => { const p = ui().planDraft, d = +ds.d, i = p.days.indexOf(d); if (i > -1) p.days.splice(i, 1); else p.days.push(d); B().render(); },
    'plan-save': () => {
      const p = ui().planDraft;
      if (!p.days.length) return B().toast('Pick at least one training day');
      S().plan = touch({ days: p.days.slice().sort(), time: p.time || '', place: (p.place || '').trim(), checkinDow: +p.checkinDow || 0 });
      B().save(); ui().planDraft = null; B().sheet('plan'); B().toast('Plan saved. Add it to your calendar below');
    },
    'plan-ics': () => {
      const blob = new Blob([icsText(plan(), Date.now())], { type: 'text/calendar' });
      window.B3Native.saveFile(blob, 'block-iii-training.ics', 'Training calendar').catch(() => {});
    },
    'sleep-quick': ds => { saveSleep(+ds.h, 2); B().save(); B().render(); B().toast('Sleep saved: ' + ds.h + ' h'); },
    'sleep-open': () => { ui().sleepDraft = null; B().sheet('sleep'); },
    'sleep-step': ds => { const v = ui().sleepDraft; v.hours = Math.max(0, Math.min(16, (parseFloat(v.hours) || 0) + +ds.d)); const i = document.getElementById('sleep-h'); if (i) i.value = B().num(v.hours); },
    'sleep-q': ds => { ui().sleepDraft.q = +ds.q; B().render(); },
    'sleep-save': () => {
      const v = ui().sleepDraft, hrs = parseFloat(String(v.hours).replace(',', '.'));
      if (!(hrs >= 0 && hrs <= 16)) return B().toast('Enter hours between 0 and 16');
      saveSleep(Math.round(hrs * 4) / 4, v.q); B().save(); B().closeSheet(); B().toast('Sleep saved');
    },
    habit: ds => {
      const st = S(), k = today();
      const ex = live('habitLog').find(x => x.key === ds.k && x.day === k);
      if (ex) st.deleted.push(ex.id); else st.habitLog.push(touch({ id: 'h-' + ds.k + '-' + k + '-' + B().uid(), key: ds.k, day: k, at: Date.now() }));
      B().save(); B().render();
    },
    'ci-barrier': ds => { ui().ciDraft.barrier = ds.b; B().render(); },
    'ci-save': () => {
      const d = ui().ciDraft, w = N.week(S(), Date.now());
      S().checkins.push(touch({ id: 'ci-' + B().uid(), at: Date.now(), barrier: d.barrier, focus: (d.focus || '').trim(),
        summary: { sessions: w.sessions, daysLogged: w.daysLogged, kcal: w.kcal, p: w.p, sleep: w.sleep, steps: w.steps, rate: w.rate } }));
      B().save(); B().toast('Check-in saved'); ui().ciDraft = null; B().setView('home');
    },
    'review-claude': shareReview
  });
  X.inputs.push(t => {
    if (t.id === 'plan-time' && ui().planDraft) { ui().planDraft.time = t.value; return true; }
    if (t.id === 'plan-place' && ui().planDraft) { ui().planDraft.place = t.value; return true; }
    if (t.id === 'sleep-h' && ui().sleepDraft) { ui().sleepDraft.hours = t.value; return true; }
    if (t.id === 'ci-focus' && ui().ciDraft) { ui().ciDraft.focus = t.value; return true; }
    return false;
  });
  X.changes.push(t => {
    if (t.id === 'plan-ci' && ui().planDraft) { ui().planDraft.checkinDow = +t.value; return true; }
    if (t.id === 'plan-time' && ui().planDraft) { ui().planDraft.time = t.value; B().render(); return true; }
    if (t.dataset.habit) { const st = S(); st.habits = touch(Object.assign({}, st.habits || {}, { [t.dataset.habit]: t.checked })); B().save(); return true; }
    return false;
  });
  window.B3Today = { reviewText, icsText, gcalUrl, nextDate, checkinDue };
})();
