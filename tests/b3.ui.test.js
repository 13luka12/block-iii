// Block III features through the real UI: Block II import (read-only), food logging, targets,
// barcode lookup, meals, today card, plan + calendar, check-in, Claude review, Garmin ingest, form check view.
const { t, done } = require('./h');
const { device, boot } = require('./dom');
const N = require('../js/nutrition.js');
const DAY = 864e5;

(async () => {
  // ---------- a phone that already has Block II data (same site, separate app)
  const dev = device();
  const b2state = { schema: 3, sessions: [{ id: 'b2s1', runId: 'b2r', programId: 'block-2', dayId: 'A', dayName: 'Hinge & Horizontal', startedAt: Date.now() - 3 * DAY, finishedAt: Date.now() - 3 * DAY + 3e6,
    exercises: [{ uid: 'u1', exId: 'trap_bar_deadlift', low: 4, high: 6, sets: [{ w: 140, r: 6, rir: 1 }, { w: 140, r: 5, rir: 1 }] }] }],
    runs: [{ id: 'b2r', programId: 'block-2', startedAt: Date.now() - 30 * DAY }], activeRunId: 'b2r', customPrograms: [], deleted: [], active: null,
    weighIns: [{ id: 'bw1', at: Date.now() - 2 * DAY, kg: 82.4 }], settings: {} };
  const b2payload = JSON.stringify({ savedAt: Date.now(), instance: 'b2', data: b2state });
  dev.ls.setItem('b2:state', b2payload);
  await new Promise(res => { const q = dev.idb.open('block-ii', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv'); q.onsuccess = () => { const tx = q.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(b2payload, 'b2:state'); tx.oncomplete = () => { q.result.close(); res(); }; }; });

  let A = await boot(dev);
  t('boots clean', A.errors.length === 0, A.errors);
  t('welcome offers Block II import', !!A.$('[data-act="import-b2"]'));
  t('nav has Today, Food, Progress, Train, More', A.$$('.nav-i span').map(s => s.textContent).join() === 'Today,Food,Progress,Train,More');
  A.click('[data-act="import-b2"]'); await A.settle(120);
  let st = A.state();
  t('imported Block II session and weigh-in', st.sessions.some(s => s.id === 'b2s1') && st.weighIns.some(w => w.id === 'bw1'), st.sessions.length);
  t('Block II run imported as history, not active', st.runs.find(r => r.id === 'b2r').endedAt > 0 && !st.activeRunId);
  t('Block II localStorage untouched', dev.ls.getItem('b2:state') === b2payload);
  const idbB2 = await new Promise(res => { const q = dev.idb.open('block-ii'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('b2:state'); g.onsuccess = () => { q.result.close(); res(g.result); }; }; });
  t('Block II database untouched', idbB2 === b2payload);
  t('Block III uses its own storage', !!dev.ls.getItem('b3:state') && JSON.parse(dev.ls.getItem('b3:state')).data.sessions.length === 1);
  t('import card gone after import', !A.$('[data-act="import-b2"]'));
  A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  A.click('[data-act="import-b2"]'); await A.settle(120);
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  t('re-import does not duplicate', A.state().sessions.length === 1);

  // a phone with no Block II: import must not create Block II's database
  const dev2 = device();
  const C = await boot(dev2);
  C.click('[data-act="import-b2"]'); await C.settle(120);
  const dbs = await dev2.idb.databases();
  t('no Block II database created when absent', !dbs.some(d => d.name === 'block-ii'), dbs.map(d => d.name));
  t('no-data import explains backup route', /backup file/.test(C.toast()));

  // ---------- start Block III
  A.click('[data-act="start-run"][data-id="block-3"]'); await A.settle();
  t('Block III program started', A.state().runs.find(r => r.id === A.state().activeRunId).programId === 'block-3');
  t('home shows Today card', !!A.$('.card.today'));
  t('Day A preview: hack squat first', A.text().includes('Hack Squat'));

  // ---------- food: targets
  A.click('[data-act="nav"][data-v="food"]'); await A.settle();
  t('food asks for targets first', A.text().includes('Set your targets first'));
  A.click('[data-act="food-targets"]');
  A.type('#tgt-birthYear', '1990'); A.type('#tgt-heightCm', '180');
  A.click('[data-act="tgt-set"][data-k="activity"][data-v="1.55"]');
  A.click('[data-act="tgt-save"]'); await A.settle();
  st = A.state();
  t('profile saved', st.profile.heightCm === 180 && st.profile.birthYear === 1990 && st.nutrition.goal === 'recomp');
  const tg = N.targets(st, Date.now());
  t('targets ready from weigh-in + formula', tg.ready && tg.kcal > 2000 && tg.p === Math.round(1.8 * 82.4), tg);
  t('food page shows kcal ring and macro bars', !!A.$('.ring') && A.$$('.mrow').length === 4);

  // ---------- add food by search
  A.click('[data-act="food-add"]');
  A.type('#food-q', 'chicken breast grilled'); await A.settle(200);
  const hit = A.$$('[data-act="food-pick"]').find(b => b.textContent.includes('Chicken, breast, lean flesh, grilled'));
  t('search finds AFCD chicken', !!hit);
  A.click(hit);
  A.type('#amt-g', '150');
  t('live preview updates', A.$('#amt-preview').textContent.includes('215 kcal'));
  A.click('[data-act="amt-meal"][data-m="l"]');
  A.click('[data-act="amt-save"]'); await A.settle();
  let today = N.dayKey(Date.now());
  let log = A.state().foodLog.filter(e => e.day === today);
  t('entry logged with its own nutrient copy', log.length === 1 && log[0].n.kcal === 215 && log[0].meal === 'l' && log[0].g === 150, log);
  t('entry shown under Lunch', A.$$('.meal .eyebrow').some(e => e.textContent === 'Lunch') && A.text().includes('150 g'));

  // edit the amount
  A.click('[data-act="food-edit"]');
  A.click('[data-act="amt-set"][data-g="200"]');
  A.click('[data-act="amt-save"]'); await A.settle();
  log = A.state().foodLog.filter(e => e.day === today);
  t('edit changes grams and numbers', log[0].g === 200 && log[0].n.kcal === 286 && log[0].updatedAt > 0, log[0]);

  // quick add, kcal worked out from macros
  A.click('[data-act="food-add"]'); A.click('[data-act="food-quick"]');
  A.type('#qa-name', 'Thai takeaway'); A.type('#qa-p', '30'); A.type('#qa-c', '80'); A.type('#qa-f', '25');
  A.click('[data-act="qa-meal"][data-m="d"]'); A.click('[data-act="qa-save"]'); await A.settle();
  log = A.state().foodLog.filter(e => e.day === today);
  t('quick add computes kcal', log.some(e => e.name === 'Thai takeaway' && e.n.kcal === 30 * 4 + 80 * 4 + 25 * 9 && e.g == null));

  // recents re-add
  A.click('[data-act="food-add"]');
  t('recent tab lists foods', A.$$('[data-act="food-pick-recent"]').length === 2);
  A.click('[data-act="close-sheet"]');

  // ---------- barcode: found online (mocked Open Food Facts)
  const calls = [];
  A.w.fetch = url => { calls.push(url); const ok = /9300633603092/.test(url);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(ok ? { status: 1, product: { product_name: 'Greek Yoghurt', brands: 'Chobani', serving_quantity: 170, serving_size: '170 g', nutriments: { 'energy-kcal_100g': 96, proteins_100g: 9.6, carbohydrates_100g: 4.1, fat_100g: 4.5, fiber_100g: 0, sugars_100g: 4 } } } : { status: 0 }) }); };
  A.click('[data-act="food-scan"]');
  t('scan sheet has manual entry fallback (no camera API in test)', !!A.$('#scan-code'));
  A.$('#scan-code').value = '9300633603092'; A.click('[data-act="scan-go"]'); await A.settle(80);
  t('barcode lookup hits Open Food Facts product API', calls.some(u => u.includes('/api/v2/product/9300633603092')));
  t('opens amount sheet with 1 serve default', A.ui.sheet && A.ui.sheet.type === 'food-amount' && A.$('#amt-g').value === '170');
  A.click('[data-act="amt-save"]'); await A.settle();
  t('scanned food saved for offline reuse', A.state().foods.some(f => f.barcode === '9300633603092' && f.brand === 'Chobani'));
  calls.length = 0;
  A.click('[data-act="food-scan"]'); A.$('#scan-code').value = '9300633603092'; A.click('[data-act="scan-go"]'); await A.settle(40);
  t('second scan uses saved food, no network', calls.length === 0 && A.ui.sheet.type === 'food-amount');
  A.click('[data-act="close-sheet"]');

  // barcode: unknown -> create from label (per serve)
  A.click('[data-act="food-scan"]'); A.$('#scan-code').value = '1234567890123'; A.click('[data-act="scan-go"]'); await A.settle(80);
  t('unknown barcode opens new-food form', A.ui.sheet.type === 'food-new' && A.text().includes('1234567890123'));
  A.type('#nf-name', 'Protein bar'); A.click('[data-act="nf-basis"][data-v="serve"]');
  A.type('#nf-serveG', '60'); A.type('#nf-kcal', '220'); A.type('#nf-p', '20'); A.type('#nf-c', '20'); A.type('#nf-f', '7');
  A.click('[data-act="nf-save"]'); await A.settle();
  const bar = A.state().foods.find(f => f.name === 'Protein bar');
  t('per-serve label converted to per 100 g', bar && bar.per.kcal === 367 && bar.per.p === 33.3 && bar.barcode === '1234567890123' && bar.serve.g === 60, bar && bar.per);
  t('then asks how much (defaults to the serve)', A.ui.sheet.type === 'food-amount' && A.$('#amt-g').value === '60');
  A.click('[data-act="amt-save"]'); await A.settle();
  A.click('[data-act="food-add"]'); A.click('[data-act="food-new"]'); A.type('#nf-name', 'Bad'); A.type('#nf-kcal', '2000'); A.click('[data-act="nf-save"]');
  t('impossible label values rejected', /Check per serve/.test(A.toast()));
  A.click('[data-act="close-sheet"]');

  // ---------- meals
  A.click('[data-act="meal-save-open"]'); A.$('#meal-name').value = 'Usual day'; A.click('[data-act="meal-save"]'); await A.settle();
  const meal = A.state().meals[0];
  t('meal saved with all items', meal && meal.items.length === 4, meal && meal.items.length);
  A.click('[data-act="food-day"][data-d="-1"]'); await A.settle();
  t('previous day is empty', A.text().includes('Nothing logged on this day'));
  A.click('[data-act="food-add"]'); A.click('[data-act="food-tab"][data-t="meals"]');
  A.click('[data-act="meal-add"]'); await A.settle();
  const yday = N.addDays(today, -1);
  t('meal added to the viewed day', A.state().foodLog.filter(e => e.day === yday).length === 4);
  A.click('[data-act="food-day"][data-d="1"]'); await A.settle();
  t('next-day arrow disabled on today', A.$('[data-act="food-day"][data-d="1"]').disabled);

  // incomplete day toggle
  const skip = A.$('input[data-food-skip]'); skip.checked = true; skip.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle();
  t('day can be excluded from maintenance learning', A.state().nutrition.skipDays[today] === 1);

  // delete
  const before = A.state().foodLog.filter(e => e.day === today).length;
  A.click('[data-act="food-edit"]'); A.click('[data-act="food-del"]'); await A.settle();
  t('entry deleted (tombstoned)', N.live(A.state().foodLog, A.state().deleted).filter(e => e.day === today).length === before - 1);

  // ---------- dishes and added sugar
  A.click('[data-act="food-add"]');
  A.click('[data-act="food-tab"][data-t="dishes"]');
  t('dishes tab lists dishes by category', A.$$('[data-act="food-pick"][data-id^="dish:"]').length >= 90 && A.text().includes('Kebab') && A.text().includes('kcal/serve'));
  A.type('#food-q', 'doner kebab'); await A.settle(200);
  const kb = A.$$('[data-act="food-pick"]')[0];
  t('search finds doner kebab first', kb && /Doner kebab/.test(kb.textContent));
  A.click(kb);
  t('dish amount sheet: serve chips and what it assumes', A.$$('[data-act="amt-set"]').map(x => x.textContent.split(' (')[0]).join() === '½ serve,1 serve,1½ serves,2 serves' && !!A.$('.dish-parts') && A.$('#amt-g').value === '370');
  t('preview shows added and total sugar', /g added sugar · \d+ g total sugar/.test(A.$('#amt-preview').textContent));
  A.click('[data-act="amt-set"][data-g="185"]'); A.click('[data-act="amt-meal"][data-m="d"]'); A.click('[data-act="amt-save"]'); await A.settle();
  const kbe = A.state().foodLog.find(e => e.foodId === 'dish:doner-kebab-lamb');
  t('half a kebab logged with sugar fields', kbe && kbe.g === 185 && kbe.n.fsug != null && kbe.n.sug >= kbe.n.fsug && Math.abs(kbe.n.kcal - 372) <= 3, kbe && kbe.n);
  t('sugar block on Food page', !!A.$('.sugar') && /of \d+ g limit/.test(A.$('.sugar-head').textContent) && A.$$('.sugar-week span').length === 7);
  t('Today tile shows added sugar against the limit', (A.click('[data-act="nav"][data-v="home"]'), await A.settle(), A.$('.today').textContent.includes('added sugar limit')));
  A.click('[data-act="nav"][data-v="food"]'); await A.settle();
  // quick add a sugary drink and go over
  A.click('[data-act="food-add"]'); A.click('[data-act="food-quick"]');
  A.type('#qa-name', 'Soft drink, 600 mL'); A.type('#qa-c', '64'); A.type('#qa-fsug', '64'); A.click('[data-act="qa-save"]'); await A.settle();
  const tg2 = N.targets(A.state(), Date.now());
  const dayAdded = N.dayTotals(N.live(A.state().foodLog, A.state().deleted), today).fsug;
  t('quick add carries added sugar', A.state().foodLog.some(e => e.name === 'Soft drink, 600 mL' && e.n.fsug === 64 && e.n.kcal === 256));
  t('going over the limit turns the block red', dayAdded > tg2.sugar ? A.$('.sugar').classList.contains('over') : true, [dayAdded, tg2.sugar]);
  A.click('[data-act="food-add"]'); A.click('[data-act="food-quick"]'); A.type('#qa-kcal', '50'); A.type('#qa-fsug', '40'); A.click('[data-act="qa-save"]');
  t('impossible sugar rejected', /more than the calories/.test(A.toast()));
  A.click('[data-act="close-sheet"]');
  // packaged food: mark its sugar as natural
  A.click('[data-act="food-scan"]'); A.$('#scan-code').value = '9300633603092'; A.click('[data-act="scan-go"]'); await A.settle(40);
  const nat = A.$('input[data-sugar-natural]');
  t('packaged food offers a natural-sugar switch', !!nat);
  nat.checked = true; nat.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle();
  t('natural sugar flag saved and preview shows 0 g added', A.state().foods.find(f => f.barcode === '9300633603092').sugarNatural === true && /^.*0 g added sugar/.test(A.$('#amt-preview').textContent));
  A.click('[data-act="close-sheet"]');
  // sugar goal
  A.click('[data-act="food-targets"]');
  A.click('[data-act="tgt-set"][data-k="sugarMode"][data-v="who5"]');
  A.click('[data-act="tgt-save"]'); await A.settle();
  t('sugar goal: WHO 5%', A.state().nutrition.sugarGoal === 'who5' && N.targets(A.state(), Date.now()).sugar === Math.round(N.targets(A.state(), Date.now()).kcal * 0.05 / 4));
  A.click('[data-act="food-targets"]');
  A.click('[data-act="tgt-set"][data-k="sugarMode"][data-v="own"]');
  A.type('#tgt-sugarG', '35'); A.click('[data-act="tgt-save"]'); await A.settle();
  t('sugar goal: my own 35 g', A.state().nutrition.sugarGoal === 35 && N.targets(A.state(), Date.now()).sugar === 35 && /of 35 g limit/.test(A.$('.sugar-head').textContent));
  A.click('[data-act="food-targets"]'); A.click('[data-act="tgt-set"][data-k="sugarMode"][data-v="own"]'); A.type('#tgt-sugarG', '2'); A.click('[data-act="tgt-save"]');
  t('silly sugar goal rejected', /between 5 and 300/.test(A.toast()));
  A.click('[data-act="close-sheet"]');

  // ---------- submitting days, editing earlier days
  t('unsubmitted food is a draft', A.$('.submit.draft') && A.text().includes('Not submitted yet') && N.week(A.state(), Date.now()).daysLogged === 0);
  t('7-day strip marks draft days', A.$$('.days7 button').length === 7 && A.$$('.days7 .draft').length === 2);
  const totalToday = N.dayStatus(A.state(), today).t.kcal;
  A.click('[data-act="food-submit"]'); await A.settle();
  t('submit today', A.$('.submit.submitted') && A.state().foodDays.find(d => d.day === today).t.kcal === totalToday && A.$('.days7 .cur.submitted'));
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  t('Today lists the earlier unsubmitted day', A.$$('.today [data-act="food-goto"]').map(x => x.dataset.day).join() === yday);
  A.click('.today [data-act="food-goto"]'); await A.settle();
  t('Review opens that day', A.ui.view === 'food' && A.ui.foodDay === yday && A.$('.days7 .cur').dataset.day === yday);
  A.click('[data-act="food-submit"]'); await A.settle();
  const rec0 = A.state().foodDays.find(d => d.day === yday).t.kcal;
  t('earlier day submitted and counted', N.week(A.state(), Date.now()).daysLogged === 1 && N.week(A.state(), Date.now()).kcal === rec0);
  // edit an entry on the earlier day
  A.click(A.$$('[data-act="food-edit"]').find(x => /150 g|200 g/.test(x.textContent)));
  A.click('[data-act="amt-set"][data-g="50"]'); A.click('[data-act="amt-save"]'); await A.settle();
  t('editing an earlier day: shown as changed, record untouched', A.$('.submit.changed') && A.$('.days7 .cur.changed') && N.week(A.state(), Date.now()).kcal === rec0);
  A.click('[data-act="food-submit"]'); await A.settle();
  t('submitting changes updates the record', N.week(A.state(), Date.now()).kcal < rec0 && !!A.$('.submit.submitted'));
  // add to the earlier day, move it to another day, delete with undo
  A.click('[data-act="food-add"]'); A.click('[data-act="food-quick"]'); A.type('#qa-name', 'Late snack'); A.type('#qa-kcal', '300'); A.click('[data-act="qa-save"]'); await A.settle();
  let ls = A.state().foodLog.find(e => e.name === 'Late snack');
  t('new food goes to the day on screen, filed on that day', ls.day === yday && N.dayKey(ls.at) === yday);
  A.click(A.$$('[data-act="food-edit"]').find(x => x.textContent.includes('Late snack')));
  const d2 = N.addDays(today, -3), qd = A.$('#qa-day'); qd.value = d2; qd.dispatchEvent(new A.w.Event('change', { bubbles: true }));
  A.click('[data-act="qa-save"]'); await A.settle();
  t('entry moved to another day', ls.day === d2 || A.state().foodLog.find(e => e.name === 'Late snack').day === d2);
  const fd = A.$('#food-date'); fd.value = d2; fd.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle();
  t('date picker jumps to a day', A.ui.foodDay === d2 && A.text().includes('Late snack'));
  A.click('[data-act="food-edit"]'); A.click('[data-act="food-del"]'); await A.settle();
  A.click(A.$('#toast [data-toast]')); await A.settle();
  t('deleted entry can be undone', N.live(A.state().foodLog, A.state().deleted).filter(e => e.name === 'Late snack').length === 1 && A.text().includes('Late snack'));
  A.click('[data-act="food-edit"]'); A.click('[data-act="food-del"]'); await A.settle();
  A.click('[data-act="food-goto"][data-day="' + today + '"]'); await A.settle();
  t('today is stored as "no day chosen" so it rolls over at midnight', A.ui.foodDay === null);
  A.click('[data-act="food-withdraw"]'); await A.settle();
  t('undo submit', !!A.$('.submit.draft') && !N.records(A.state())[today]);
  A.click('[data-act="food-submit"]'); await A.settle();

  // ---------- today: sleep, creatine, plan
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  A.click('[data-act="sleep-quick"][data-h="7"]'); await A.settle();
  t('sleep saved from one tap', A.state().sleep.some(s => s.day === today && s.hours === 7) && A.$('.today').textContent.includes('7 h'));
  A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  const cr = A.$('input[data-habit="creatine"]'); cr.checked = true; cr.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle();
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  A.click('[data-act="habit"][data-k="creatine"]'); await A.settle();
  t('creatine tick logged', A.state().habitLog.some(h => h.key === 'creatine' && h.day === today) && A.$('.tick.on'));
  A.click('[data-act="habit"][data-k="creatine"]'); await A.settle();
  t('creatine untick works', !N.live(A.state().habitLog, A.state().deleted).some(h => h.day === today));

  A.click('[data-act="plan-open"]');
  A.click('[data-act="plan-day"][data-d="5"]'); A.click('[data-act="plan-day"][data-d="6"]');
  A.type('#plan-time', '06:30'); A.type('#plan-place', 'Preston gym');
  t('implementation-intention sentence shown', /When it's Mon, Wed, Sat at/.test(A.text()) || /When it's/.test(A.text()));
  A.click('[data-act="plan-save"]'); await A.settle();
  const plan = A.state().plan;
  t('plan saved', plan.days.join() === '1,3,6' && plan.time === '06:30' && plan.place === 'Preston gym', plan);
  const links = A.$$('a[href^="https://calendar.google.com/"]');
  t('Google Calendar links per day with weekly repeat', links.length === 3 && links.every(a => /recur=RRULE%3AFREQ%3DWEEKLY%3BBYDAY%3D(MO|WE|SA)/.test(a.href)), links.map(a => a.href.slice(0, 60)));
  const ics = A.w.B3Today.icsText(plan, Date.now());
  t('ICS has weekly events with 30-min alarm', (ics.match(/BEGIN:VEVENT/g) || []).length === 3 && /RRULE:FREQ=WEEKLY;BYDAY=MO/.test(ics) && /TRIGGER:-PT30M/.test(ics) && /LOCATION:Preston gym/.test(ics));
  const nd = A.w.B3Today.nextDate(3, '06:30');
  t('next occurrence lands on the right weekday', nd.getDay() === 3 && nd.getHours() === 6 && nd.getMinutes() === 30 && nd > new Date());
  A.click('[data-act="close-sheet"]');

  // ---------- weekly check-in + Claude review
  A.w.__app.act('nav', { v: 'checkin' }); await A.settle();
  t('check-in view renders', A.text().includes('Your last 7 days') && A.errors.length === 0, A.errors);
  A.click('[data-act="ci-barrier"][data-b="time"]');
  t('barrier gives a specific fix', A.text().includes('Quick workout'));
  A.type('#ci-focus', 'protein at breakfast');
  let shared = null;
  A.w.navigator.share = o => { shared = o; return Promise.resolve(); };
  A.click('[data-act="review-claude"]'); await A.settle();
  t('review shares a text summary', shared && /Block III weekly review/.test(shared.text) && /Targets:/.test(shared.text) && /Sleep: 7 h/.test(shared.text) && /protein at breakfast/.test(shared.text), shared && shared.text.slice(0, 200));
  t('review counts submitted days only', shared && /Submitted a food log on 1\/7 days/.test(shared.text));
  t('review includes added sugar vs limit', shared && /Added \(free\) sugar: \d+ g\/day average against my limit of 35 g/.test(shared.text));
  t('check-in shows added sugar line', A.text().includes('Added sugar (limit 35 g)'));
  t('review contains no name or birth year', shared && !/1990|Luka/.test(shared.text));
  A.click('[data-act="ci-save"]'); await A.settle();
  t('check-in saved', A.state().checkins.length === 1 && A.state().checkins[0].barrier === 'time' && A.state().checkins[0].focus === 'protein at breakfast');

  // ---------- Garmin via Health Connect (ingest logic, no phone needed)
  const H = A.w.B3Health, s2 = A.state();
  const iso = (d, h) => new Date(N.keyDate(d).getTime() + h * 36e5).toISOString();
  H.ingest(s2, {
    steps: [{ startDate: iso(yday, 0), value: 8123 }, { startDate: iso(today, 0), value: 2500 }],
    rhr: [{ startDate: iso(yday, 0), value: 52 }],
    sleep: [{ startDate: iso(yday, -1.5), endDate: iso(yday, 7), stages: [
      { startDate: iso(yday, -1.5), endDate: iso(yday, -1), stage: 'awake' }, { startDate: iso(yday, -1), endDate: iso(yday, 3), stage: 'light' },
      { startDate: iso(yday, 3), endDate: iso(yday, 4), stage: 'deep' }, { startDate: iso(yday, 4), endDate: iso(yday, 6.5), stage: 'rem' }, { startDate: iso(yday, 6.5), endDate: iso(yday, 7), stage: 'awake' }] },
      { startDate: iso(today, -1), endDate: iso(today, 6), sleepState: 'asleep' }],
    weight: [{ startDate: iso(yday, 7), value: 82.1, platformId: 'g1' }, { startDate: iso(N.addDays(today, -2), 7), value: 82.9, platformId: 'g2' }]
  }, Date.now());
  const dY = s2.daily.find(d => d.day === yday);
  t('Garmin steps and resting HR by day', dY && dY.steps === 8123 && dY.rhr === 52);
  t('sleep stages summed, awake excluded', s2.sleep.some(x => x.day === yday && x.hours === 7.5 && x.src === 'hc'), s2.sleep);
  t('manual sleep wins over device', s2.sleep.filter(x => x.day === today).length === 1 && s2.sleep.find(x => x.day === today).src !== 'hc');
  t('device weigh-in added; manual same-day weigh-in wins', s2.weighIns.some(w => w.id === 'hc-w-g1') && !s2.weighIns.some(w => w.id === 'hc-w-g2'));
  const n1 = JSON.stringify(s2.daily);
  H.ingest(s2, { steps: [{ startDate: iso(yday, 0), value: 8123 }] }, Date.now());
  t('re-sync is idempotent', JSON.stringify(s2.daily) === n1 && s2.weighIns.filter(w => w.id === 'hc-w-g1').length === 1);
  A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  t('browser explains Android app needed for Garmin', A.text().includes('Get the Android app') && A.text().includes('Health Connect'));

  // ---------- form check view (no camera in tests: the analysis itself is covered in pose.test.js)
  A.click('[data-act="nav"][data-v="progress"]'); await A.settle();
  A.click('[data-act="form-open"]'); await A.settle();
  t('form check view renders with record + choose', A.text().includes('Film a set') && A.$$('input[data-form-file]').length === 2 && A.errors.length === 0, A.errors);
  const sel = A.$('#form-ex');
  t('exercise list holds only supported lifts', [...sel.options].every(o => !/Plank|Pallof/.test(o.textContent)));
  sel.value = 'hack_squat'; sel.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle();
  t('exercise choice remembered', A.ui.formEx === 'hack_squat');
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  A.click('[data-act="start-session"]'); await A.settle();
  A.click('[data-act="info"]'); await A.settle();
  t('form tips sheet links to form check', !!A.$('.sheet [data-act="form-open"]'));

  // ---------- survives a restart with everything intact
  const snapshot = JSON.stringify(A.state());
  A.kill(); await A.settle(60);
  A = await boot(dev);
  const after = A.state();
  t('all Block III data survives restart', after.foodLog.length === JSON.parse(snapshot).foodLog.length && after.plan && after.checkins.length === 1 && after.sleep.length >= 1 && !!after.active);
  ['home', 'food', 'progress', 'programs', 'more', 'checkin', 'form'].forEach(v => { A.ui.view = v; A.w.__app.render(); });
  t('every view renders without errors', A.errors.length === 0, A.errors);
  // ---------- inside the Android app (Capacitor): native share + Health Connect sync
  const shares = [], writes = [];
  const iso2 = h => new Date(Date.now() - h * 36e5).toISOString();
  A.w.Capacitor = { isNativePlatform: () => true, Plugins: {
    Filesystem: { writeFile: o => { writes.push(o); return Promise.resolve({ uri: 'file:///cache/' + o.path }); } },
    Share: { share: o => { shares.push(o); return Promise.resolve({}); } },
    Health: {
      isAvailable: () => Promise.resolve({ available: true }), requestAuthorization: o => Promise.resolve({ readAuthorized: o.read }),
      queryAggregated: o => Promise.resolve({ samples: o.dataType === 'steps' ? [{ startDate: iso2(30), value: 9100 }] : [{ startDate: iso2(30), value: 51 }] }),
      readSamples: o => Promise.resolve({ samples: o.dataType === 'weight' ? [{ startDate: iso2(50), value: 81.7, platformId: 'n1' }] : [] })
    } } };
  A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  t('Android app shows Garmin connect button', !!A.$('[data-act="hc-sync"]') && !A.text().includes('Get the Android app'));
  A.click('[data-act="hc-sync"]'); await A.settle(120);
  const syncd = A.state();
  t('Health Connect sync stores steps and sets connected', syncd.daily.some(d => d.steps === 9100) && syncd.healthSync.connected && syncd.healthSync.lastSync > 0, syncd.healthSync);
  A.click('[data-act="share-backup"]'); await A.settle(120);
  t('backup goes through native file + share', writes.length === 1 && /block-iii-backup-.*\.json/.test(writes[0].path) && shares.length === 1 && shares[0].files[0].startsWith('file:///cache/'), [writes.length, shares.length]);
  t('backup marked done', A.state().lastBackupAt > 0);

  // ---------- evening reminder (Android notifications)
  t('web version offers a daily calendar reminder', /recur=RRULE%3AFREQ%3DDAILY/.test(A.w.B3Remind.calUrl('20:30')));
  let pending = {}, grant = 'prompt', tapped = null;
  A.w.Capacitor.Plugins.LocalNotifications = {
    checkPermissions: () => Promise.resolve({ display: grant }), requestPermissions: () => { grant = grant === 'prompt' ? 'granted' : grant; return Promise.resolve({ display: grant }); },
    createChannel: () => Promise.resolve(), cancel: o => { o.notifications.forEach(n => { delete pending[n.id]; }); return Promise.resolve(); },
    schedule: o => { o.notifications.forEach(n => { pending[n.id] = n; }); return Promise.resolve({}); }, addListener: (n, fn) => { tapped = fn; }
  };
  A.w.B3Remind.start(); await A.settle();
  t('no reminder until it is turned on', Object.keys(pending).length === 0);
  A.click('[data-act="nav"][data-v="home"]'); await A.settle();
  A.click('[data-act="rem-on"]'); await A.settle(80);
  const days = Object.values(pending).map(n => n.extra.day);
  t('turning on schedules each evening, skipping submitted today', days.length === 29 && days.indexOf(today) === -1 && Object.values(pending).every(n => n.isExactNotification === false && n.schedule.at.getHours() === 20 && n.schedule.at.getMinutes() === 30), days.length);
  t('prompt card gone once answered', !A.$('[data-act="rem-on"]'));
  A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  const rt = A.$('#rem-time'); rt.value = '21:15'; rt.dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle(80);
  t('time change reschedules', Object.values(pending).every(n => n.schedule.at.getHours() === 21 && n.schedule.at.getMinutes() === 15) && A.state().settings.foodReminder.time === '21:15');
  tapped({ notification: { extra: { day: yday } } }); await A.settle();
  t('tapping the notification opens that day', A.ui.view === 'food' && A.ui.foodDay === yday);
  const early = N.keyDate(today).getTime() + 8 * 36e5, draftSt = { settings: { foodReminder: { on: true, time: '20:30' } }, foodLog: [], foodDays: [], deleted: [] };
  t('unsubmitted today still gets a reminder', A.w.B3Remind.plan(draftSt, early).length === 30 && A.w.B3Remind.plan(draftSt, early)[0].extra.day === today);
  grant = 'denied'; await A.w.B3Remind.sync(); A.click('[data-act="nav"][data-v="more"]'); await A.settle();
  t('blocked permission explained', A.text().includes('Android is blocking these') && Object.keys(pending).length === 0);
  grant = 'granted'; A.$('#rem-on').checked = false; A.$('#rem-on').dispatchEvent(new A.w.Event('change', { bubbles: true })); await A.settle(80);
  t('turning off cancels everything', Object.keys(pending).length === 0 && A.state().settings.foodReminder.on === false);
  t('no errors', A.errors.length === 0, A.errors);

  // ---------- updating from 1.1.0: earlier days stay on record
  const dev3 = device(), v11 = JSON.parse(JSON.stringify(A.state())); delete v11.foodDays; delete v11.foodDaysFrom; v11.active = null;
  dev3.ls.setItem('b3:state', JSON.stringify({ savedAt: Date.now(), instance: 'old', data: v11 }));
  let U = await boot(dev3);
  t('update: past days recorded, today a draft', N.dayStatus(U.state(), yday).state === 'submitted' && N.dayStatus(U.state(), today).state === 'draft' && U.state().foodLog.length === v11.foodLog.length);
  U.click('[data-act="nav"][data-v="food"]'); await U.settle();
  U.click('[data-act="food-goto"][data-day="' + yday + '"]'); await U.settle(); U.click('[data-act="food-withdraw"]'); await U.settle(60); U.kill(); await U.settle(60);
  U = await boot(dev3);
  t('the update step runs once only', N.dayStatus(U.state(), yday).state === 'draft' && U.errors.length === 0, U.errors);
  done('block-iii ui');
})();
