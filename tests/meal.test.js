// v1.4: fibre when adding food, and building a meal from ingredients.
const { t, done } = require('./h');
const { device, boot } = require('./dom');
const N = require('../js/nutrition.js');
(async () => {
  const now = Date.now(), T = N.dayKey(now), near = (a, b, e) => Math.abs(a - b) <= (e || 0.11);
  const base = { schema: 3, sessions: [], runs: [], customPrograms: [], deleted: [], active: null, settings: {}, weighIns: [{ id: 'w', at: now, kg: 80 }], foodDays: [], foodDaysFrom: T, importedB2At: -1, foodLog: [],
    profile: { sex: 'm', birthYear: 1990, heightCm: 180, activity: 1.55 }, nutrition: { goal: 'recomp' },
    foods: [{ id: 'off:111', src: 'off', barcode: '93000000111', name: 'Muesli bar', brand: 'X', per: { kcal: 400, p: 8, c: 60, f: 12, fib: 0, na: 0, sat: 0, alc: 0, sug: 20, fsug: 20 }, serve: { g: 40, label: '40 g' } },
      { id: 'my:milk', src: 'mine', name: 'Test milk', brand: '', sugarNatural: true, per: { kcal: 50, p: 3.5, c: 5, f: 2, fib: 0, na: 0, sat: 0, alc: 0, sug: 5, fsug: 5 } }] };
  const dev = device(); dev.ls.setItem('b3:state', JSON.stringify({ savedAt: now, instance: 'x', data: base }));
  let A = await boot(dev);
  const log = () => N.live(A.state().foodLog, A.state().deleted), last = () => log().slice(-1)[0];
  const openFood = async () => { A.click('[data-act="nav"][data-v="food"]'); A.click('[data-act="food-add"]'); await A.settle(); };
  const find = async (q, name) => { A.type('#food-q', q); await A.settle(180); A.click(A.$$('[data-act="food-pick"]').find(x => x.textContent.includes(name))); await A.settle(); };

  // ---- fibre
  await openFood(); A.click('[data-act="food-quick"]'); A.type('#qa-name', 'Cafe salad'); A.type('#qa-p', '20'); A.type('#qa-c', '30'); A.type('#qa-f', '10'); A.type('#qa-fib', '9,5'); A.click('[data-act="qa-save"]'); await A.settle();
  t('quick add records fibre, counted in calories', last().n.fib === 9.5 && last().n.kcal === 20 * 4 + 30 * 4 + 90 + 19, last());
  t('fibre reaches the day total', N.dayTotals(log(), T).fib === 9.5 && /9.5|10 g fibre/.test(A.text()));
  A.click('[data-act="food-edit"]'); t('fibre shown when editing', A.$('#qa-fib').value === '9.5'); A.type('#qa-fib', '12'); A.click('[data-act="qa-save"]'); await A.settle();
  t('fibre can be edited', last().n.fib === 12);
  await openFood(); A.click('[data-act="food-quick"]'); A.type('#qa-kcal', '50'); A.type('#qa-fib', '90'); A.click('[data-act="qa-save"]');
  t('impossible fibre rejected', /Fibre is more/.test(A.toast()));
  await openFood(); await find('muesli bar', 'Muesli bar'); A.type('#amt-fib', '10'); 
  t('packaged food: fibre added from the pack', /4 g fibre/.test(A.$('#amt-preview').textContent));
  A.click('[data-act="amt-save"]'); await A.settle();
  t('and remembered on the food', last().n.fib === 4 && A.state().foods.find(f => f.id === 'off:111').per.fib === 10);

  // ---- builder
  await openFood(); A.click('[data-act="meal-build"]'); await A.settle();
  await find('rolled oats', 'at'); A.type('#mb-g-0', '80');
  await find('test milk', 'Test milk'); A.type('#mb-g-1', '200');
  t('totals update as grams change', A.$('#mb-sum').textContent.includes(N.scale(A.state().mealDraft.parts[0].per, 80).kcal + 100 + ' kcal') || near(parseInt(A.$('#mb-sum').textContent.match(/(\d+) kcal/)[1], 10), N.mealTotals(A.state().mealDraft.parts).kcal, 1), A.$('#mb-sum').textContent);
  await A.settle(700); A.kill(); await A.settle(60);
  A = await boot(dev);
  t('half-built meal survives closing the app', A.state().mealDraft.parts.length === 2 && A.state().mealDraft.parts[0].g === 80);
  await openFood(); t('offers to continue', A.text().includes('Continue building your meal (2)')); A.click('[data-act="meal-build"]');
  A.click('[data-act="food-new"]'); A.type('#nf-name', 'Test nuts'); A.type('#nf-kcal', '600'); A.type('#nf-f', '50'); A.type('#nf-p', '20'); A.type('#nf-fib', '8'); A.click('[data-act="nf-save"]'); await A.settle();
  t('new food returns to the builder', A.ui.sheet.type === 'meal-build' && A.state().mealDraft.parts[2].name === 'Test nuts');
  A.click('[data-act="food-scan"]'); A.type('#scan-code', '93000000111'); A.click('[data-act="scan-go"]'); await A.settle();
  t('scanned food returns to the builder', A.ui.sheet.type === 'meal-build' && A.state().mealDraft.parts.length === 4);
  A.click('[data-act="mb-del"][data-i="3"]'); A.type('#mb-g-2', '');  A.click('[data-act="mb-save"]');
  t('missing grams caught', /Enter the grams for Test nuts/.test(A.toast())); A.type('#mb-g-2', '20');
  A.type('#mb-serves', '2'); A.type('#mb-cooked', '9999'); A.click('[data-act="mb-save"]'); t('odd cooked weight caught', /Check the cooked weight/.test(A.toast()));
  A.type('#mb-cooked', '400'); A.type('#mb-name', 'Porridge');
  const tot = N.mealTotals(A.state().mealDraft.parts);
  A.click('[data-act="mb-save"][data-log]'); await A.settle();
  const rec = () => A.state().foods.find(f => f.src === 'recipe');
  t('saved as one food, 1 serve preselected', rec().name === 'Porridge' && rec().serve.g === 200 && A.$('#amt-g').value === '200' && A.state().mealDraft === null);
  A.click('[data-act="amt-save"]'); await A.settle();
  t('one serve is half the ingredients', near(last().n.kcal, tot.kcal / 2, 1) && near(last().n.fib, tot.fib / 2) && near(last().n.p, tot.p / 2), [last().n, tot]);
  t('natural sugar in an ingredient is not added sugar', near(last().n.fsug, 0) && last().n.sug >= 5, last().n);
  const logged = JSON.stringify(last().n);

  // ---- edit later: past entries untouched
  await openFood(); A.click('[data-act="food-tab"][data-t="meals"]'); A.click('[data-act="mb-edit"]'); await A.settle();
  t('edit loads the ingredients', A.state().mealDraft.parts.length === 3 && A.$('#mb-serves').value === '2');
  A.type('#food-q', 'porridge'); await A.settle(180);
  t('a meal cannot contain itself', !A.$$('[data-act="food-pick"]').some(x => x.dataset.id === rec().id)); A.type('#food-q', ''); await A.settle(180);
  A.type('#mb-g-0', '160'); A.click('[data-act="mb-save"]:not([data-log])'); await A.settle();
  t('meal updated in place, log unchanged', A.state().foods.filter(f => f.src === 'recipe').length === 1 && rec().parts[0].g === 160 && JSON.stringify(last().n) === logged);
  A.click(A.$$('[data-act="food-edit"]').find(x => x.textContent.includes('Porridge'))); A.click('[data-act="amt-save"]'); await A.settle();
  t('re-saving an old entry keeps what was eaten', near(last().n.kcal, JSON.parse(logged).kcal, 1), [last().n.kcal, logged]);

  // ---- from a dish, and draft protection
  await openFood(); await find('chicken stir fry', 'tir fry'); A.click('[data-act="mb-from-dish"]'); await A.settle();
  const d = A.state().mealDraft; t('own version of a dish starts from its ingredients', d.parts.length > 2 && /^My /.test(d.name) && !d.editId);
  A.click('.sheet-x'); await openFood(); A.click('[data-act="food-tab"][data-t="meals"]'); A.click('[data-act="mb-edit"]'); await A.settle();
  t('a half-built meal is never replaced', A.state().mealDraft.name === d.name && /Finish or discard/.test(A.toast()));
  const missing = A.w.DISHES.reduce((x, f) => x + f.parts.filter(p => !A.w.B3Food.dbList().some(r => r.name === p[0])).length, 0);
  t('every dish ingredient can be found', missing === 0, missing);
  A.confirm('[data-act="mb-clear"]'); await A.settle(); t('discard', A.state().mealDraft === null);
  await openFood(); A.click('[data-act="food-tab"][data-t="meals"]'); A.confirm('[data-act="meal-del"]'); await A.settle();
  t('deleting a meal keeps its log entries', !N.live(A.state().foods, A.state().deleted).some(f => f.src === 'recipe') && log().some(e => e.name === 'Porridge'));
  const names = q => N.search(q, [A.w.B3Food.dbList()], 40).map(f => f.name);
  t('"cooked" finds boiled, steamed and so on', names('broccoli cooked').some(x => /^Broccoli.*boiled/.test(x)) && names('rice cooked').length > 0, names('broccoli cooked'));
  t('no errors', A.errors.length === 0, A.errors);
  done('meals');
})().catch(e => { console.error('CRASH', e); process.exit(1); });
