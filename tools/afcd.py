import openpyxl, json, sys
src, out = sys.argv[1], sys.argv[2]
wb = openpyxl.load_workbook(src, read_only=True)
ws = wb['All solids & liquids per 100 g']
rows = list(ws.iter_rows(values_only=True))
hdr = [str(h).replace('\n', ' ').strip() for h in rows[2]]
def col(prefix):
    for i, h in enumerate(hdr):
        if h.lower().startswith(prefix.lower()): return i
    raise SystemExit('missing ' + prefix)
I = dict(k=col('Public Food Key'), n=col('Food Name'), kj=col('Energy with dietary fibre'), p=col('Protein'), f=col('Fat, total'),
         fib=col('Total dietary fibre'), c=col('Available carbohydrate, with sugar alcohols'), sod=col('Sodium (Na)'),
         sat=col('Total saturated fatty acids, equated  (g)'), alc=col('Alcohol'), sug=col('Total sugars'), fsug=col('Free sugars'))
def n(v):
    try: return float(v)
    except (TypeError, ValueError): return 0.0
data = []
for r in rows[3:]:
    if not r[I['k']] or not r[I['n']]: continue
    kcal = round(n(r[I['kj']]) / 4.184)
    data.append([r[I['k']], ' '.join(str(r[I['n']]).split()), kcal, round(n(r[I['p']]), 1), round(n(r[I['c']]), 1), round(n(r[I['f']]), 1),
                 round(n(r[I['fib']]), 1), round(n(r[I['sod']])), round(n(r[I['sat']]), 1), round(n(r[I['alc']]), 1), round(n(r[I['sug']]), 1), round(n(r[I['fsug']]), 1)])
js = ('/* Australian Food Composition Database, Release 3 (per 100 g). (c) Food Standards Australia New Zealand.\n'
      '   Derived subset (energy, macronutrients, fibre, sodium, saturated fat, alcohol, total and free sugars) used under the FSANZ\n'
      '   Data User Licence (based on CC BY-SA 3.0 AU); this file is distributed under the same licence.\n'
      '   Energy: kJ including dietary fibre / 4.184. Carbohydrate: available carbohydrate incl. sugar alcohols. */\n'
      '(function (root) {\n  var FOOD_DB = { source: "AFCD Release 3, FSANZ", cols: ["key", "name", "kcal", "p", "c", "f", "fib", "na", "sat", "alc", "sug", "fsug"], rows: ' +
      json.dumps(data, separators=(',', ':'), ensure_ascii=False) + ' };\n  root.FOOD_DB = FOOD_DB;\n  if (typeof module !== "undefined" && module.exports) module.exports = FOOD_DB;\n})(typeof window !== "undefined" ? window : globalThis);\n')
open(out, 'w').write(js)
print(len(data), 'foods', len(js)//1024, 'KB')
