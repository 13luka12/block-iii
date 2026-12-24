/* Nutrition engine (pure, unit-tested). Units: per 100 g for foods, kcal, grams, sodium in mg.
   Targets for a recomposition: eat at maintenance, protein high, fat in the normal range, rest carbohydrate.
   Maintenance is first estimated from Mifflin-St Jeor x activity, then learned from what you log and
   what your weight trend does (energy balance), so it corrects for logging habits and for formula error. */
(function (root) {
  'use strict';
  // sug = total sugars (as on labels); fsug = free/added sugars (WHO 'free sugars': added sugar plus honey,
  // syrups and juice; not the sugar naturally in whole fruit, vegetables or plain milk).
  const NUTS = ['kcal', 'p', 'c', 'f', 'fib', 'na', 'sat', 'alc', 'sug', 'fsug'];
  const KCAL_PER_KG = 7700;   // energy in 1 kg of body-mass change; an approximation, mostly right for fat
  const pad = n => (n < 10 ? '0' : '') + n;
  const round1 = v => Math.round(v * 10) / 10;

  // ---------------------------------------------------------- dates (local days, DST-safe)
  const dayKey = ts => { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  const keyDate = k => new Date(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  const addDays = (k, n) => { const d = keyDate(k); d.setDate(d.getDate() + n); return dayKey(d.getTime()); };
  const daysBetween = (a, b) => Math.round((keyDate(b) - keyDate(a)) / 864e5);

  // ---------------------------------------------------------- foods
  // A food is { name, per: { kcal, p, c, f, fib, na, sat, alc } per 100 g, serve: { g, label } }.
  function scale(per, g) {
    const o = {};
    NUTS.forEach(k => { const v = (+per[k] || 0) * g / 100; o[k] = k === 'kcal' || k === 'na' ? Math.round(v) : round1(v); });
    return o;
  }
  // Nutrients for an amount of a food, as logged. A food marked natural-sugar logs no added sugar.
  function entryNutrients(food, g) {
    const n = scale(food.per, g);
    if (food.sugarNatural) n.fsug = 0;
    return n;
  }
  // A meal built from ingredients becomes one food. parts: [{ foodId, name, brand, g, per }] where per is a copy
  // of the ingredient's numbers. cooked = weight of the finished dish: water lost or gained changes the weight,
  // not the nutrients, so it only affects the per-100 g figures and the weight of a serve.
  function mealTotals(parts) {
    const o = { g: 0 };
    NUTS.forEach(k => { o[k] = 0; });
    (parts || []).forEach(p => { const g = +p.g > 0 ? +p.g : 0; o.g += g; NUTS.forEach(k => { o[k] += (+p.per[k] || 0) * g / 100; }); });
    return o;
  }
  function mealFood(parts, serves, cooked) {
    const t = mealTotals(parts), w = cooked > 0 ? cooked : t.g, per = {};
    NUTS.forEach(k => { per[k] = Math.round(t[k] / w * 1e6) / 1e4; });
    return { per, serve: { g: round1(w / serves), label: '1 serve' }, serves, cooked: cooked > 0 ? cooked : null, parts };
  }
  function fromDbRow(r) {
    return { id: 'db:' + r[0], src: 'db', name: r[1], per: { kcal: r[2], p: r[3], c: r[4], f: r[5], fib: r[6], na: r[7], sat: r[8], alc: r[9], sug: r[10] || 0, fsug: r[11] || 0 } };
  }
  // Open Food Facts product -> food (per 100 g). Returns null when the label has no usable energy.
  function fromOff(prod, code) {
    if (!prod) return null;
    const n = prod.nutriments || {};
    const g = k => { const v = parseFloat(n[k]); return isFinite(v) ? v : null; };
    let kcal = g('energy-kcal_100g');
    if (kcal == null && g('energy_100g') != null) kcal = g('energy_100g') / 4.184;
    if (kcal == null) return null;
    const na = g('sodium_100g') != null ? g('sodium_100g') * 1000 : g('salt_100g') != null ? g('salt_100g') * 400 : 0;
    const name = (prod.product_name_en || prod.product_name || '').trim() || 'Unnamed product';
    const brand = (prod.brands || '').split(',')[0].trim();
    const sq = parseFloat(prod.serving_quantity);
    // Labels give total sugars only. Count it as added sugar unless the label also gives added sugars;
    // the food can be marked "natural sugar" (plain milk, fruit) in the app.
    const sug = g('sugars_100g') || 0, added = g('added-sugars_100g');
    return {
      id: 'off:' + code, src: 'off', barcode: String(code), name, brand,
      per: { kcal: Math.round(kcal), p: round1(g('proteins_100g') || 0), c: round1(g('carbohydrates_100g') || 0), f: round1(g('fat_100g') || 0),
        fib: round1(g('fiber_100g') || 0), na: Math.round(na), sat: round1(g('saturated-fat_100g') || 0), alc: round1(g('alcohol_100g') || 0),
        sug: round1(sug), fsug: round1(added != null ? Math.min(added, sug || added) : sug) },
      sugarAssumed: added == null && sug > 0,
      serve: sq > 0 && sq < 2000 ? { g: sq, label: (prod.serving_size || sq + ' g').slice(0, 30) } : null
    };
  }
  // Sanity check of label data: energy should roughly match 4/4/9/7 kcal per g (allowing for fibre and rounding).
  function plausible(per) {
    const calc = (per.p || 0) * 4 + (per.c || 0) * 4 + (per.f || 0) * 9 + (per.alc || 0) * 7 + (per.fib || 0) * 2;
    if (per.kcal > 950 || per.kcal < 0) return false;
    if (calc < 20 && per.kcal < 20) return true;
    return Math.abs(calc - per.kcal) <= Math.max(25, per.kcal * 0.25);
  }

  // Search: every word must match; prefer your own foods, recent ones, then shorter generic names.
  const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
  // Spelling variants and plurals, so "eggs" finds "Egg" and "yogurt" finds "Yoghurt".
  const SYN = { yogurt: 'yoghurt', yoghurt: 'yogurt', zucchini: 'courgette', courgette: 'zucchini', capsicum: 'pepper', prawn: 'shrimp', shrimp: 'prawn', mince: 'minced', aubergine: 'eggplant', eggplant: 'aubergine' };
  function forms(w) {
    const out = [w];
    if (w === 'cooked') out.push('boiled', 'steamed', 'baked', 'roasted', 'grilled', 'fried', 'microwaved', 'simmered');   // the database names the method
    if (w === 'raw') out.push('uncooked', 'fresh');
    if (w.length > 3 && /ies$/.test(w)) out.push(w.slice(0, -3) + 'y');
    if (w.length > 3 && /oes$|shes$|ches$/.test(w)) out.push(w.slice(0, -2));
    if (w.length > 3 && /s$/.test(w) && !/ss$/.test(w)) out.push(w.slice(0, -1));
    out.slice().forEach(f => { if (SYN[f]) out.push(SYN[f]); });
    return out;
  }
  function search(q, pools, limit) {
    const words = norm(q).split(' ').filter(Boolean);
    if (!words.length) return [];
    const out = [];
    pools.forEach((pool, pi) => pool.forEach(food => {
      const hay = ' ' + norm(food.name + ' ' + (food.brand || '') + ' ' + (food.aka || '') + ' ' + (food.cat || '')) + ' ';
      if (!words.every(w => forms(w).some(f => hay.indexOf(' ' + f) > -1))) return;
      let score = pi * 1000 + food.name.length;
      const inName = ' ' + norm(food.name + ' ' + (food.brand || '')) + ' ';
      if (words.every(w => forms(w).some(f => inName.indexOf(' ' + f) > -1))) score -= 40;   // name beats alias/category matches
      if (hay.indexOf(' ' + words[0]) === 0 || norm(food.name).indexOf(words[0]) === 0) score -= 60;
      if (/\braw\b/.test(hay) && !/cooked|baked|grilled|boiled|fried/.test(norm(q))) score -= 5;
      out.push({ food, score });
    }));
    out.sort((a, b) => a.score - b.score);
    const seen = {}, res = [];
    for (const x of out) { if (!seen[x.food.id]) { seen[x.food.id] = 1; res.push(x.food); } if (res.length >= (limit || 40)) break; }
    return res;
  }

  // ---------------------------------------------------------- log
  const live = (log, deleted) => { const dead = {}; (deleted || []).forEach(id => { dead[id] = 1; }); return (log || []).filter(e => !dead[e.id]); };
  function dayTotals(log, key) {
    const t = { n: 0 }; NUTS.forEach(k => { t[k] = 0; });
    (log || []).forEach(e => { if (e.day !== key) return; t.n++; NUTS.forEach(k => { t[k] += +((e.n || {})[k]) || 0; }); });
    NUTS.forEach(k => { t[k] = k === 'kcal' || k === 'na' ? Math.round(t[k]) : round1(t[k]); });
    return t;
  }
  // Foods used most recently, newest first, de-duplicated.
  function recents(log, limit) {
    const seen = {}, out = [];
    (log || []).slice().sort((a, b) => (b.at || 0) - (a.at || 0)).forEach(e => {
      const k = e.foodId || e.name;
      if (!seen[k] && out.length < (limit || 12)) { seen[k] = 1; out.push(e); }
    });
    return out;
  }

  // ---------------------------------------------------------- submitted days
  // Food entries are a draft until the day is submitted. Submitting stores a copy of the day's totals in
  // foodDays, and only that copy feeds averages, the sugar record, learned maintenance and the check-in.
  // Editing a submitted day therefore changes nothing on record until it is submitted again.
  // A withdrawn day keeps its record with open: true (its id is reused, so it is never tombstoned).
  function records(st) {
    const by = {};
    (st.foodDays || []).forEach(r => { if (r && r.day && r.t && !r.open) by[r.day] = r; });
    return by;
  }
  const sameTotals = (a, b) => NUTS.every(k => Math.abs((+a[k] || 0) - (+b[k] || 0)) < 0.05);
  // state: empty | draft (entries, not submitted) | submitted | changed (edited since it was submitted)
  function dayStatus(st, day) {
    const t = dayTotals(live(st.foodLog, st.deleted), day), rec = records(st)[day] || null;
    const state = rec ? (t.n && sameTotals(t, rec.t) ? 'submitted' : 'changed') : t.n ? 'draft' : 'empty';
    return { state, t, rec };
  }
  function submitDay(st, day, now, auto) {
    if (!Array.isArray(st.foodDays)) st.foodDays = [];
    const t = dayTotals(live(st.foodLog, st.deleted), day);
    let r = st.foodDays.find(x => x.day === day);
    if (!r) { r = { id: 'fd-' + day, day }; st.foodDays.push(r); }
    r.at = now; r.t = t; r.open = !t.n;      // no food left: the day comes off the record
    r.updatedAt = auto ? 1 : now;            // an automatic record never beats a real submission when copies merge
    if (auto) r.auto = true; else delete r.auto;
    return r;
  }
  function withdrawDay(st, day, now) {
    const r = (st.foodDays || []).find(x => x.day === day);
    if (r) { r.open = true; r.updatedAt = now; }
  }
  // Past days (newest first) with food that isn't on the record as it stands.
  function pendingDays(st, now, n) {
    const today = dayKey(now), out = [];
    for (let i = 1; i <= (n || 7); i++) { const k = addDays(today, -i), s = dayStatus(st, k); if (s.state === 'draft' || s.state === 'changed') out.push(Object.assign({ day: k }, s)); }
    return out;
  }
  // Days logged before submitting existed already counted, so they keep counting. Today stays a draft.
  function migrateDays(st, now) {
    const today = dayKey(now), have = {};
    (st.foodDays || []).forEach(r => { have[r.day] = 1; });
    const days = {};
    live(st.foodLog, st.deleted).forEach(e => { if (e.day && e.day < today && !have[e.day]) days[e.day] = 1; });
    Object.keys(days).sort().forEach(k => submitDay(st, k, now, true));
    st.foodDaysFrom = today;
    return st;
  }

  // ---------------------------------------------------------- energy needs
  // Mifflin-St Jeor resting energy. sex: 'm' | 'f'.
  function bmr(p, kg, now) {
    if (!p || !(kg > 0) || !(p.heightCm > 0) || !(p.birthYear > 1900)) return null;
    const age = new Date(now).getFullYear() - p.birthYear;
    return 10 * kg + 6.25 * p.heightCm - 5 * age + (p.sex === 'f' ? -161 : 5);
  }
  const ACTIVITY = [
    { v: 1.375, label: 'Light', desc: 'Desk job, 3 workouts, under ~6k steps' },
    { v: 1.55, label: 'Moderate', desc: 'Some walking, 3 workouts, ~7–10k steps' },
    { v: 1.725, label: 'High', desc: 'On your feet at work or 10k+ steps daily' }
  ];
  const r10 = v => Math.round(v / 10) * 10;

  function dailyWeights(weighIns, deleted) {
    const by = {};
    live(weighIns, deleted).forEach(w => { if (w && w.kg > 0 && w.at) { const k = dayKey(w.at); (by[k] = by[k] || []).push(w.kg); } });
    return Object.keys(by).sort().map(k => ({ day: k, kg: by[k].reduce((a, b) => a + b, 0) / by[k].length }));
  }
  function slope(pts) {   // least squares, x in days
    const n = pts.length; if (n < 2) return null;
    const mx = pts.reduce((t, p) => t + p.x, 0) / n, my = pts.reduce((t, p) => t + p.y, 0) / n;
    let num = 0, den = 0; pts.forEach(p => { num += (p.x - mx) * (p.y - my); den += (p.x - mx) * (p.x - mx); });
    return den ? num / den : null;
  }
  function latestWeight(weighIns, deleted, fallback) {
    const d = dailyWeights(weighIns, deleted);
    if (!d.length) return fallback || null;
    const last = d.slice(-7);   // a week's mean is steadier than one morning
    return round1(last.reduce((t, x) => t + x.kg, 0) / last.length);
  }

  // Learn maintenance from the last 28 days: intake on submitted, complete days, minus the energy in the
  // weight trend. Blended with the formula until there is enough data (about 3 weeks).
  function maintenance(st, now) {
    const today = dayKey(now), from = addDays(today, -28);
    const kg = latestWeight(st.weighIns, st.deleted, st.settings && st.settings.bodyweight);
    const p = st.profile || {};
    const b = bmr(p, kg, now);
    const prior = b ? r10(b * (p.activity || 1.55)) : null;
    const recs = records(st);
    const skip = (st.nutrition && st.nutrition.skipDays) || {};
    const days = [];
    for (let k = from; k < today; k = addDays(k, 1)) {
      const t = recs[k] && recs[k].t;
      if (t && t.kcal >= 800 && !skip[k]) days.push({ day: k, kcal: t.kcal });
    }
    const w = dailyWeights(st.weighIns, st.deleted).filter(x => x.day >= from && x.day < today);
    const span = w.length >= 2 ? daysBetween(w[0].day, w[w.length - 1].day) : 0;
    const res = { prior, kg, loggedDays: days.length, weighDays: w.length, span, est: null, rate: null, intake: null, conf: 0, tdee: prior };
    if (days.length >= 10 && w.length >= 6 && span >= 10) {
      const sl = slope(w.map(x => ({ x: daysBetween(from, x.day), y: x.kg })));
      const intake = days.reduce((t, d) => t + d.kcal, 0) / days.length;
      let est = intake - sl * KCAL_PER_KG;
      if (prior) est = Math.max(prior * 0.6, Math.min(prior * 1.6, est));
      res.rate = sl * 7; res.intake = Math.round(intake); res.est = r10(est);
      res.conf = Math.min(1, days.length / 21) * Math.min(1, span / 21);
      res.tdee = prior ? r10(prior * (1 - res.conf) + est * res.conf) : r10(est);
    }
    return res;
  }

  const GOALS = {
    recomp: { label: 'Recomp at maintenance', kcalAdj: 0 },
    gain: { label: 'Slow gain', kcalAdj: 0.1 },
    cut: { label: 'Lose fat, keep muscle', kcalAdj: -0.15 }
  };
  // Daily targets. Protein 1.6 g/kg is where added protein stopped adding lean mass in the largest
  // meta-analysis (Morton 2018); default 1.8 leaves room for logging error. Fat 20–35% of energy (NRV AMDR).
  function targets(st, now) {
    const nset = st.nutrition || {};
    const m = maintenance(st, now);
    const kg = m.kg;
    const goal = GOALS[nset.goal] ? nset.goal : 'recomp';
    let kcal = nset.kcalManual > 0 ? nset.kcalManual : m.tdee;
    if (!(kcal > 0)) return { ready: false, m, goal };
    if (!(nset.kcalManual > 0)) {
      const adj = GOALS[goal].kcalAdj * kcal;
      kcal = r10(kcal + Math.max(-500, adj));   // deficits beyond ~500 kcal/day blunt lean-mass gains (Murphy & Koehler 2022)
    }
    const pk = nset.proteinPerKg || 1.8;
    const p = kg ? Math.round(pk * kg) : 140;
    const f = Math.round(kcal * (nset.fatPct || 0.28) / 9);
    const c = Math.max(0, Math.round((kcal - p * 4 - f * 9) / 4));
    const female = (st.profile || {}).sex === 'f';
    return { ready: true, m, goal, kcal, p, c, f, fib: female ? 25 : 30, na: 2000, sat: Math.round(kcal * 0.1 / 9), proteinMin: kg ? Math.round(1.6 * kg) : null,
      sugar: sugarLimit(nset.sugarGoal, kcal), sugarGoal: nset.sugarGoal || 'who10' };
  }

  // Added (free) sugar limit in grams. WHO: under 10% of energy (strong recommendation); under 5% gives
  // further benefit (conditional). 4 kcal per gram of sugar.
  function sugarLimit(goal, kcal) {
    if (typeof goal === 'number' && goal > 0) return Math.round(goal);
    const pct = goal === 'who5' ? 0.05 : 0.10;
    return Math.round((kcal || 2000) * pct / 4);
  }
  // Added sugar per day over the last n days (oldest first). logged = submitted; draft = food not yet submitted.
  function sugarDays(st, now, n) {
    const log = live(st.foodLog, st.deleted), today = dayKey(now), recs = records(st), skip = (st.nutrition && st.nutrition.skipDays) || {}, out = [];
    for (let i = n - 1; i >= 0; i--) { const k = addDays(today, -i), rec = recs[k], t = rec ? rec.t : dayTotals(log, k); out.push({ day: k, logged: !!rec, partial: !!(rec && skip[k]), draft: !rec && t.n > 0, fsug: t.fsug, sug: t.sug }); }
    return out;
  }

  // Weight-trend guardrail for the chosen goal. rate in kg/week; kg = bodyweight.
  function guard(goal, rate, kg) {
    if (rate == null || !(kg > 0)) return null;
    const pct = rate / kg * 100;
    if (goal === 'recomp' && Math.abs(pct) > 0.25) return { level: 'warn', text: 'Weight is ' + (pct > 0 ? 'rising' : 'falling') + ' ' + Math.abs(round1(rate)) + ' kg/week. For a recomp it should be roughly flat: maintenance will adjust as more days are logged.' };
    if (goal === 'cut' && pct < -1) return { level: 'warn', text: 'Losing ' + Math.abs(round1(rate)) + ' kg/week (over 1% of bodyweight). Faster losses risk muscle: eat a little more.' };
    if (goal === 'gain' && pct > 0.5) return { level: 'warn', text: 'Gaining ' + round1(rate) + ' kg/week. Above ~0.5%/week adds mostly fat: ease off a little.' };
    return { level: 'ok', text: 'Weight trend fits your goal.' };
  }

  // Aerobic minutes between two days, inclusive. Vigorous minutes count double, as in the WHO guideline
  // (150 moderate or 75 vigorous a week).
  const cardioIn = (st, from, to) => live(st.cardio, st.deleted).filter(x => x.day >= from && x.day <= to && x.min > 0);
  const cardioMin = (st, from, to) => Math.round(cardioIn(st, from, to).reduce((t, x) => t + x.min * (x.vig ? 2 : 1), 0));
  const goalOf = st => (st.nutrition && GOALS[st.nutrition.goal] ? st.nutrition.goal : 'recomp');

  // ---------------------------------------------------------- weekly review
  function week(st, now) {
    const today = dayKey(now), from = addDays(today, -7);
    const recs = records(st);
    const inRange = k => k >= from && k < today;
    const dayKeys = []; for (let k = from; k < today; k = addDays(k, 1)) dayKeys.push(k);
    // Averages come from submitted days that weren't marked incomplete.
    const skip = (st.nutrition && st.nutrition.skipDays) || {};
    const daysSubmitted = dayKeys.filter(k => recs[k]).length;
    const logged = dayKeys.filter(k => recs[k] && !skip[k]).map(k => recs[k].t);
    const avg = k => (logged.length ? Math.round(logged.reduce((t, d) => t + d[k], 0) / logged.length) : null);
    const sessions = (st.sessions || []).filter(s => s.finishedAt && inRange(dayKey(s.finishedAt)));
    // Sleep is filed under the morning you woke, so the last 7 nights end with last night (today's key).
    const sl = live(st.sleep, st.deleted).filter(x => x.day > from && x.day <= today && x.hours > 0);
    const daily = live(st.daily, st.deleted).filter(x => inRange(x.day));
    const steps = daily.filter(x => x.steps > 0);
    const hab = live(st.habitLog, st.deleted).filter(x => inRange(x.day) && x.key === 'creatine');
    const tg = targets(st, now);
    const m = tg.m;
    return {
      from, to: addDays(today, -1), sessions: sessions.length, sets: sessions.reduce((t, s) => t + (s.exercises || []).reduce((a, e) => a + (e.sets || []).length, 0), 0),
      daysLogged: daysSubmitted, daysFull: logged.length, cardio: cardioMin(st, from, addDays(today, -1)), pending: pendingDays(st, now, 7).length, kcal: avg('kcal'), p: avg('p'), c: avg('c'), f: avg('f'), fib: avg('fib'),
      proteinDaysHit: tg.ready && tg.proteinMin ? logged.filter(d => d.p >= tg.proteinMin).length : null,
      sleep: sl.length ? round1(sl.reduce((t, x) => t + x.hours, 0) / sl.length) : null, sleepNights: sl.length,
      steps: steps.length ? Math.round(steps.reduce((t, x) => t + x.steps, 0) / steps.length) : null,
      creatineDays: hab.length, rate: m.rate, kg: m.kg, tdee: m.tdee, conf: m.conf, targets: tg,
      fsug: avg('fsug'), sug: avg('sug'), sugarDaysUnder: tg.ready ? logged.filter(d => d.fsug <= tg.sugar).length : null
    };
  }

  root.Nutrition = { NUTS, KCAL_PER_KG, ACTIVITY, GOALS, dayKey, keyDate, addDays, daysBetween, scale, entryNutrients, fromDbRow, fromOff, plausible, search, sugarLimit, sugarDays,
    dayTotals, mealTotals, mealFood, recents, live, records, dayStatus, submitDay, withdrawDay, pendingDays, migrateDays, bmr, dailyWeights, latestWeight, maintenance, targets, guard, week, slope, cardioIn, cardioMin, goalOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Nutrition;
})(typeof window !== 'undefined' ? window : globalThis);
