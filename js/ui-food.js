/* Food: daily log with calories, protein, carbs, fat and fibre against targets.
   Sources: Australian Food Composition Database (offline, bundled), Open Food Facts (barcode and online
   search, needs signal), your own foods, saved meals and quick-add. Each log entry keeps its own copy of
   the numbers, so editing or deleting a food never changes past days.
   A day is a draft (saved on the phone, safe) until it is submitted; only submitted days go on record. */
(function () {
  'use strict';
  const X = window.B3EXT, N = window.Nutrition, DB = window.FOOD_DB || { rows: [] }, DISHES = window.DISHES || [];
  const B = () => window.B3;
  const S = () => B().state;
  const ui = () => B().ui;
  const live = k => N.live(S()[k], S().deleted);
  const touch = o => { o.updatedAt = Date.now(); return o; };
  const OFF = 'https://world.openfoodfacts.org';
  const OFF_FIELDS = 'code,product_name,product_name_en,brands,nutriments,serving_size,serving_quantity';
  const MEALS = [['b', 'Breakfast'], ['l', 'Lunch'], ['d', 'Dinner'], ['s', 'Snacks']];
  const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'b' : h < 15 ? 'l' : h >= 17 && h < 22 ? 'd' : 's'; };
  let dbFoods = null;
  const dbList = () => dbFoods || (dbFoods = DB.rows.map(N.fromDbRow));
  const fmtG = g => (g == null ? '' : (Math.round(g * 10) / 10) + ' g');
  const today = () => N.dayKey(Date.now());
  const day = () => ui().foodDay || today();
  // Today is stored as "no day chosen", so an app left open overnight rolls over to the new day.
  const goDay = k => { ui().foodDay = !k || k >= today() ? null : k; };
  const dayName = k => (k === today() ? 'today' : B().fmtDate(N.keyDate(k)));
  // Entries for an earlier day are filed at midday of that day.
  const atFor = k => (k === today() ? Date.now() : N.keyDate(k).getTime() + 12 * 36e5);
  // Adding to an earlier day: the clock says nothing about the meal, so offer the first one still empty.
  const mealFor = k => {
    if (k === today()) return mealNow();
    const have = live('foodLog').filter(e => e.day === k).map(e => e.meal);
    return (MEALS.find(m => have.indexOf(m[0]) === -1) || MEALS[3])[0];
  };

  function findFood(id) {
    if (!id) return null;
    if (id.indexOf('db:') === 0) return dbList().find(f => f.id === id) || null;
    if (id.indexOf('dish:') === 0) return DISHES.find(f => f.id === id) || null;
    return live('foods').find(f => f.id === id) || null;
  }

  // ---------------------------------------------------------- main view
  function bars(t, tg) {
    const row = (label, v, target, unit, cls) => '<div class="mrow"><span>' + label + '</span><i class="mbar ' + (cls || '') + '"><b style="width:' + (target > 0 ? Math.min(100, Math.round(v / target * 100)) : 0) + '%"></b></i>' +
      '<span class="num">' + Math.round(v) + '<small> / ' + target + unit + '</small></span></div>';
    return row('Protein', t.p, tg.p, ' g', 'p') + row('Carbs', t.c, tg.c, ' g', 'c') + row('Fat', t.f, tg.f, ' g', 'f') + row('Fibre', t.fib, tg.fib, ' g', 'fib');
  }
  function viewFood() {
    const b = B(), st = S(), k = day(), now = Date.now(), isToday = k === N.dayKey(now);
    const log = live('foodLog').filter(e => e.day === k).sort((a, c) => (a.at || 0) - (c.at || 0));
    const t = N.dayTotals(log, k), tg = N.targets(st, now);
    const ds = N.dayStatus(st, k);
    let h = '<section class="card">' + dayHead(k, isToday) + weekStrip(k);
    if (!tg.ready) {
      h += '<p class="muted">Set your targets first: it needs your height, birth year and a weigh-in to estimate maintenance.</p><button class="btn big" data-act="food-targets">Set targets</button></section>';
      return h + entriesHtml(log, k) + submitCard(ds, k);
    }
    const left = tg.kcal - t.kcal;
    h += '<div class="kcal-big"><div><b class="num">' + t.kcal + '</b><small>eaten</small></div><div class="ring" style="--p:' + Math.min(100, Math.round(t.kcal / tg.kcal * 100)) + '"><span class="num">' + Math.abs(left) + '</span><small>' + (left >= 0 ? 'kcal left' : 'kcal over') + '</small></div><div><b class="num">' + tg.kcal + '</b><small>target</small></div></div>' +
      bars(t, tg) + sugarBlock(t, tg, k) +
      '<div class="row-between foot"><button class="link" data-act="food-targets">' + b.esc(N.GOALS[tg.goal].label) + ' · maintenance ' + tg.m.tdee + '</button>' +
      (t.p < tg.proteinMin && isToday && new Date().getHours() >= 17 ? '<span class="chip warn">' + Math.round(tg.proteinMin - t.p) + ' g protein to go</span>' : '') + '</div></section>';
    h += '<div class="btn-row sticky-add"><button class="btn" data-act="food-add">' + b.ICON.plus + ' Add food</button><button class="btn ghost" data-act="food-scan">Scan barcode</button></div>';
    h += entriesHtml(log, k) + submitCard(ds, k);
    if (log.length) h += '<button class="btn ghost" data-act="meal-save-open">Save this day\'s food as a meal</button>';
    else {
      const y = N.addDays(k, -1), ylog = live('foodLog').filter(e => e.day === y);
      if (ylog.length) h += '<button class="btn ghost" data-act="food-copy" data-from="' + y + '">Copy ' + (isToday ? 'yesterday' : 'the day before') + ' (' + ylog.length + ' items)</button>';
    }
    h += maintenanceCard(tg);
    return h;
  }
  // Date (tap it for the phone's date picker) with day arrows.
  function dayHead(k, isToday) {
    const b = B();
    return '<div class="dayhead"><button class="icon-btn" data-act="food-day" data-d="-1" aria-label="Previous day">' + b.ICON.left + '</button>' +
      '<label class="daypick"><b>' + (isToday ? 'Today' : b.fmtDate(N.keyDate(k))) + '</b><input id="food-date" type="date" max="' + today() + '" value="' + k + '" aria-label="Choose a day"></label>' +
      '<button class="icon-btn" data-act="food-day" data-d="1" aria-label="Next day"' + (isToday ? ' disabled' : '') + '>' + b.ICON.right + '</button></div>';
  }
  // Seven tappable days, each marked submitted (tick), not submitted (ring) or empty.
  const ST_LABEL = { empty: 'nothing logged', draft: 'not submitted', submitted: 'submitted', changed: 'changes not submitted' };
  function weekStrip(k) {
    const st = S(), t = today();
    const end = N.daysBetween(k, t) < 7 ? t : N.addDays(k, 3);
    let h = '<div class="days7">';
    for (let i = 6; i >= 0; i--) {
      const d = N.addDays(end, -i), s = N.dayStatus(st, d).state, dt = N.keyDate(d);
      h += '<button class="' + s + (d === k ? ' cur' : '') + '" data-act="food-goto" data-day="' + d + '"' + (d === k ? ' aria-current="date"' : '') + ' aria-label="' + B().fmtDate(dt) + ', ' + ST_LABEL[s] + '">' +
        '<small>' + dt.toLocaleDateString('en-AU', { weekday: 'short' }) + '</small><b class="num">' + dt.getDate() + '</b><i>' + (s === 'submitted' ? '✓' : '') + '</i></button>';
    }
    return h + '</div>';
  }
  function submitCard(ds, k) {
    if (ds.state === 'empty') return '';
    const st = S(), t = ds.t, isToday = k === today(), skip = (st.nutrition && st.nutrition.skipDays) || {};
    const items = t.n + (t.n === 1 ? ' item' : ' items');
    let h = '<section class="card submit ' + ds.state + '">';
    if (ds.state === 'submitted') {
      h += '<div class="row-between"><b class="ok">✓ Submitted</b><button class="link" data-act="food-withdraw">Undo submit</button></div>' +
        '<p class="muted small">' + items + ' and ' + t.kcal + ' kcal are on record. You can still edit this day, then submit the changes.</p>';
    } else if (ds.state === 'changed') {
      h += '<b>' + (t.n ? 'Changes not submitted' : 'No food left on this day') + '</b><p class="muted small">On record: ' + ds.rec.t.kcal + ' kcal, ' + Math.round(ds.rec.t.p) + ' g protein.' +
        (t.n ? ' Now: ' + t.kcal + ' kcal, ' + Math.round(t.p) + ' g protein.' : '') + ' The record stays as it was until you submit.</p>';
    } else {
      h += '<b>Not submitted yet</b><p class="muted small">' + items + ', ' + t.kcal + ' kcal. Saved on this phone, but left out of your averages and targets until you submit.</p>';
    }
    if (t.n) h += '<label class="chk"><input type="checkbox" data-food-skip="' + k + '"' + (skip[k] ? ' checked' : '') + '> I didn\'t log everything this day</label>' +
      '<p class="muted small">Tick this and the day is left out of your averages and learned maintenance.</p>';
    if (ds.state !== 'submitted') h += '<button class="btn big" data-act="food-submit">' + (!t.n ? 'Take this day off the record' : ds.state === 'changed' ? 'Submit changes' : 'Submit ' + (isToday ? 'today' : dayName(k))) + '</button>';
    return h + '</section>';
  }
  // Added sugar is a ceiling, not a target, so it is drawn differently from the macros: the bar fills
  // toward a marked limit and turns red past it, and a 7-day strip shows how often you stayed under.
  function sugarBlock(t, tg, k) {
    const b = B(), lim = tg.sugar, v = t.fsug || 0;
    const pct = lim > 0 ? v / lim : 0, state = pct > 1 ? 'over' : pct >= 0.85 ? 'near' : 'ok';
    const scale = Math.max(lim * 1.25, v);   // room past the limit so "over" is visible
    const days = N.sugarDays(S(), N.keyDate(k).getTime() + 12 * 36e5, 7);
    const top = Math.max(lim * 1.4, ...days.map(d => d.fsug));
    const logged = days.filter(d => d.logged && !d.partial), under = logged.filter(d => d.fsug <= lim).length;
    return '<div class="sugar ' + state + '">' +
      '<div class="sugar-head"><span>Added sugar</span><span class="num"><b>' + Math.round(v) + '</b> of ' + lim + ' g limit</span></div>' +
      '<div class="sugar-bar" role="img" aria-label="' + Math.round(v) + ' of ' + lim + ' grams of added sugar"><b style="width:' + Math.min(100, v / scale * 100) + '%"></b><i style="left:' + (lim / scale * 100) + '%"></i></div>' +
      '<div class="sugar-week" aria-hidden="true">' + days.map(d => '<span class="' + (d.draft ? 'draft' : !d.logged ? 'none' : d.fsug > lim ? 'over' : '') + (d.day === k ? ' cur' : '') + '"><b style="height:' + (d.logged || d.draft ? Math.max(4, Math.min(100, d.fsug / top * 100)) : 4) + '%"></b></span>').join('') +
      '<i style="bottom:' + (lim / top * 100) + '%"></i></div>' +
      '<div class="sugar-foot muted small"><span>' + (logged.length ? 'Under the limit ' + under + ' of ' + logged.length + ' complete days' : 'Submitted days are counted here') + '</span>' +
      '<span>Total sugar ' + Math.round(t.sug || 0) + ' g</span></div></div>';
  }
  function entriesHtml(log, k) {
    const b = B();
    if (!log.length) return '<section class="card center"><p class="muted">Nothing logged ' + (k === N.dayKey(Date.now()) ? 'yet today' : 'on this day') + '.</p></section>';
    return MEALS.map(m => {
      const items = log.filter(e => (e.meal || 's') === m[0]);
      if (!items.length) return '';
      const kc = items.reduce((t, e) => t + (e.n.kcal || 0), 0), p = items.reduce((t, e) => t + (e.n.p || 0), 0), fib = items.reduce((t, e) => t + (e.n.fib || 0), 0);
      return '<section class="card meal"><div class="row-between"><div class="eyebrow">' + m[1] + '</div><span class="muted small num">' + Math.round(kc) + ' kcal · ' + Math.round(p) + ' g P · ' + Math.round(fib) + ' g fibre</span></div>' +
        items.map(e => '<button class="li fe" data-act="food-edit" data-id="' + b.esc(e.id) + '"><span><b>' + b.esc(e.name) + '</b><br><small class="muted">' + (e.g != null ? fmtG(e.g) : 'Quick add') + (e.brand ? ' · ' + b.esc(e.brand) : '') + '</small></span>' +
          '<span class="num small">' + Math.round(e.n.kcal) + ' kcal<br><small class="muted">' + Math.round(e.n.p) + ' P · ' + Math.round(e.n.c) + ' C · ' + Math.round(e.n.f) + ' F<br>' + Math.round(e.n.fib || 0) + ' g fibre</small></span></button>').join('') + '</section>';
    }).join('');
  }
  function maintenanceCard(tg) {
    const m = tg.m, b = B();
    const need = [];
    if (m.loggedDays < 10) need.push((10 - m.loggedDays) + ' more submitted days');
    if (m.weighDays < 6) need.push((6 - m.weighDays) + ' more weigh-ins');
    else if (m.span < 10) need.push('weigh-ins spread over 10+ days');
    const g = N.guard(tg.goal, m.rate, m.kg);
    return '<section class="card"><div class="eyebrow">How your targets are set</div>' +
      '<div class="li"><span>Maintenance</span><b class="num">' + m.tdee + ' kcal</b></div>' +
      '<div class="li"><span>Learned from your logging</span><b class="num">' + (m.est ? m.est + ' kcal · ' + Math.round(m.conf * 100) + '% weight' : 'Not yet') + '</b></div>' +
      (need.length ? '<p class="muted small">Needs ' + need.join(' and ') + ' in the last 4 weeks. Until then it uses the Mifflin-St Jeor formula, which is typically within about 10% for most people.</p>'
        : '<p class="muted small">Your average intake on submitted days, corrected for what your weight trend did (about 7,700 kcal per kg). Logging habits are built in: if you under-log consistently, the target adjusts to match.</p>') +
      (g ? '<div class="insight ' + (g.level === 'ok' ? 'good' : 'warn') + '"><p>' + b.esc(g.text) + '</p></div>' : '') + '</section>';
  }

  // ---------------------------------------------------------- add sheet
  function addSheet() {
    const b = B(), q = ui().foodQ || '', tab = ui().foodTab || 'recent';
    let h = '<div class="eyebrow">Add to ' + (day() === N.dayKey(Date.now()) ? 'today' : b.fmtShort(N.keyDate(day()))) + '</div><h2>Add food</h2>' +
      '<input id="food-q" class="search" type="search" placeholder="Search foods, e.g. chicken breast grilled" value="' + b.esc(q) + '" autocomplete="off">' +
      '<div class="btn-row tight"><button class="btn-sm ghost" data-act="food-scan">Scan</button><button class="btn-sm ghost" data-act="food-quick">Quick add</button><button class="btn-sm ghost" data-act="food-new">New food</button></div>' +
      '<button class="btn ghost" data-act="meal-build">' + (S().mealDraft && S().mealDraft.parts.length ? 'Continue building your meal (' + S().mealDraft.parts.length + ')' : 'Build a meal from ingredients') + '</button>';
    h += '<div id="food-results">' + resultsHtml() + '</div>';
    return h;
  }
  function resultsHtml() {
    const b = B(), q = (ui().foodQ || '').trim();
    const forMeal = !!carry().forMeal, editId = forMeal && draft().editId;
    const all = live('foods').filter(f => f.id !== editId), mine = all.filter(f => f.src !== 'recipe');   // a meal can't contain itself
    if (q.length >= 2) {
      const rec = N.recents(live('foodLog'), 40).map(e => findFood(e.foodId)).filter(f => f && f.id !== editId);
      const res = N.search(q, [all, rec, DISHES, dbList()], 40);
      let h = res.map(foodRow).join('') || '<p class="muted small">No match in your foods or the Australian food database.</p>';
      h += '<button class="btn ghost" data-act="food-online">Search packaged foods online</button>';
      if (ui().foodOnline && ui().foodOnline.q === q) h += onlineHtml();
      return h;
    }
    if (forMeal) return '';
    const tab = ui().foodTab || 'recent';
    let h = '<div class="chips">' + [['recent', 'Recent'], ['dishes', 'Dishes'], ['mine', 'My foods'], ['meals', 'Meals']].map(t => '<button class="chipb ' + (tab === t[0] ? 'on' : '') + '" data-act="food-tab" data-t="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>';
    if (tab === 'recent') {
      const rec = N.recents(live('foodLog'), 15);
      h += rec.length ? rec.map(e => '<button class="li pick" data-act="food-pick-recent" data-id="' + b.esc(e.id) + '"><span><b>' + b.esc(e.name) + '</b><br><small class="muted">' + (e.g != null ? 'last: ' + fmtG(e.g) : 'Quick add') + '</small></span><span class="num small muted">' + Math.round(e.n.kcal) + ' kcal</span></button>').join('')
        : '<p class="muted small">Foods you log show up here for one-tap re-adding.</p>';
    } else if (tab === 'dishes') {
      let cat = '';
      h += '<p class="muted small">Typical single serves, worked out from Australian food data. Takeaway portions vary, often by about a third either way.</p>' +
        DISHES.map(f => (f.cat !== cat ? '<div class="eyebrow pad">' + b.esc(cat = f.cat) + '</div>' : '') + foodRow(f)).join('');
    } else if (tab === 'mine') {
      h += mine.length ? mine.slice().sort((a, c) => a.name.localeCompare(c.name)).map(foodRow).join('') : '<p class="muted small">Scanned and custom foods are saved here.</p>';
    } else {
      const meals = live('meals'), built = all.filter(f => f.src === 'recipe').sort((a, c) => a.name.localeCompare(c.name));
      h += built.map(f => '<div class="li"><button class="pick grow" data-act="food-pick" data-id="' + b.esc(f.id) + '"><b>' + b.esc(f.name) + '</b><br><small class="muted">' + Math.round(f.per.kcal * f.serve.g / 100) + ' kcal · ' + dishLine(f) + '</small></button>' +
        '<span><button class="btn-sm ghost" data-act="mb-edit" data-id="' + b.esc(f.id) + '">Edit</button><button class="btn-sm ghost danger" data-act="meal-del" data-id="' + b.esc(f.id) + '" data-confirm="Delete?" aria-label="Delete ' + b.esc(f.name) + '">✕</button></span></div>').join('');
      h += meals.length ? meals.map(m => {
        const kc = m.items.reduce((t, i) => t + i.n.kcal, 0), p = m.items.reduce((t, i) => t + i.n.p, 0);
        return '<div class="li"><span><b>' + b.esc(m.name) + '</b><br><small class="muted">' + m.items.length + ' items · ' + Math.round(kc) + ' kcal · ' + Math.round(p) + ' g P</small></span>' +
          '<span><button class="btn-sm" data-act="meal-add" data-id="' + b.esc(m.id) + '">Add</button><button class="btn-sm ghost danger" data-act="meal-del" data-id="' + b.esc(m.id) + '" data-confirm="Delete?">✕</button></span></div>';
      }).join('') : built.length ? '' : '<p class="muted small">Meals you build from ingredients show up here. You can also save a whole day\'s food as a meal from the Food page.</p>';
    }
    return h;
  }
  function foodRow(f) {
    const b = B();
    return '<button class="li pick" data-act="food-pick" data-id="' + b.esc(f.id) + '"><span><b>' + b.esc(f.name) + '</b><br><small class="muted">' +
      (f.src === 'dish' || f.src === 'recipe' ? dishLine(f) : (f.brand ? b.esc(f.brand) + ' · ' : '') + (f.src === 'db' ? 'AFCD' : f.src === 'off' ? 'Packaged' : 'Mine') + ' · per 100 g: ' + Math.round(f.per.p) + ' P · ' + Math.round(f.per.c) + ' C · ' + Math.round(f.per.f) + ' F · ' + Math.round(f.per.fib) + ' fibre') + '</small></span>' +
      (f.src === 'dish' || f.src === 'recipe' ? '<span class="num small muted">' + Math.round(f.per.kcal * f.serve.g / 100) + '<br><small>kcal/serve</small></span></button>'
        : '<span class="num small muted">' + f.per.kcal + '<br><small>kcal/100g</small></span></button>');
  }
  function dishLine(f) {
    const n = N.scale(f.per, f.serve.g);
    return B().esc(f.serve.label) + ' · ' + Math.round(n.p) + ' P · ' + Math.round(n.c) + ' C · ' + Math.round(n.f) + ' F · ' + Math.round(n.fib) + ' fibre';
  }
  function onlineHtml() {
    const o = ui().foodOnline, b = B();
    if (o.loading) return '<p class="muted small">Searching Open Food Facts…</p>';
    if (o.error) return '<p class="muted small">' + b.esc(o.error) + '</p>';
    return o.items.length ? '<div class="eyebrow pad">Packaged foods (Open Food Facts)</div>' + o.items.map((f, i) => '<button class="li pick" data-act="food-pick-online" data-i="' + i + '"><span><b>' + b.esc(f.name) + '</b><br><small class="muted">' + b.esc(f.brand || '') + ' · per 100 g: ' + Math.round(f.per.p) + ' P · ' + Math.round(f.per.c) + ' C · ' + Math.round(f.per.f) + ' F · ' + Math.round(f.per.fib) + ' fibre</small></span><span class="num small muted">' + f.per.kcal + '<br><small>kcal/100g</small></span></button>').join('')
      : '<p class="muted small">No packaged foods found. Try the brand name, or scan the barcode.</p>';
  }
  function refreshResults() { const el = document.getElementById('food-results'); if (el) el.innerHTML = resultsHtml(); }

  function fetchJson(url, ms) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = setTimeout(() => ctl && ctl.abort(), ms || 9000);
    return fetch(url, ctl ? { signal: ctl.signal } : {}).then(r => { clearTimeout(t); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .catch(e => { clearTimeout(t); throw e; });
  }
  function searchOnline() {
    const q = (ui().foodQ || '').trim();
    if (q.length < 2) return;
    if (!navigator.onLine) { ui().foodOnline = { q, error: 'You\'re offline. The built-in Australian food list still works.' }; return refreshResults(); }
    ui().foodOnline = { q, loading: true }; refreshResults();
    const url = OFF + '/cgi/search.pl?search_terms=' + encodeURIComponent(q) + '&search_simple=1&action=process&json=1&page_size=20&tagtype_0=countries&tag_contains_0=contains&tag_0=australia&fields=' + OFF_FIELDS;
    fetchJson(url, 12000).then(d => {
      const items = (d.products || []).map(p => N.fromOff(p, p.code)).filter(f => f && N.plausible(f.per));
      ui().foodOnline = { q, items };
    }).catch(() => { ui().foodOnline = { q, error: 'Online search didn\'t respond. Open Food Facts limits searches to about 10 a minute: try again shortly, or scan the barcode.' }; })
      .then(() => { if (ui().sheet && (ui().sheet.type === 'food-add' || ui().sheet.type === 'meal-build')) refreshResults(); });
  }

  // ---------------------------------------------------------- amount sheet
  function amountSheet(s) {
    const b = B();
    const f = s.food;
    const editing = s.entryId ? live('foodLog').find(e => e.id === s.entryId) : null;
    if (!f && editing && editing.g == null) return quickSheet(s);
    const d = ui().amt || (ui().amt = { g: editing ? editing.g : f.serve ? f.serve.g : 100, meal: editing ? editing.meal : mealFor(day()), day: editing ? editing.day : null });
    const n = N.entryNutrients(f, +d.g || 0);
    const sv = f.serve && f.serve.g;
    const quick = f.src === 'dish' || f.src === 'recipe'
      ? [[Math.round(sv / 2), '½ serve'], [sv, '1 serve'], [Math.round(sv * 1.5), '1½ serves'], [sv * 2, '2 serves']]
      : [sv ? [sv, '1 serve'] : null, sv ? [sv * 2, '2 serves'] : null, [50], [100], [150], [200]].filter(Boolean);
    return '<div class="eyebrow">' + (f.src === 'db' ? 'Australian Food Composition Database' : f.src === 'off' ? 'Open Food Facts' : f.src === 'dish' ? 'Typical dish · ' + b.esc(f.cat) : f.src === 'recipe' ? 'My meal' : 'My food') + '</div><h2>' + b.esc(f.name) + '</h2>' +
      (f.brand ? '<p class="muted small">' + b.esc(f.brand) + '</p>' : '') +
      '<div class="steppers"><div class="stepper"><label for="amt-g">Amount (grams' + (f.liquid ? ' or mL' : '') + ')</label><div class="st-row"><button data-act="amt-step" data-d="-10" aria-label="Less">−</button>' +
      '<input id="amt-g" type="text" inputmode="decimal" autocomplete="off" value="' + b.esc(d.g) + '"><button data-act="amt-step" data-d="10" aria-label="More">+</button></div></div></div>' +
      '<div class="chips">' + quick.map(q => '<button class="chipb" data-act="amt-set" data-g="' + q[0] + '">' + (q[1] ? q[1] + ' (' + q[0] + ' g)' : q[0] + ' g') + '</button>').join('') + '</div>' +
      '<div id="amt-preview" class="macro-prev">' + previewHtml(n) + '</div>' +
      '<div class="chips">' + MEALS.map(m => '<button class="chipb ' + (d.meal === m[0] ? 'on' : '') + '" data-act="amt-meal" data-m="' + m[0] + '">' + m[1] + '</button>').join('') + '</div>' +
      (editing ? moveField('amt', d.day) : '') +
      (f.src === 'dish' ? dishDetails(f) : f.src === 'recipe' ? mealDetails(f, editing) : '') +
      ((f.src === 'off' || f.src === 'mine') && f.per.sug > 0 ? '<label class="chk small"><input type="checkbox" data-sugar-natural="' + b.esc(f.id) + '"' + (f.sugarNatural ? ' checked' : '') + '> The sugar in this is natural (plain milk, fruit, vegetables), not added</label>' : '') +
      (f.src === 'off' || f.src === 'mine' ? '<label class="field"><span class="small muted">Fibre g per 100 g' + (f.per.fib > 0 ? '' : ' (none recorded, add it if the pack lists it)') + '</span><input id="amt-fib" type="text" inputmode="decimal" autocomplete="off" value="' + (f.per.fib > 0 ? f.per.fib : '') + '"></label>' : '') +
      '<button class="btn big" data-act="amt-save">' + (editing ? 'Save' : 'Add') + '</button>' +
      (editing ? '<button class="btn ghost danger" data-act="food-del" data-id="' + b.esc(editing.id) + '">Delete entry</button>' : '') +
      (f.src !== 'db' && f.src !== 'dish' && f.src !== 'recipe' && !editing ? '<button class="link" data-act="food-serve" data-id="' + b.esc(f.id) + '">Set serve size to this amount</button>' : '') +
      (f.src === 'off' && !N.plausible(f.per) ? '<div class="insight warn"><p>The label\'s energy doesn\'t add up from its protein, carbs and fat. Check the pack before relying on it.</p></div>' : '');
  }
  const previewHtml = n => '<b class="num">' + n.kcal + ' kcal</b><span class="num">' + n.p + ' g protein · ' + n.c + ' g carbs · ' + n.f + ' g fat · ' + n.fib + ' g fibre</span>' +
    '<span class="num">' + Math.round(n.fsug || 0) + ' g added sugar · ' + Math.round(n.sug || 0) + ' g total sugar</span>';
  function dishDetails(f) {
    const b = B();
    return '<details class="dish-parts"><summary>What this estimate assumes</summary><ul>' +
      f.parts.map(p => '<li><span>' + b.esc(p[0].replace(/, no added (fat|salt)$/, '')) + '</span><span class="num">' + p[1] + ' g</span></li>').join('') + '</ul>' +
      (f.note ? '<p class="muted small">' + b.esc(f.note.charAt(0).toUpperCase() + f.note.slice(1)) + '.</p>' : '') +
      '<p class="muted small">Change the amount to match your serve. To swap ingredients or amounts, make your own version.</p><button class="btn ghost" data-act="mb-from-dish" data-id="' + b.esc(f.id) + '">Make my own version</button></details>';
  }

  function mealDetails(f, editing) {
    const b = B();
    return '<details class="dish-parts"><summary>' + f.parts.length + (f.parts.length === 1 ? ' ingredient' : ' ingredients') + ', makes ' + b.num(f.serves) + (f.serves === 1 ? ' serve' : ' serves') + '</summary><ul>' +
      f.parts.map(p => '<li><span>' + b.esc(p.name) + '</span><span class="num">' + fmtG(p.g) + '</span></li>').join('') + '</ul></details>' +
      (editing ? '' : '<button class="btn ghost" data-act="mb-edit" data-id="' + b.esc(f.id) + '">Edit ingredients</button>');
  }

  // ---------------------------------------------------------- build a meal
  // The draft lives in saved state, so closing the app halfway through never loses it.
  const draft = () => S().mealDraft || (S().mealDraft = { editId: null, name: '', serves: '1', cooked: '', parts: [] });
  const shortName = p => p.name.split(',')[0].trim();
  function autoName(parts) {
    const a = parts.map(shortName).filter((x, i, l) => l.indexOf(x) === i).map((x, i) => (i ? x.charAt(0).toLowerCase() + x.slice(1) : x));
    const s = a.length > 3 ? a.slice(0, 2).join(', ') + ' and more' : a.length > 1 ? a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1] : a[0] || '';
    return s.slice(0, 60);
  }
  function mealSummary() {
    const d = draft(), t = N.mealTotals(d.parts), sv = numIn(d.serves) > 0 ? numIn(d.serves) : 1, n = {};
    N.NUTS.forEach(k => { const v = t[k] / sv; n[k] = k === 'kcal' || k === 'na' ? Math.round(v) : Math.round(v * 10) / 10; });
    return '<small class="muted">' + (sv === 1 ? 'Whole meal, ' + fmtG(t.g) + ' of ingredients' : 'Per serve (whole meal ' + Math.round(t.kcal) + ' kcal)') + '</small>' + previewHtml(n);
  }
  function updMeal() {
    const d = draft(), el = document.getElementById('mb-sum'); if (el) el.innerHTML = mealSummary();
    d.parts.forEach((p, i) => { const k = document.getElementById('mb-k-' + i); if (k) k.textContent = partLine(p); });
  }
  const partLine = p => { const n = N.scale(p.per, p.g); return n.kcal + ' kcal · ' + Math.round(n.p) + ' P · ' + Math.round(n.fib) + ' fibre'; };
  function buildSheet() {
    const b = B(), d = draft();
    return '<div class="eyebrow">' + (d.editId ? 'Edit meal' : 'Build a meal') + '</div><h2>' + (d.editId ? b.esc(d.name || 'Meal') : 'Add the ingredients') + '</h2>' +
      d.parts.map((p, i) => '<div class="li part"><span><b>' + b.esc(p.name) + '</b><br><small class="muted num" id="mb-k-' + i + '">' + partLine(p) + '</small></span>' +
        '<span class="part-g"><input id="mb-g-' + i + '" type="text" inputmode="decimal" autocomplete="off" value="' + b.esc(p.g || '') + '" aria-label="Grams of ' + b.esc(p.name) + '"> g <button class="icon-btn sm danger" data-act="mb-del" data-i="' + i + '" aria-label="Remove ' + b.esc(p.name) + '">' + b.ICON.x + '</button></span></div>').join('') +
      '<input id="food-q" class="search" type="search" placeholder="' + (d.parts.length ? 'Add another ingredient' : 'Search ingredients, e.g. rolled oats') + '" value="' + b.esc(ui().foodQ || '') + '" autocomplete="off">' +
      '<div class="btn-row tight"><button class="btn-sm ghost" data-act="food-scan">Scan</button><button class="btn-sm ghost" data-act="food-new">New food</button></div>' +
      '<div id="food-results">' + resultsHtml() + '</div>' +
      (d.parts.length ? '<div class="gform"><label class="field"><span class="small muted">Makes how many serves</span><input id="mb-serves" type="text" inputmode="decimal" autocomplete="off" value="' + b.esc(d.serves) + '"></label>' +
        '<label class="field"><span class="small muted">Cooked weight g (optional)</span><input id="mb-cooked" type="text" inputmode="decimal" autocomplete="off" value="' + b.esc(d.cooked) + '"></label></div>' +
        '<p class="muted small">Weigh ingredients the way they\'re listed: raw amounts for raw foods, cooked for cooked. Cooked weight only matters if you weigh your portion from the pot.</p>' +
        '<label class="field"><span class="small muted">Meal name</span><input id="mb-name" type="text" maxlength="60" autocomplete="off" value="' + b.esc(d.name) + '" placeholder="' + b.esc(autoName(d.parts)) + '"></label>' +
        '<div id="mb-sum" class="macro-prev">' + mealSummary() + '</div>' +
        '<button class="btn big" data-act="mb-save" data-log="1">Save and choose portion</button>' +
        '<div class="btn-row"><button class="btn ghost" data-act="mb-save">Save for later</button><button class="btn ghost danger" data-act="mb-clear" data-confirm="Tap again to discard">' + (d.editId ? 'Discard changes' : 'Discard') + '</button></div>' : '');
  }
  function addPart(f) {
    const d = draft(), per = B().clone(f.per); if (f.sugarNatural) per.fsug = 0;
    d.parts.push({ foodId: f.id, name: f.name, brand: f.brand || '', g: f.serve && f.serve.g ? f.serve.g : 100, per });
    ui().foodQ = ''; ui().foodOnline = null; B().save(); B().sheet('meal-build', { forMeal: true });
    const i = document.getElementById('mb-g-' + (d.parts.length - 1)); if (i) { i.focus(); if (i.select) i.select(); }
  }
  const openBuilder = () => { ui().foodQ = ''; ui().foodOnline = null; B().sheet('meal-build', { forMeal: true }); };
  // Scanning or typing in a new food from the builder comes back to the builder.
  const carry = () => (ui().sheet && ui().sheet.forMeal ? { forMeal: true } : {});
  // Opening another meal must not silently replace one that's half built.
  function startDraft(d) {
    const cur = S().mealDraft;
    const busy = cur && cur.parts.length;
    if (busy && !(d.editId && cur.editId === d.editId)) { openBuilder(); return B().toast('Finish or discard this meal first'); }
    if (!busy) S().mealDraft = d;
    B().save(); openBuilder();
  }

  const moveField = (id, k) => '<label class="field"><span class="small muted">Day</span><input id="' + id + '-day" type="date" max="' + today() + '" value="' + B().esc(k || today()) + '"></label>';
  const validDay = k => /^\d{4}-\d\d-\d\d$/.test(k || '') && k <= today();
  function quickSheet(s) {
    const b = B(), editing = s && s.entryId ? live('foodLog').find(e => e.id === s.entryId) : null;
    const d = ui().qa || (ui().qa = editing ? { name: editing.name, kcal: editing.n.kcal, p: editing.n.p, c: editing.n.c, f: editing.n.f, fib: editing.n.fib || '', fsug: editing.n.fsug || '', meal: editing.meal, day: editing.day } : { name: '', kcal: '', p: '', c: '', f: '', fib: '', fsug: '', meal: mealFor(day()) });
    const fld = (id, label, v) => '<label class="field"><span class="small muted">' + label + '</span><input id="qa-' + id + '" type="text" inputmode="decimal" autocomplete="off" value="' + b.esc(v) + '"></label>';
    return '<div class="eyebrow">Quick add</div><h2>' + (editing ? 'Edit entry' : 'Just the numbers') + '</h2>' +
      '<label class="field"><span class="small muted">Name (optional)</span><input id="qa-name" type="text" maxlength="40" value="' + b.esc(d.name) + '" placeholder="e.g. Restaurant dinner"></label>' +
      '<div class="gform">' + fld('kcal', 'Calories', d.kcal) + fld('p', 'Protein g', d.p) + fld('c', 'Carbs g', d.c) + fld('f', 'Fat g', d.f) + fld('fib', 'Fibre g', d.fib) + fld('fsug', 'Added sugar g', d.fsug) + '</div>' +
      '<div class="chips">' + MEALS.map(m => '<button class="chipb ' + (d.meal === m[0] ? 'on' : '') + '" data-act="qa-meal" data-m="' + m[0] + '">' + m[1] + '</button>').join('') + '</div>' +
      (editing ? moveField('qa', d.day) : '') +
      '<button class="btn big" data-act="qa-save"' + (editing ? ' data-id="' + b.esc(editing.id) + '"' : '') + '>' + (editing ? 'Save' : 'Add') + '</button>' +
      (editing ? '<button class="btn ghost danger" data-act="food-del" data-id="' + b.esc(editing.id) + '">Delete entry</button>' : '') +
      '<p class="muted small">Leave calories empty to work them out from protein, carbs, fat and fibre.</p>';
  }

  // ---------------------------------------------------------- new food
  function newFoodSheet(s) {
    const b = B(), d = ui().nf || (ui().nf = { name: '', brand: '', basis: '100', serveG: '', kcal: '', p: '', c: '', f: '', fib: '', sug: '', natural: false, barcode: s.barcode || '' });
    const fld = (id, label, v, mode) => '<label class="field"><span class="small muted">' + label + '</span><input id="nf-' + id + '" type="text" inputmode="' + (mode || 'decimal') + '" autocomplete="off" value="' + b.esc(v) + '"></label>';
    return '<div class="eyebrow">New food</div><h2>From the label</h2>' +
      (d.barcode ? '<p class="muted small">Barcode ' + b.esc(d.barcode) + ' wasn\'t found online. Add it once and it\'s saved on this phone.</p>' : '') +
      '<label class="field"><span class="small muted">Name</span><input id="nf-name" type="text" maxlength="60" value="' + b.esc(d.name) + '"></label>' +
      '<label class="field"><span class="small muted">Brand (optional)</span><input id="nf-brand" type="text" maxlength="40" value="' + b.esc(d.brand) + '"></label>' +
      '<div class="chips">' + [['100', 'Per 100 g'], ['serve', 'Per serve']].map(x => '<button class="chipb ' + (d.basis === x[0] ? 'on' : '') + '" data-act="nf-basis" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="gform">' + (d.basis === 'serve' ? fld('serveG', 'Serve size g', d.serveG) : '') + fld('kcal', 'Calories', d.kcal) + fld('p', 'Protein g', d.p) + fld('c', 'Carbs g', d.c) + fld('f', 'Fat g', d.f) + fld('fib', 'Fibre g', d.fib) + fld('sug', 'Sugars g', d.sug) + '</div>' +
      '<label class="chk small"><input type="checkbox" id="nf-natural"' + (d.natural ? ' checked' : '') + '> The sugar is natural (plain milk, fruit), not added</label>' +
      '<p class="muted small">Australian labels list energy in kJ: divide by 4.184 for calories (e.g. 1,000 kJ = 239 kcal). Use the per-100 g column where you can.</p>' +
      '<button class="btn big" data-act="nf-save">Save food</button>';
  }

  // ---------------------------------------------------------- barcode scanner
  let scan = null;
  function scanSheet() {
    const b = B(), sup = 'BarcodeDetector' in window;
    return '<div class="eyebrow">Barcode</div><h2>Scan a packet</h2>' +
      (sup ? '<div class="scanbox"><video id="scan-v" playsinline muted></video><i class="scanline"></i></div><p class="muted small" id="scan-msg">Point the camera at the barcode.</p>'
        : '<p class="muted small">This browser can\'t read barcodes from the camera. Type the numbers under the barcode instead.</p>') +
      '<div class="row-gap"><input id="scan-code" type="text" inputmode="numeric" placeholder="Barcode numbers" autocomplete="off"><button class="btn-sm" data-act="scan-go">Look up</button></div>';
  }
  function scanAttach() {
    const v = document.getElementById('scan-v');
    const open = ui().sheet && ui().sheet.type === 'food-scan';
    if (!open) return scanStop();
    if (!v || !('BarcodeDetector' in window)) return;
    if (!scan) {
      scan = { stream: null, timer: null, det: null, busy: false };
      let det;
      try { det = new window.BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] }); } catch (e) { det = null; }
      scan.det = det;
      navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }).then(stream => {
        if (!scan) { stream.getTracks().forEach(t => t.stop()); return; }
        scan.stream = stream; scanAttach();
      }).catch(() => { const m = document.getElementById('scan-msg'); if (m) m.textContent = 'Camera unavailable. Type the barcode numbers instead.'; });
      return;
    }
    if (scan.stream && v.srcObject !== scan.stream) { v.srcObject = scan.stream; v.play().catch(() => {}); }
    if (!scan.timer && scan.det) {
      scan.timer = setInterval(() => {
        const vv = document.getElementById('scan-v');
        if (!scan || scan.busy || !vv || vv.readyState < 2) return;
        scan.busy = true;
        scan.det.detect(vv).then(codes => {
          if (scan) scan.busy = false;
          const c = codes && codes[0] && codes[0].rawValue;
          if (c) { try { navigator.vibrate && navigator.vibrate(60); } catch (e) { /* ignore */ } lookup(c); }
        }).catch(() => { if (scan) scan.busy = false; });
      }, 250);
    }
  }
  function scanStop() {
    if (!scan) return;
    clearInterval(scan.timer);
    if (scan.stream) scan.stream.getTracks().forEach(t => t.stop());
    scan = null;
  }
  function lookup(code) {
    code = String(code).replace(/\D/g, '');
    if (code.length < 8) return B().toast('That doesn\'t look like a barcode');
    scanStop();
    const mine = live('foods').find(f => f.barcode === code);
    if (mine) return openAmount(mine);
    B().toast('Looking up ' + code + '…');
    fetchJson(OFF + '/api/v2/product/' + code + '.json?fields=' + OFF_FIELDS, 9000).then(d => {
      const f = d && d.status === 1 ? N.fromOff(d.product, code) : null;
      if (!f) { ui().nf = null; B().sheet('food-new', Object.assign({ barcode: code }, carry())); return B().toast('Not in Open Food Facts yet. Add it from the label'); }
      S().foods.push(touch(f)); B().save();
      openAmount(f);
    }).catch(() => { ui().nf = null; B().sheet('food-new', Object.assign({ barcode: code }, carry())); B().toast(navigator.onLine ? 'Lookup failed. Add it from the label' : 'You\'re offline. Add it from the label'); });
  }

  // ---------------------------------------------------------- saving
  function openAmount(f, entryId) { if (carry().forMeal) return addPart(f); ui().amt = null; B().sheet('food-amount', { food: f, entryId: entryId || null }); }
  function addEntry(f, g, meal) {
    const k = day();
    const e = touch({ id: 'fl-' + B().uid(), at: atFor(k), day: k, meal, foodId: f.id, name: f.name, brand: f.brand || '', g: Math.round(g * 10) / 10, n: N.entryNutrients(f, g) });
    S().foodLog.push(e);
    return e;
  }
  const numIn = v => { const x = parseFloat(String(v == null ? '' : v).replace(',', '.')); return isFinite(x) ? x : null; };

  function targetsSheet() {
    const b = B(), st = S(), p = st.profile || {}, ns = st.nutrition || {};
    const sg0 = ns.sugarGoal || 'who10';
    const d = ui().tgt || (ui().tgt = { sex: p.sex || 'm', birthYear: p.birthYear || '', heightCm: p.heightCm || '', activity: p.activity || 1.55, goal: ns.goal || 'recomp', proteinPerKg: ns.proteinPerKg || 1.8, kcalManual: ns.kcalManual || '',
      sugarMode: typeof sg0 === 'number' ? 'own' : sg0, sugarG: typeof sg0 === 'number' ? sg0 : '' });
    const kg = N.latestWeight(st.weighIns, st.deleted, st.settings && st.settings.bodyweight);
    const tmp = { profile: { sex: d.sex, birthYear: +d.birthYear, heightCm: +d.heightCm, activity: +d.activity }, nutrition: { goal: d.goal, proteinPerKg: +d.proteinPerKg, kcalManual: +d.kcalManual || null, skipDays: ns.skipDays }, weighIns: st.weighIns, foodLog: st.foodLog, foodDays: st.foodDays, deleted: st.deleted, settings: st.settings };
    const tg = N.targets(tmp, Date.now());
    return '<div class="eyebrow">Food targets</div><h2>About you</h2>' +
      '<div class="chips">' + [['m', 'Male'], ['f', 'Female']].map(x => '<button class="chipb ' + (d.sex === x[0] ? 'on' : '') + '" data-act="tgt-set" data-k="sex" data-v="' + x[0] + '">' + x[1] + '</button>').join('') + '</div>' +
      '<div class="gform"><label class="field"><span class="small muted">Birth year</span><input id="tgt-birthYear" type="text" inputmode="numeric" value="' + b.esc(d.birthYear) + '"></label>' +
      '<label class="field"><span class="small muted">Height cm</span><input id="tgt-heightCm" type="text" inputmode="numeric" value="' + b.esc(d.heightCm) + '"></label></div>' +
      '<div class="li"><span>Weight (7-day average)</span><b class="num">' + (kg ? kg + ' kg' : '<button class="link" data-act="nav" data-v="weight">Log a weigh-in</button>') + '</b></div>' +
      '<div class="eyebrow pad">Daily activity outside the gym</div>' + N.ACTIVITY.map(a => '<button class="li pick ' + (+d.activity === a.v ? 'picked' : '') + '" data-act="tgt-set" data-k="activity" data-v="' + a.v + '"><span><b>' + a.label + '</b><br><small class="muted">' + a.desc + '</small></span><span>' + (+d.activity === a.v ? '✓' : '') + '</span></button>').join('') +
      '<div class="eyebrow pad">Goal</div><div class="chips wrap">' + Object.keys(N.GOALS).map(g => '<button class="chipb ' + (d.goal === g ? 'on' : '') + '" data-act="tgt-set" data-k="goal" data-v="' + g + '">' + N.GOALS[g].label + '</button>').join('') + '</div>' +
      '<div class="eyebrow pad">Protein per kg of bodyweight</div><div class="chips">' + [1.6, 1.8, 2.0, 2.2].map(v => '<button class="chipb ' + (+d.proteinPerKg === v ? 'on' : '') + '" data-act="tgt-set" data-k="proteinPerKg" data-v="' + v + '">' + v.toFixed(1) + ' g</button>').join('') + '</div>' +
      '<p class="muted small">1.6 g/kg is where extra protein stopped adding muscle in the largest meta-analysis (49 trials); the upper end of its confidence range was about 2.2. 1.8 leaves room for logging error.</p>' +
      sugarGoalHtml(d, tg) +
      '<label class="field"><span class="small muted">Fixed calorie target (optional, overrides the estimate)</span><input id="tgt-kcalManual" type="text" inputmode="numeric" value="' + b.esc(d.kcalManual) + '" placeholder="leave empty to auto-adjust"></label>' +
      '<div class="insight" id="tgt-preview">' + (tg.ready ? '<b>' + tg.kcal + ' kcal · ' + tg.p + ' g protein · ' + tg.c + ' g carbs · ' + tg.f + ' g fat</b><p>Maintenance estimate ' + tg.m.tdee + ' kcal. It updates itself from your logging and weigh-ins.</p>' : '<p>Fill in birth year and height, and log a weigh-in, to see targets.</p>') + '</div>' +
      '<button class="btn big" data-act="tgt-save">Save targets</button>';
  }

  function sugarGoalHtml(d, tg) {
    const b = B(), kcal = tg.ready ? tg.kcal : 2400;
    const w = N.week(S(), Date.now());
    const opts = [['who10', 'Under 10% of calories', N.sugarLimit('who10', kcal) + ' g'], ['who5', 'Under 5% of calories', N.sugarLimit('who5', kcal) + ' g'], ['own', 'My own limit', '']];
    return '<div class="eyebrow pad">Added sugar limit</div>' +
      opts.map(o => '<button class="li pick ' + (d.sugarMode === o[0] ? 'picked' : '') + '" data-act="tgt-set" data-k="sugarMode" data-v="' + o[0] + '"><span><b>' + o[1] + '</b>' +
        (o[0] === 'who10' ? '<br><small class="muted">WHO\'s main recommendation</small>' : o[0] === 'who5' ? '<br><small class="muted">WHO: further benefit if you can</small>' : '') + '</span><span class="num">' + (d.sugarMode === o[0] ? '✓ ' : '') + o[2] + '</span></button>').join('') +
      (d.sugarMode === 'own' ? '<label class="field"><span class="small muted">Grams of added sugar a day</span><input id="tgt-sugarG" type="text" inputmode="numeric" value="' + b.esc(d.sugarG) + '" placeholder="' + (w.fsug ? Math.max(10, Math.round(w.fsug * 0.8)) : 40) + '"></label>' : '') +
      '<p class="muted small">' + (w.fsug != null ? 'Your average over the last week: ' + w.fsug + ' g a day. ' : '') +
      'Counts added sugar, honey, syrups and juice. The sugar in whole fruit, vegetables and plain milk isn\'t limited. Packaged foods count all their label sugar unless you mark it natural.</p>';
  }

  // Older entries were logged before sugar was tracked: fill it in where the food is still known.
  let backfilled = false;
  function backfillSugar() {
    if (backfilled) return; backfilled = true;
    let changed = 0;
    live('foodLog').forEach(e => {
      if (e.n && e.n.sug == null && e.g > 0) {
        const f = findFood(e.foodId);
        if (f && f.per.sug != null) { const n = N.entryNutrients(f, e.g); e.n.sug = n.sug; e.n.fsug = n.fsug; touch(e); changed++; }
      }
    });
    if (!changed) return;
    // Days put on record automatically by the update should carry the filled-in sugar too.
    const st = S(); (st.foodDays || []).filter(r => r.auto && !r.open).forEach(r => N.submitDay(st, r.day, r.at, true));
    B().save();
  }

  // ---------------------------------------------------------- wiring
  X.views.food = () => { backfillSugar(); return viewFood(); };
  X.sheets['food-add'] = addSheet;
  X.sheets['meal-build'] = buildSheet;
  X.sheets['food-amount'] = amountSheet;
  X.sheets['food-quick'] = quickSheet;
  X.sheets['food-new'] = newFoodSheet;
  X.sheets['food-scan'] = scanSheet;
  X.sheets['food-targets'] = targetsSheet;
  X.sheets['meal-save'] = () => '<div class="eyebrow">Save as meal</div><h2>Name this meal</h2><label class="field"><span class="small muted">Name</span><input id="meal-name" type="text" maxlength="40" placeholder="e.g. Usual breakfast"></label>' +
    '<p class="muted small">Saves every item logged on this day. Add them all again later in one tap.</p><button class="btn big" data-act="meal-save">Save meal</button>';
  X.afterRender.push(scanAttach);

  Object.assign(X.actions, {
    'food-day': ds => { goDay(N.addDays(day(), +ds.d)); B().render(); },
    'food-goto': ds => { goDay(ds.day); if (ui().view === 'food') B().render(); else B().setView('food'); },
    'food-submit': () => {
      const k = day(), st = S(), r = N.submitDay(st, k, Date.now());
      B().save(); B().render(); submitted();
      B().toast(r.open ? 'Taken off the record' : 'Food submitted for ' + dayName(k));
    },
    'food-withdraw': () => { N.withdrawDay(S(), day(), Date.now()); B().save(); B().render(); submitted(); B().toast('No longer on record. Your entries are still here'); },
    'food-add': () => { ui().foodQ = ''; ui().foodOnline = null; B().sheet('food-add'); },
    'food-tab': ds => { ui().foodTab = ds.t; refreshResults(); },
    'food-online': searchOnline,
    'food-pick': ds => { const f = findFood(ds.id); if (f) openAmount(f); },
    'food-pick-online': ds => {
      const f = ui().foodOnline.items[+ds.i]; if (!f) return;
      if (!live('foods').some(x => x.id === f.id)) { S().foods.push(touch(f)); B().save(); }
      openAmount(f);
    },
    'food-pick-recent': ds => {
      const e = live('foodLog').find(x => x.id === ds.id); if (!e) return;
      const f = findFood(e.foodId);
      if (f) { ui().amt = { g: e.g, meal: mealFor(day()) }; return B().sheet('food-amount', { food: f }); }
      // quick-add entry: repeat it as is
      S().foodLog.push(touch({ id: 'fl-' + B().uid(), at: atFor(day()), day: day(), meal: mealFor(day()), foodId: null, name: e.name, g: null, n: B().clone(e.n) }));
      B().save(); B().closeSheet(); B().toast('Added ' + e.name);
    },
    'food-edit': ds => {
      const e = live('foodLog').find(x => x.id === ds.id); if (!e) return;
      if (e.g == null) { ui().qa = null; return B().sheet('food-quick', { entryId: e.id }); }
      const f = findFood(e.foodId) || { id: e.foodId, name: e.name, brand: e.brand, src: 'log', per: N.scale(e.n, e.g > 0 ? 100 * 100 / e.g : 0) };
      ui().amt = { g: e.g, meal: e.meal, day: e.day };
      // A meal may have been edited since: re-portion what was actually logged.
      if (f.src === 'recipe' && e.g > 0) { const per = {}; N.NUTS.forEach(k => { per[k] = (+e.n[k] || 0) * 100 / e.g; }); return B().sheet('food-amount', { food: Object.assign({}, f, { name: e.name, per }), entryId: e.id }); }
      B().sheet('food-amount', { food: f, entryId: e.id });
    },
    'amt-step': ds => { const d = ui().amt; d.g = Math.max(0, (numIn(d.g) || 0) + +ds.d); updAmt(); },
    'amt-set': ds => { ui().amt.g = +ds.g; updAmt(); },
    'amt-meal': ds => { ui().amt.meal = ds.m; B().render(); },
    'amt-save': () => {
      const s = ui().sheet, d = ui().amt, g = numIn(d.g);
      if (!(g > 0 && g <= 5000)) return B().toast('Enter an amount in grams');
      if (s.entryId) {
        const e = live('foodLog').find(x => x.id === s.entryId);
        if (e) { e.g = Math.round(g * 10) / 10; e.meal = d.meal; e.n = N.entryNutrients(s.food, g); moveTo(e, d.day); touch(e); }
      } else addEntry(s.food, g, d.meal);
      B().save(); ui().amt = null; B().closeSheet();
      if (!s.entryId) B().toast('Added ' + s.food.name);
    },
    'food-serve': ds => {
      const f = live('foods').find(x => x.id === ds.id), g = numIn(ui().amt.g);
      if (f && g > 0) { f.serve = { g, label: g + ' g' }; touch(f); B().save(); B().toast('Serve set to ' + g + ' g'); B().render(); }
    },
    'food-del': ds => {
      const e = live('foodLog').find(x => x.id === ds.id); ui().foodUndo = e ? B().clone(e) : null;
      S().deleted.push(ds.id); B().save(); B().closeSheet(); B().toast('Entry deleted', 'Undo', 'food-undel');
    },
    // Deleted ids stay deleted when copies merge, so undo puts the entry back under a new id.
    'food-undel': () => {
      const e = ui().foodUndo; if (!e) return;
      ui().foodUndo = null; e.id = 'fl-' + B().uid(); S().foodLog.push(touch(e)); B().save(); B().render();
    },
    'food-quick': () => { ui().qa = null; B().sheet('food-quick'); },
    'qa-meal': ds => { ui().qa.meal = ds.m; B().render(); },
    'qa-save': ds => {
      const d = ui().qa, p = numIn(d.p) || 0, c = numIn(d.c) || 0, f = numIn(d.f) || 0, fib = Math.max(0, numIn(d.fib) || 0);
      let kcal = numIn(d.kcal); if (kcal == null) kcal = p * 4 + c * 4 + f * 9 + fib * 2;
      if (!(kcal > 0 && kcal < 10000)) return B().toast('Enter calories, or protein, carbs and fat');
      const fs = Math.max(0, numIn(d.fsug) || 0);
      if (fs * 4 > kcal + 5) return B().toast('Added sugar is more than the calories allow. Check the numbers');
      if (fib > 150 || fib * 2 > kcal + 5) return B().toast('Fibre is more than the calories allow. Check the numbers');
      const n = { kcal: Math.round(kcal), p, c, f, fib, na: 0, sat: 0, alc: 0, sug: fs, fsug: fs };
      if (ds.id) { const e = live('foodLog').find(x => x.id === ds.id); if (e) { e.n = n; e.name = d.name.trim() || 'Quick add'; e.meal = d.meal; moveTo(e, d.day); touch(e); } }
      else S().foodLog.push(touch({ id: 'fl-' + B().uid(), at: atFor(day()), day: day(), meal: d.meal, foodId: null, name: d.name.trim() || 'Quick add', g: null, n }));
      B().save(); ui().qa = null; B().closeSheet(); B().toast(ds.id ? 'Saved' : 'Added');
    },
    'food-new': () => { ui().nf = null; B().sheet('food-new', carry()); },
    'nf-basis': ds => { ui().nf.basis = ds.v; B().render(); },
    'nf-save': () => {
      const d = ui().nf, name = (d.name || '').trim();
      if (!name) return B().toast('Give the food a name');
      const sg = d.basis === 'serve' ? numIn(d.serveG) : 100;
      if (!(sg > 0)) return B().toast('Enter the serve size in grams');
      const k = 100 / sg, p = (numIn(d.p) || 0) * k, c = (numIn(d.c) || 0) * k, fat = (numIn(d.f) || 0) * k, fib = (numIn(d.fib) || 0) * k, sug = (numIn(d.sug) || 0) * k;
      if (sug > c + 0.5 && c > 0) return B().toast('Sugars can\'t be more than carbohydrate. Check the label');
      let kcal = numIn(d.kcal); kcal = kcal == null ? p * 4 + c * 4 + fat * 9 + fib * 2 : kcal * k;
      if (!(kcal >= 0 && kcal <= 950)) return B().toast('Those numbers are above what any food can have per 100 g. Check per serve vs per 100 g');
      const r1 = v => Math.round(v * 10) / 10;
      const f = touch({ id: 'my:' + B().uid(), src: 'mine', name, brand: (d.brand || '').trim(), barcode: d.barcode || undefined,
        per: { kcal: Math.round(kcal), p: r1(p), c: r1(c), f: r1(fat), fib: r1(fib), na: 0, sat: 0, alc: 0, sug: r1(sug), fsug: d.natural ? 0 : r1(sug) },
        sugarNatural: !!d.natural, serve: d.basis === 'serve' ? { g: sg, label: sg + ' g' } : null });
      S().foods.push(f); B().save(); ui().nf = null; openAmount(f);
    },
    'food-scan': () => B().sheet('food-scan', carry()),
    'scan-go': () => { const i = document.getElementById('scan-code'); if (i) lookup(i.value); },
    'food-copy': ds => {
      const src = live('foodLog').filter(e => e.day === ds.from);
      src.forEach(e => S().foodLog.push(touch({ id: 'fl-' + B().uid(), at: atFor(day()), day: day(), meal: e.meal, foodId: e.foodId, name: e.name, brand: e.brand, g: e.g, n: B().clone(e.n) })));
      B().save(); B().render(); B().toast('Copied ' + src.length + ' items. Edit anything that changed');
    },
    'meal-save-open': () => B().sheet('meal-save'),
    'meal-save': () => {
      const i = document.getElementById('meal-name'), name = i && i.value.trim();
      if (!name) return B().toast('Name the meal');
      const items = live('foodLog').filter(e => e.day === day()).map(e => ({ foodId: e.foodId, name: e.name, brand: e.brand, g: e.g, meal: e.meal, n: B().clone(e.n) }));
      S().meals.push(touch({ id: 'meal-' + B().uid(), name, items })); B().save(); B().closeSheet(); B().toast('Meal saved');
    },
    'meal-add': ds => {
      const m = live('meals').find(x => x.id === ds.id); if (!m) return;
      m.items.forEach(it => S().foodLog.push(touch({ id: 'fl-' + B().uid(), at: atFor(day()), day: day(), meal: it.meal || mealFor(day()), foodId: it.foodId, name: it.name, brand: it.brand, g: it.g, n: B().clone(it.n) })));
      B().save(); B().closeSheet(); B().toast('Added ' + m.name);
    },
    'meal-del': ds => { S().deleted.push(ds.id); B().save(); refreshResults(); },
    'meal-build': openBuilder,
    'mb-del': ds => { draft().parts.splice(+ds.i, 1); B().save(); B().render(); },
    'mb-clear': () => { S().mealDraft = null; B().save(); B().closeSheet(); B().toast('Discarded'); },
    'mb-edit': ds => {
      const f = live('foods').find(x => x.id === ds.id); if (!f) return;
      startDraft({ editId: f.id, name: f.name, serves: String(f.serves), cooked: f.cooked ? String(f.cooked) : '', parts: B().clone(f.parts) });
    },
    'mb-from-dish': ds => {
      const f = findFood(ds.id); if (!f) return;
      const parts = f.parts.map(p => { const d = dbList().find(x => x.name === p[0]); return d && { foodId: d.id, name: d.name, brand: '', g: p[1], per: B().clone(d.per) }; }).filter(Boolean);
      startDraft({ editId: null, name: 'My ' + f.name.charAt(0).toLowerCase() + f.name.slice(1), serves: '1', cooked: '', parts });
    },
    'mb-save': ds => {
      const d = draft(), sv = numIn(d.serves), ck = String(d.cooked).trim() === '' ? 0 : numIn(d.cooked);
      if (!d.parts.length) return B().toast('Add an ingredient first');
      const bad = d.parts.find(p => !(p.g > 0 && p.g <= 20000)); if (bad) return B().toast('Enter the grams for ' + shortName(bad));
      if (!(sv > 0 && sv <= 100)) return B().toast('Enter how many serves it makes');
      const raw = N.mealTotals(d.parts).g;
      if (ck == null || (ck && (ck < raw * 0.2 || ck > raw * 5))) return B().toast('Check the cooked weight: ingredients weigh ' + Math.round(raw) + ' g');
      const old = d.editId && live('foods').find(x => x.id === d.editId);
      const f = Object.assign(old || { id: 'meal:' + B().uid(), src: 'recipe', brand: '' }, N.mealFood(B().clone(d.parts), sv, ck), { name: d.name.trim() || autoName(d.parts) });
      touch(f); if (!old) S().foods.push(f);
      S().mealDraft = null; B().save(); ui().amt = null;
      if (ds.log) { B().sheet('food-amount', { food: f, entryId: null }); return B().toast('Meal saved'); }
      ui().foodTab = 'meals'; B().closeSheet(); B().toast('Saved under Add food, Meals');
    },
    'food-targets': () => { ui().tgt = null; B().sheet('food-targets'); },
    'tgt-set': ds => { ui().tgt[ds.k] = ds.k === 'sex' || ds.k === 'goal' || ds.k === 'sugarMode' ? ds.v : +ds.v; B().render(); },
    'tgt-save': () => {
      const d = ui().tgt, st = S();
      const by = +d.birthYear, cm = +d.heightCm, yr = new Date().getFullYear();
      if (!(by > yr - 100 && by < yr - 14)) return B().toast('Enter your birth year');
      if (!(cm > 120 && cm < 230)) return B().toast('Enter your height in cm');
      st.profile = touch({ sex: d.sex, birthYear: by, heightCm: cm, activity: +d.activity });
      let sugarGoal = d.sugarMode;
      if (d.sugarMode === 'own') { sugarGoal = Math.round(+d.sugarG); if (!(sugarGoal >= 5 && sugarGoal <= 300)) return B().toast('Enter a daily added-sugar limit between 5 and 300 g'); }
      // One goal everywhere: a dated gain plan belongs to the 'gain' goal only, and restarts if you come back to it.
      if (st.weightGoal && d.goal !== N.goalOf(st)) { st.deleted.push(st.weightGoal.id); st.weightGoal = null; }
      st.nutrition = touch(Object.assign({}, st.nutrition || {}, { goal: d.goal, proteinPerKg: +d.proteinPerKg, kcalManual: +d.kcalManual > 0 ? +d.kcalManual : null, sugarGoal }));
      B().save(); ui().tgt = null; B().closeSheet(); B().toast('Targets saved');
    }
  });
  const submitted = () => { if (window.B3Remind) window.B3Remind.sync(); };
  function moveTo(e, k) { if (validDay(k) && k !== e.day) { e.day = k; e.at = atFor(k); } }
  function updAmt() {
    const s = ui().sheet, d = ui().amt;
    const i = document.getElementById('amt-g'); if (i && document.activeElement !== i) i.value = d.g;
    const p = document.getElementById('amt-preview'); if (p) p.innerHTML = previewHtml(N.entryNutrients(s.food, numIn(d.g) || 0));
  }
  let qT = null;
  X.inputs.push(t => {
    if (t.id === 'food-q') { ui().foodQ = t.value; clearTimeout(qT); qT = setTimeout(refreshResults, 120); return true; }
    if (t.id === 'amt-g' && ui().amt) { ui().amt.g = t.value; updAmt(); return true; }
    if (t.id === 'amt-fib' && ui().sheet && ui().sheet.food) {
      const v = numIn(t.value) || 0, sf = ui().sheet.food, f = live('foods').find(x => x.id === sf.id);
      if (!(v >= 0 && v <= 100)) return true;
      [sf, f].forEach(x => { if (x) x.per = Object.assign({}, x.per, { fib: Math.round(v * 10) / 10 }); });
      if (f) { touch(f); B().save(); }
      updAmt(); return true;
    }
    if (t.id && t.id.indexOf('mb-') === 0 && S().mealDraft) {
      const d = S().mealDraft;
      if (t.id === 'mb-name') d.name = t.value; else if (t.id === 'mb-serves') d.serves = t.value; else if (t.id === 'mb-cooked') d.cooked = t.value;
      else if (t.id.indexOf('mb-g-') === 0 && d.parts[+t.id.slice(5)]) d.parts[+t.id.slice(5)].g = numIn(t.value) || 0;
      updMeal(); B().saveSoon(); return true;
    }
    if (t.id && t.id.indexOf('qa-') === 0 && ui().qa) { ui().qa[t.id.slice(3)] = t.value; return true; }
    if (t.id && t.id.indexOf('nf-') === 0 && ui().nf) { ui().nf[t.id.slice(3)] = t.value; return true; }
    if (t.id && t.id.indexOf('tgt-') === 0 && ui().tgt) {
      ui().tgt[t.id.slice(4)] = t.value;
      return true;
    }
    return false;
  });
  X.changes.push(t => {
    if (t.id === 'food-date') { if (validDay(t.value)) goDay(t.value); B().render(); return true; }
    if (t.id === 'amt-day' && ui().amt) { ui().amt.day = t.value; return true; }
    if (t.id === 'qa-day' && ui().qa) { ui().qa.day = t.value; return true; }
    if (t.dataset.sugarNatural) {
      const f = live('foods').find(x => x.id === t.dataset.sugarNatural);
      if (f) { f.sugarNatural = t.checked; touch(f); B().save(); updAmt(); }
      return true;
    }
    if (t.id === 'nf-natural' && ui().nf) { ui().nf.natural = t.checked; return true; }
    if (t.dataset.foodSkip) {
      const st = S(), k = t.dataset.foodSkip;
      const ns = st.nutrition = touch(Object.assign({}, st.nutrition || {}));
      ns.skipDays = Object.assign({}, ns.skipDays || {});
      if (t.checked) ns.skipDays[k] = 1; else delete ns.skipDays[k];
      B().save(); return true;
    }
    if (t.id && t.id.indexOf('tgt-') === 0 && ui().tgt) { B().render(); return true; }
    return false;
  });
  // The app can sit open for days: when a new day has started, stop showing (and adding to) the old one.
  let seen = today();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !B() || !B().state || seen === today()) return;
    seen = today();
    if (ui().sheet) return;   // mid-entry: leave the chosen day alone
    ui().foodDay = null;
    if (ui().view === 'food' || ui().view === 'home') B().render();
  });
  function openDay(k) { seen = today(); goDay(k); B().setView('food'); }
  window.B3Food = { lookup, addEntry, findFood, dbList, openDay };
})();
