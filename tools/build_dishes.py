"""Builds js/dishes.js: common takeaway and home dishes as typical single serves.

Each dish is a recipe of Australian Food Composition Database (AFCD) ingredients, in cooked grams per serve,
so every nutrient (including total and free sugars) comes from the database. Where AFCD already has the dish
(meat pie, lasagne, fried rice...), it is used directly at a typical serve size.

What is an estimate: the recipe and portion. Takeaway serves vary a lot (often +/-30%), so these are averages
to log quickly, not exact values. A few ingredients stand in for ones AFCD lacks (noted with 'proxy').

Run: python3 tools/build_dishes.py   (reads js/foods-db.js, writes js/dishes.js)
"""
import json, re, os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = open(os.path.join(ROOT, 'js', 'foods-db.js'), encoding='utf-8').read()
m = re.search(r'var FOOD_DB = (\{.*\});\n', src, re.S)
db = json.loads(re.sub(r'(\w+):', lambda mm: '"%s":' % mm.group(1) if mm.group(1) in ('source', 'cols', 'rows') else mm.group(0), m.group(1), count=3))
COLS = db['cols']
BY = {r[1]: dict(zip(COLS, r)) for r in db['rows']}
NUT = ['kcal', 'p', 'c', 'f', 'fib', 'na', 'sat', 'alc', 'sug', 'fsug']

# Short names for ingredients used many times
I = {
    'chicken': 'Chicken, breast, lean flesh, fried, no added fat',
    'chicken_grilled': 'Chicken, breast, lean flesh, grilled, no added fat',
    'thigh': 'Chicken, thigh, lean flesh, fried, no added fat',
    'thigh_cass': 'Chicken, thigh, lean flesh, casseroled, no added fat',
    'thigh_baked': 'Chicken, thigh, lean flesh, baked, no added fat',
    'thigh_skin': 'Chicken, thigh, lean flesh, skin & fat, baked, no added fat',
    'beef_strips': 'Beef, stir-fry strips, lean, dry-fried, no added fat',
    'mince': 'Beef, mince, regular fat, stir-fried, no added fat',
    'rump': 'Beef, rump steak, lean, grilled, no added fat',
    'rump_fat': 'Beef, rump steak, untrimmed, grilled, no added fat',
    'beef_diced': 'Beef, diced, lean, casseroled, no added fat',
    'lamb_mince': 'Lamb, mince, stir-fried, no added fat',
    'lamb_fat': 'Lamb, all cuts, separable fat, cooked',
    'lamb_diced': 'Lamb, diced, lean, casseroled, no added fat',
    'lamb_roast': 'Lamb, leg roast, untrimmed, roasted, no added fat',
    'pork_mince': 'Pork, mince, as purchased, fried, no added fat',
    'pork_belly': 'Pork, belly, rind removed, baked, no added fat',
    'bacon': 'Bacon, middle rasher, untrimmed, baked, roasted, fried, grilled or BBQ\'d, no added fat',
    'ham': 'Ham, leg, lean',
    'sausage': 'Sausage, beef, grilled, no added fat',
    'egg': 'Egg, chicken, whole, fried, no fat added',
    'egg_poached': 'Egg, chicken, whole, poached',
    'egg_boiled': 'Egg, chicken, whole, hard-boiled',
    'egg_raw': 'Egg, chicken, whole, raw',
    'yolk': 'Egg, chicken, yolk, raw',
    'rice': 'Rice, white, boiled or rice cooker, no added salt',
    'pasta': 'Pasta, white wheat flour, boiled from dry, no added salt',
    'pasta_egg': 'Pasta, white wheat flour & egg, boiled from dry, no added salt',
    'egg_noodle': 'Noodle, wheat with egg, plain, boiled, no added fat',
    'rice_noodle': 'Noodle, rice stick, boiled, drained',
    'tortilla': 'Bread, tortilla, white, commercial',
    'wrap': 'Bread, wrap, white, commercial',
    'pita': 'Bread, flat (pita or Lebanese), white, commercial',
    'turkish': 'Bread, from white flour, Turkish',
    'bread': 'Bread, from white flour',
    'toast': 'Bread, from white flour, toasted',
    'sourdough': 'Bread, from white flour, sour dough, toasted',
    'roll': 'Bread roll, from white flour',
    'muffin': 'Muffin, English style, from white flour, toasted',
    'taco_shell': 'Taco shell, from corn flour, plain',
    'corn_chips': 'Corn chips, plain, salted',
    'cheddar': 'Cheese, cheddar, natural, regular fat',
    'mozz': 'Cheese, mozzarella',
    'parmesan': 'Cheese, parmesan, fresh, regular fat',
    'feta': 'Cheese, fetta (feta)',
    'sour_cream': 'Cream, sour, regular fat',
    'cream': 'Cream, thickened, regular fat (~35%)',
    'butter': 'Butter, plain, salted',
    'milk': 'Milk, cow, fluid, regular fat (~3.5%)',
    'yoghurt': 'Yoghurt, natural, regular fat (~3%)',
    'mayo': 'Mayonnaise, traditional (>65% fat), commercial',
    'oil': 'Oil, canola',
    'olive_oil': 'Oil, olive',
    'soy': 'Sauce, soy, commercial',
    'oyster': 'Sauce, oyster, commercial',
    'fish_sauce': 'Sauce, fish, commercial',
    'hoisin': 'Sauce, hoi sin (hoisin), commercial',
    'plum': 'Sauce, plum, commercial',
    'tomato_sauce': 'Sauce, tomato, commercial',
    'bbq': 'Sauce, barbecue, commercial',
    'pasta_sauce': 'Sauce, pasta, tomato-based, commercial, heated',
    'pesto': 'Sauce, pasta, basil pesto, commercial',
    'butter_chicken': 'Sauce, butter chicken, commercial',
    'rogan_josh': 'Sauce, rogan josh, commercial',
    'curry_sauce': 'Sauce, simmer, curry flavoured, commercial',
    'curry_paste': 'Paste, green curry, commercial',
    'curry_powder': 'Curry powder',
    'coconut_milk': 'Coconut, milk, canned, regular fat',
    'salsa': 'Sauce, salsa, tomato-based, commercial',
    'taco_mix': 'Taco seasoning mix, chilli-based',
    'gravy': 'Gravy, prepared from dry powder with water',
    'stock': 'Stock, liquid, all flavours (except fish), prepared from commercial powder or cube',
    'dressing': 'Dressing, French or Italian, regular fat, commercial',
    'hummus': 'Dip, hummus (hommus), commercial',
    'tahini': 'Tahini, sesame seed pulp',
    'pb': 'Peanut butter, smooth & crunchy, added sugar & salt',
    'peanuts': 'Nut, peanut, without skin, roasted, with oil, salted',
    'sugar': 'Sugar, white, granulated or lump',
    'honey': 'Honey',
    'maple': 'Syrup, maple, pure',
    'vinegar': 'Vinegar (except balsamic vinegar)',
    'water': 'Water, tap',
    'flour': 'Flour, wheat, white, plain',
    'soybean_paste': 'Paste, soybean',
    'broccoli': 'Broccoli, fresh, boiled, drained',
    'capsicum': 'Capsicum, red, fresh, fried, no added fat',
    'carrot': 'Carrot, mature, peeled, fresh, boiled, drained',
    'carrot_raw': 'Carrot, mature, peeled, fresh, raw',
    'carrot_baked': 'Carrot, mature, peeled, fresh, baked, no added fat',
    'onion_fried': 'Onion, mature, brown skinned, peeled, fresh, fried, no added fat',
    'onion': 'Onion, mature, brown skinned, peeled, raw',
    'red_onion': 'Onion, mature, red skinned, raw',
    'spring_onion': 'Onion, spring, fresh, raw',
    'lettuce': 'Lettuce, iceberg, raw',
    'cos': 'Lettuce, cos, raw',
    'tomato': 'Tomato, common, raw',
    'tomato_can': 'Tomato, whole, canned in tomato juice, undrained',
    'cucumber': 'Cucumber, Lebanese, unpeeled, raw',
    'cabbage': 'Cabbage, Chinese, boiled, drained',
    'sprouts': 'Sprout, bean, fresh, raw',
    'mushroom': 'Mushroom, common, fresh, fried, no added fat',
    'spinach': 'Spinach, Mature English, fresh, boiled, drained',
    'eggplant': 'Eggplant, unpeeled, fresh, roasted, no added fat',
    'zucchini': 'Zucchini, green skin, fresh, unpeeled, boiled, drained',
    'corn': 'Corn, kernels, canned in brine, drained',
    'peas': 'Pea, green, frozen, boiled, drained',
    'beans': 'Bean, red kidney, dried, boiled, drained',
    'chickpeas': 'Chickpea, canned, drained',
    'lentils': 'Lentil, dried, boiled, drained',
    'soybeans': 'Bean, soya (soy), dried, boiled, drained',
    'avocado': 'Avocado, hass, raw',
    'olives': 'Olive, green or black, drained',
    'beetroot': 'Beetroot, canned in brine, drained',
    'pineapple': 'Pineapple, canned in juice, drained',
    'potato_boiled': 'Potato, pale skin, peeled, boiled, drained',
    'potato_baked': 'Potato, pale skin, peeled, baked, no added fat',
    'pumpkin_baked': 'Pumpkin, butternut, peeled, fresh, baked, no added fat',
    'pumpkin': 'Pumpkin, butternut, peeled, fresh, boiled, drained',
    'chips': 'Potato, chips, regular, independent takeaway outlet, deep fried, blended oil, salted',
    'chips_ff': 'Potato, fries, fast food outlet, deep fried, monounsaturated oil, salted',
    'tofu': 'Tofu (soy bean curd), firm, as purchased',
    'salmon': 'Salmon, Atlantic, fillet, raw',
    'salmon_grilled': 'Salmon, Atlantic, fillet, grilled, no added fat',
    'tuna': 'Tuna, unflavoured, canned in water, drained',
    'prawns': 'Prawn, flesh, cooked from raw, no added fat',
    'nori': 'Seaweed, nori, dried',
    'schnitzel': 'Chicken, schnitzel, baked without fat',
    'fried_chicken': 'Chicken piece, flesh, skin & fat, coated, fast food outlet, fried',
    'flake': 'Shark, battered, deep-fried, takeaway outlet',
    'lemon': 'Juice, lemon',
    'lime': 'Juice, lime',
    'banana': 'Banana, cavendish, peeled, raw',
    'banana_frozen': 'Banana, frozen',
    'blueberries': 'Blueberry, raw',
    'blueberries_frozen': 'Blueberry, purchased frozen',
    'strawberries': 'Strawberry, raw',
    'granola': 'Muesli, granola, toasted, added nuts & seeds, unfortified',
    'apple_juice': 'Juice, apple, commercial, added vitamin C',
    'ice_cream': 'Ice cream, vanilla flavour, regular fat',
    'espresso': 'Coffee, espresso, from ground coffee beans',
    'choc_powder': 'Beverage base, drinking chocolate, unfortified',
    'pancake': 'Pancake, plain, homemade',
    'banana_bread': 'Bread, banana, commercial',
    'porridge': "Porridge, rolled oats, prepared with regular fat cow's milk",
    'pepperoni': 'Salami, pepperoni',
    'pizza_cheese': 'Pizza, cheese & tomato, commercial',
}

def ing(key):
    name = I.get(key, key)
    if name not in BY:
        sys.exit('Unknown AFCD food: ' + name)
    return BY[name]

D = []
def dish(name, cat, serve_label, parts, aka='', note=''):
    D.append(dict(name=name, cat=cat, label=serve_label, parts=parts, aka=aka, note=note))
def whole(name, cat, serve_label, afcd, grams, aka='', note=''):
    D.append(dict(name=name, cat=cat, label=serve_label, parts=[(afcd, grams)], aka=aka, note=note or 'AFCD dish at a typical serve'))

veg_mix = [('broccoli', 60), ('capsicum', 40), ('carrot', 30), ('onion_fried', 30)]

# ---------------------------------------------------------------- Asian
dish('Chicken stir fry with rice', 'Asian', '1 plate', [('chicken', 140)] + veg_mix + [('oil', 12), ('soy', 15), ('oyster', 15), ('rice', 250)], 'stirfry')
dish('Beef stir fry with rice', 'Asian', '1 plate', [('beef_strips', 140)] + veg_mix + [('oil', 12), ('oyster', 20), ('soy', 10), ('rice', 250)], 'stirfry beef and black bean')
dish('Chicken stir fry with noodles', 'Asian', '1 plate', [('chicken', 140)] + veg_mix + [('oil', 12), ('soy', 15), ('oyster', 15), ('egg_noodle', 250)], 'stirfry hokkien noodles')
dish('Tofu & vegetable stir fry with rice', 'Asian', '1 plate', [('tofu', 150)] + veg_mix + [('cabbage', 40), ('oil', 15), ('soy', 15), ('hoisin', 15), ('rice', 250)], 'stirfry vegetarian vegan')
whole('Fried rice (takeaway)', 'Asian', '1 box', 'Rice, white, fried with bacon or ham, egg, prawns & vegetables', 350, 'special fried rice')
dish('Pad thai with chicken', 'Asian', '1 plate', [('rice_noodle', 250), ('chicken', 100), ('egg', 50), ('sprouts', 40), ('peanuts', 15), ('oil', 15), ('fish_sauce', 10), ('sugar', 12), ('spring_onion', 10), ('lime', 5)])
dish('Thai green or red curry with chicken & rice', 'Asian', '1 plate', [('thigh_cass', 150), ('coconut_milk', 150), ('curry_paste', 20), ('eggplant', 40), ('capsicum', 30), ('fish_sauce', 8), ('sugar', 6), ('rice', 250)], 'thai curry')
dish('Butter chicken with rice', 'Asian', '1 plate', [('thigh_cass', 150), ('butter_chicken', 150), ('cream', 20), ('rice', 250)], 'indian curry murgh makhani')
dish('Lamb rogan josh with rice', 'Asian', '1 plate', [('lamb_diced', 150), ('rogan_josh', 150), ('rice', 250)], 'indian curry')
dish('Chicken tikka masala with rice', 'Asian', '1 plate', [('thigh_cass', 150), ('curry_sauce', 120), ('cream', 30), ('rice', 250)], 'indian curry', note='simmer sauce is a proxy for tikka masala sauce')
dish('Dal (lentil curry) with rice', 'Asian', '1 plate', [('lentils', 200), ('tomato_can', 60), ('onion_fried', 30), ('oil', 10), ('curry_powder', 3), ('rice', 200)], 'dhal daal vegetarian vegan')
dish('Chicken laksa', 'Asian', '1 bowl', [('coconut_milk', 200), ('stock', 250), ('curry_paste', 25), ('chicken', 100), ('egg_noodle', 150), ('rice_noodle', 75), ('sprouts', 40), ('tofu', 40)], 'curry laksa', note='green curry paste is a proxy for laksa paste')
dish('Beef pho', 'Asian', '1 bowl', [('stock', 450), ('rice_noodle', 200), ('rump', 80), ('sprouts', 40), ('onion', 20), ('hoisin', 10), ('fish_sauce', 10)], 'pho bo vietnamese noodle soup')
dish('Pork ramen', 'Asian', '1 bowl', [('stock', 450), ('pork_belly', 60), ('egg_noodle', 180), ('egg_boiled', 50), ('spring_onion', 10), ('oil', 15), ('soy', 15)], 'tonkotsu shoyu')
dish('Teriyaki chicken with rice', 'Asian', '1 plate', [('thigh_baked', 150), ('soy', 20), ('sugar', 10), ('rice', 250), ('broccoli', 50), ('oil', 5)], 'japanese')
dish('Chicken katsu curry with rice', 'Asian', '1 plate', [('schnitzel', 150), ('oil', 10), ('rice', 250), ('curry_sauce', 120)], 'japanese')
dish('Sushi hand roll, salmon & avocado', 'Asian', '1 roll', [('rice', 100), ('sugar', 3), ('vinegar', 3), ('salmon', 20), ('avocado', 12), ('nori', 2)], 'sushi roll')
dish('Sushi hand roll, teriyaki chicken', 'Asian', '1 roll', [('rice', 100), ('sugar', 3), ('vinegar', 3), ('thigh_baked', 25), ('soy', 4), ('sugar', 2), ('mayo', 5), ('nori', 2)], 'sushi roll')
dish('Salmon poke bowl', 'Asian', '1 bowl', [('rice', 200), ('salmon', 100), ('avocado', 50), ('soybeans', 40), ('cucumber', 30), ('soy', 10), ('mayo', 10)], 'poké bowl', note='soy beans stand in for edamame')
dish('Bibimbap with beef', 'Asian', '1 bowl', [('rice', 250), ('mince', 80), ('egg', 50), ('spinach', 40), ('carrot_raw', 30), ('sprouts', 30), ('oil', 10), ('soybean_paste', 15), ('sugar', 5)], 'korean', note='soybean paste + sugar stand in for gochujang')
dish('Pork dumplings, steamed (10)', 'Asian', '10 dumplings', [('pork_mince', 110), ('cabbage', 40), ('flour', 60), ('water', 40), ('soy', 10), ('oil', 5)], 'gyoza potstickers dumpling')
dish('Dim sims, steamed (2)', 'Asian', '2 dim sims', [('pork_mince', 50), ('cabbage', 20), ('flour', 25), ('water', 20), ('oil', 3)], 'dimsim')
dish('Dim sims, fried (2)', 'Asian', '2 dim sims', [('pork_mince', 50), ('cabbage', 20), ('flour', 25), ('water', 15), ('oil', 12)], 'dimsim')
whole('Spring rolls, fried (2)', 'Asian', '2 rolls', 'Spring roll, meat & vegetable filling, commercial, deep fried', 120)
dish('Chicken satay skewers with rice', 'Asian', '1 plate', [('thigh_baked', 150), ('pb', 30), ('coconut_milk', 40), ('sugar', 5), ('soy', 8), ('rice', 200)], 'sate')
dish('Beef rendang with rice', 'Asian', '1 plate', [('beef_diced', 150), ('coconut_milk', 100), ('curry_paste', 20), ('sugar', 8), ('rice', 250)], 'malaysian indonesian curry')
dish('Honey chicken with rice', 'Asian', '1 plate', [('chicken', 130), ('flour', 30), ('oil', 25), ('honey', 30), ('rice', 250)], 'chinese takeaway')
dish('Sweet and sour pork with rice', 'Asian', '1 plate', [('pork_mince', 120), ('flour', 30), ('oil', 25), ('pineapple', 40), ('capsicum', 30), ('tomato_sauce', 30), ('sugar', 15), ('vinegar', 10), ('rice', 250)], 'chinese takeaway', note='pork mince stands in for diced pork')

# ---------------------------------------------------------------- Mexican
dish('Beef burrito', 'Mexican', '1 burrito', [('tortilla', 95), ('mince', 120), ('rice', 120), ('beans', 60), ('cheddar', 30), ('salsa', 40), ('sour_cream', 30), ('lettuce', 15)], 'burrito guzman mexican')
dish('Chicken burrito', 'Mexican', '1 burrito', [('tortilla', 95), ('thigh', 130), ('rice', 120), ('beans', 60), ('cheddar', 30), ('salsa', 40), ('avocado', 40), ('lettuce', 15)], 'burrito guzman mexican')
dish('Chicken burrito bowl', 'Mexican', '1 bowl', [('rice', 180), ('thigh', 130), ('beans', 80), ('corn', 40), ('salsa', 50), ('cheddar', 25), ('sour_cream', 30), ('lettuce', 30), ('avocado', 50)], 'burrito bowl mexican')
dish('Beef tacos, hard shell (3)', 'Mexican', '3 tacos', [('taco_shell', 36), ('mince', 120), ('taco_mix', 6), ('cheddar', 25), ('lettuce', 20), ('tomato', 40), ('sour_cream', 20), ('salsa', 20)], 'taco mexican')
dish('Beef nachos', 'Mexican', '1 plate', [('corn_chips', 80), ('mince', 100), ('beans', 60), ('cheddar', 50), ('salsa', 60), ('sour_cream', 40), ('avocado', 40)], 'nacho mexican')
dish('Chicken & cheese quesadilla', 'Mexican', '1 quesadilla', [('tortilla', 95), ('thigh', 80), ('cheddar', 60), ('oil', 5), ('salsa', 20)], 'mexican')

# ---------------------------------------------------------------- Kebabs and Middle Eastern
doner = [('lamb_mince', 120), ('lamb_fat', 20)]
garlic_sauce = [('mayo', 20), ('yoghurt', 15)]
dish('Doner kebab (lamb)', 'Kebab', '1 kebab', [('pita', 100)] + doner + [('lettuce', 30), ('tomato', 40), ('onion', 15)] + garlic_sauce + [('tomato_sauce', 10)], 'kebab doner yiros gyros wrap', note='lamb mince + lamb fat stand in for doner meat; mayo + yoghurt for garlic sauce')
dish('Chicken kebab', 'Kebab', '1 kebab', [('pita', 100), ('thigh_baked', 140), ('lettuce', 30), ('tomato', 40), ('onion', 15)] + garlic_sauce + [('tomato_sauce', 10)], 'kebab wrap')
dish('Halal snack pack (HSP)', 'Kebab', '1 regular pack', [('chips', 300)] + [('lamb_mince', 130), ('lamb_fat', 20)] + [('cheddar', 40), ('mayo', 30), ('yoghurt', 20), ('tomato_sauce', 20), ('bbq', 20)], 'hsp snack pack doner chips', note='a large pack can be 1.5x this')
dish('Falafel wrap', 'Kebab', '1 wrap', [('pita', 100), ('chickpeas', 70), ('flour', 10), ('oil', 15), ('hummus', 40), ('lettuce', 30), ('tomato', 40), ('tahini', 10)], 'falafel vegetarian vegan')
dish('Chicken souvlaki (pita)', 'Kebab', '1 souvlaki', [('pita', 100), ('thigh_baked', 130), ('yoghurt', 40), ('cucumber', 15), ('tomato', 30), ('onion', 15), ('chips', 30)], 'souvlaki gyros yiros greek')
dish('Lamb souvlaki (pita)', 'Kebab', '1 souvlaki', [('pita', 100), ('lamb_diced', 130), ('yoghurt', 40), ('cucumber', 15), ('tomato', 30), ('onion', 15), ('chips', 30)], 'souvlaki gyros yiros greek')
dish('Chicken shawarma plate', 'Kebab', '1 plate', [('rice', 200), ('thigh_baked', 160), ('hummus', 40), ('lettuce', 30), ('tomato', 40), ('cucumber', 30), ('mayo', 15), ('yoghurt', 15), ('pita', 50)], 'shawarma lebanese')

# ---------------------------------------------------------------- Burgers, fried and takeaway
whole('Cheeseburger (fast food)', 'Takeaway', '1 burger', 'Hamburger, white roll, beef patty, with cheese, onion, pickles & sauce, fast food chain', 120, 'hamburger maccas mcdonalds')
whole('Burger with salad (takeaway shop)', 'Takeaway', '1 burger', 'Hamburger, white roll, beef patty, with salad, independent takeaway outlet', 250, 'hamburger')
dish('Burger with the lot', 'Takeaway', '1 burger', [('roll', 90), ('mince', 130), ('egg', 50), ('bacon', 25), ('cheddar', 20), ('beetroot', 30), ('pineapple', 30), ('lettuce', 15), ('tomato', 30), ('onion_fried', 20), ('tomato_sauce', 15)], 'aussie burger hamburger')
dish('Fried chicken burger', 'Takeaway', '1 burger', [('roll', 80), ('fried_chicken', 120), ('lettuce', 15), ('mayo', 20)], 'chicken burger zinger')
dish('Fish and chips (1 piece + chips)', 'Takeaway', '1 serve', [('flake', 180), ('chips', 250), ('mayo', 20), ('lemon', 5)], 'flake fish n chips', note='battered flake (shark) from AFCD')
whole('Fried chicken pieces (3)', 'Takeaway', '3 pieces, meat only', 'Chicken piece, flesh, skin & fat, coated, fast food outlet, fried', 250, 'kfc fried chicken', note='edible weight, bones excluded')
whole('Chicken nuggets (10)', 'Takeaway', '10 nuggets', 'Chicken, nugget, purchased from independent takeaway & fast food chain, fried, undefined oil', 165, 'mcnuggets nuggets')
whole('Hot chips, large', 'Takeaway', '1 large', 'Potato, chips, regular, independent takeaway outlet, deep fried, blended oil, salted', 250, 'chips fries')
whole('Hot dog', 'Takeaway', '1 hot dog', 'Hot dog, bread roll, frankfurt & sauce filling', 150, 'frankfurt')
dish('Sausage sizzle', 'Takeaway', '1 sausage in bread', [('bread', 35), ('sausage', 65), ('onion_fried', 15), ('tomato_sauce', 10)], 'bunnings snag sausage sandwich')
whole('Meat pie', 'Takeaway', '1 pie', 'Pie, savoury, meat, commercial, ready to eat', 175, 'pie four n twenty')
whole('Sausage roll', 'Takeaway', '1 roll', 'Sausage roll, commercial, ready to eat', 130)
dish('Chicken parma with chips & salad', 'Takeaway', '1 plate', [('schnitzel', 200), ('oil', 15), ('ham', 20), ('pasta_sauce', 60), ('mozz', 50), ('chips', 200), ('lettuce', 30), ('tomato', 30), ('cucumber', 20), ('dressing', 10)], 'parmi parmigiana pub')
dish('Chicken schnitzel with chips & salad', 'Takeaway', '1 plate', [('schnitzel', 200), ('oil', 15), ('chips', 200), ('lettuce', 30), ('tomato', 30), ('cucumber', 20), ('dressing', 10), ('lemon', 5)], 'schnitty pub')
dish('Pepperoni pizza (2 slices)', 'Takeaway', '2 slices of a large', [('pizza_cheese', 200), ('pepperoni', 25)], 'pizza')
whole('Margherita pizza (2 slices)', 'Takeaway', '2 slices of a large', 'Pizza, cheese & tomato, commercial', 220, 'pizza cheese')
whole('Supreme pizza (2 slices)', 'Takeaway', '2 slices of a large', 'Pizza, supreme, takeaway style', 240, 'pizza')
whole('Hawaiian pizza (2 slices)', 'Takeaway', '2 slices of a large', 'Pizza, ham & pineapple, takeaway style', 240, 'pizza ham pineapple')

# ---------------------------------------------------------------- Pasta and Italian
whole('Spaghetti bolognese', 'Pasta', '1 bowl', 'Pasta dish, homemade, cooked unfilled pasta, homemade beef bolognese sauce & added vegetables', 450, 'spag bol')
whole('Lasagne (beef)', 'Pasta', '1 serve', 'Lasagne, beef, homemade', 350, 'lasagna')
dish('Spaghetti carbonara', 'Pasta', '1 bowl', [('pasta', 250), ('bacon', 40), ('yolk', 30), ('parmesan', 20), ('cream', 60), ('butter', 5)], 'carbonara')
dish('Pesto pasta', 'Pasta', '1 bowl', [('pasta', 250), ('pesto', 50), ('parmesan', 10)])
dish('Creamy chicken & mushroom pasta', 'Pasta', '1 bowl', [('pasta_egg', 250), ('chicken', 100), ('cream', 80), ('parmesan', 15), ('butter', 10), ('mushroom', 40)], 'fettuccine alfredo boscaiola')
dish('Pasta napoli (tomato)', 'Pasta', '1 bowl', [('pasta', 250), ('pasta_sauce', 150), ('parmesan', 10), ('olive_oil', 5)], 'napolitana arrabbiata')
whole('Macaroni and cheese', 'Pasta', '1 bowl', 'Macaroni & cheese, homemade, cooked unfilled pasta, homemade cheese sauce', 350, 'mac n cheese')
dish('Mushroom risotto', 'Pasta', '1 bowl', [('rice', 250), ('mushroom', 80), ('parmesan', 25), ('butter', 15), ('cream', 20), ('onion_fried', 20)], 'risotto', note='boiled white rice stands in for arborio')

# ---------------------------------------------------------------- Breakfast and cafe
dish('Big breakfast', 'Breakfast & cafe', '1 plate', [('egg', 100), ('bacon', 50), ('sausage', 60), ('mushroom', 60), ('tomato', 60), ('sourdough', 80), ('butter', 10), ('potato_baked', 60), ('oil', 8)], 'brekky fry up hash brown')
dish('Smashed avo on toast with feta & egg', 'Breakfast & cafe', '1 plate', [('sourdough', 80), ('avocado', 80), ('feta', 25), ('egg_poached', 50), ('lemon', 5), ('olive_oil', 5)], 'avocado toast avo')
dish('Eggs benedict with bacon', 'Breakfast & cafe', '1 plate', [('muffin', 70), ('egg_poached', 100), ('bacon', 40), ('butter', 30), ('yolk', 15), ('lemon', 3)], 'eggs benny hollandaise')
dish('Bacon & egg roll', 'Breakfast & cafe', '1 roll', [('roll', 70), ('bacon', 40), ('egg', 50), ('bbq', 15), ('butter', 5)], 'bacon and egg sandwich bacon egg roll')
dish('Ham & cheese toastie', 'Breakfast & cafe', '1 toastie', [('bread', 70), ('ham', 40), ('cheddar', 30), ('butter', 10)], 'jaffle toasted sandwich')
dish('BLT sandwich', 'Breakfast & cafe', '1 sandwich', [('toast', 70), ('bacon', 50), ('lettuce', 15), ('tomato', 40), ('mayo', 15)], 'bacon lettuce tomato')
dish('Chicken caesar salad', 'Breakfast & cafe', '1 bowl', [('cos', 100), ('chicken_grilled', 120), ('bacon', 20), ('parmesan', 15), ('toast', 20), ('oil', 5), ('egg_boiled', 25), ('mayo', 30)], 'caesar salad', note='mayonnaise stands in for caesar dressing')
dish('Chicken & avocado wrap', 'Breakfast & cafe', '1 wrap', [('wrap', 60), ('chicken_grilled', 90), ('avocado', 40), ('lettuce', 20), ('tomato', 30), ('cheddar', 15), ('mayo', 10)], 'wrap')
dish('Chicken & salad roll', 'Breakfast & cafe', '1 roll', [('roll', 80), ('chicken_grilled', 70), ('lettuce', 15), ('tomato', 30), ('cucumber', 20), ('cheddar', 15), ('mayo', 10)], 'sandwich')
dish('Ham, cheese & salad sandwich', 'Breakfast & cafe', '1 sandwich', [('bread', 70), ('ham', 40), ('cheddar', 20), ('lettuce', 15), ('tomato', 30), ('butter', 5)], 'sanga sandwich')
dish('Pancakes with maple syrup & butter (3)', 'Breakfast & cafe', '3 pancakes', [('pancake', 180), ('butter', 10), ('maple', 40)], 'hotcakes')
dish('Granola with yoghurt & berries', 'Breakfast & cafe', '1 bowl', [('granola', 60), ('yoghurt', 150), ('blueberries', 60), ('honey', 10)], 'muesli parfait')
dish('Porridge with banana & honey', 'Breakfast & cafe', '1 bowl', [('porridge', 300), ('banana', 100), ('honey', 15)], 'oats oatmeal')
dish('Acai bowl', 'Breakfast & cafe', '1 bowl', [('banana_frozen', 100), ('blueberries_frozen', 100), ('apple_juice', 100), ('granola', 40), ('strawberries', 50), ('honey', 10)], 'açaí smoothie bowl', note='frozen berries stand in for acai')
dish('Banana bread with butter', 'Breakfast & cafe', '1 thick slice', [('banana_bread', 120), ('butter', 10)], 'banana loaf')

# ---------------------------------------------------------------- Home meals
roast_veg = [('potato_baked', 150), ('oil', 10), ('pumpkin_baked', 100), ('carrot_baked', 60), ('gravy', 60)]
dish('Roast chicken with roast vegetables', 'Home cooking', '1 plate', [('thigh_skin', 200)] + roast_veg, 'roast chook sunday roast')
dish('Roast lamb with roast vegetables', 'Home cooking', '1 plate', [('lamb_roast', 180)] + roast_veg + [('peas', 60)], 'sunday roast')
dish('Steak with mash & veg', 'Home cooking', '1 plate', [('rump', 220), ('potato_boiled', 200), ('butter', 10), ('milk', 20), ('broccoli', 80), ('carrot', 60)], 'steak and veg')
dish('Steak & chips (pub)', 'Home cooking', '1 plate', [('rump_fat', 300), ('chips', 200), ('lettuce', 40), ('tomato', 40), ('gravy', 60)], 'pub steak pepper sauce')
dish('Grilled salmon with rice & greens', 'Home cooking', '1 plate', [('salmon_grilled', 180), ('rice', 180), ('broccoli', 80), ('oil', 5), ('soy', 5)], 'salmon')
dish('Chilli con carne with rice', 'Home cooking', '1 bowl', [('mince', 150), ('beans', 100), ('tomato_can', 120), ('onion_fried', 30), ('oil', 8), ('rice', 200), ('sour_cream', 20)], 'chili')
dish('Cottage pie', 'Home cooking', '1 serve', [('mince', 150), ('gravy', 80), ('peas', 40), ('carrot', 40), ('potato_boiled', 200), ('butter', 10), ('milk', 20), ('cheddar', 20)], 'shepherds pie')
dish('Beef stew', 'Home cooking', '1 bowl', [('beef_diced', 180), ('potato_boiled', 120), ('carrot', 80), ('onion_fried', 40), ('gravy', 150), ('oil', 8)], 'casserole')
dish('Chicken noodle soup', 'Home cooking', '1 bowl', [('stock', 350), ('chicken', 80), ('egg_noodle', 60), ('carrot', 40), ('onion', 20)], 'chicken soup')
dish('Pumpkin soup', 'Home cooking', '1 bowl', [('pumpkin', 250), ('stock', 150), ('onion_fried', 20), ('cream', 20)])
dish('Minestrone', 'Home cooking', '1 bowl', [('stock', 250), ('tomato_can', 100), ('pasta', 50), ('beans', 60), ('carrot', 40), ('zucchini', 40), ('onion_fried', 20), ('olive_oil', 5), ('parmesan', 5)], 'soup')
dish('Tuna salad', 'Home cooking', '1 bowl', [('tuna', 95), ('lettuce', 60), ('tomato', 50), ('cucumber', 40), ('corn', 40), ('egg_boiled', 50), ('dressing', 20)])
dish('Greek salad', 'Home cooking', '1 side bowl', [('tomato', 100), ('cucumber', 80), ('red_onion', 20), ('olives', 20), ('feta', 40), ('olive_oil', 15)], 'salad horiatiki')
dish('Chicken, rice & broccoli (meal prep)', 'Home cooking', '1 container', [('chicken_grilled', 180), ('rice', 200), ('broccoli', 120), ('oil', 5)], 'meal prep bodybuilding')

# ---------------------------------------------------------------- Drinks and sweet
dish('Iced coffee (cafe, with ice cream)', 'Drinks', '1 glass', [('milk', 300), ('ice_cream', 60), ('espresso', 30), ('sugar', 10), ('cream', 20)], 'iced latte')
dish('Chocolate milkshake', 'Drinks', '1 large', [('milk', 380), ('ice_cream', 80), ('choc_powder', 30), ('sugar', 10)], 'thickshake shake')
dish('Banana & berry smoothie', 'Drinks', '1 large', [('milk', 250), ('banana', 100), ('strawberries', 60), ('yoghurt', 60), ('honey', 15)], 'smoothie')

r1 = lambda v: round(v, 1)
out = []
for d in D:
    tot = {k: 0.0 for k in NUT}
    grams = 0
    for key, g in d['parts']:
        f = ing(key)
        grams += g
        for k in NUT:
            tot[k] += (f[k] or 0) * g / 100.0
    per = {k: (round(tot[k] * 100 / grams) if k in ('kcal', 'na') else r1(tot[k] * 100 / grams)) for k in NUT}
    slug = re.sub(r'[^a-z0-9]+', '-', d['name'].lower()).strip('-')
    out.append({
        'id': 'dish:' + slug, 'src': 'dish', 'name': d['name'], 'cat': d['cat'], 'aka': d['aka'], 'note': d['note'],
        'serve': {'g': grams, 'label': d['label']}, 'per': per,
        'parts': [[I.get(k, k), g] for k, g in d['parts']]
    })
ids = [o['id'] for o in out]
assert len(ids) == len(set(ids)), 'duplicate dish id'

js = ('/* Common dishes as typical single serves, built by tools/build_dishes.py from AFCD ingredients.\n'
      '   Recipes and portions are estimates (takeaway serves often vary by +/-30%); nutrients per 100 g come from\n'
      '   the Australian Food Composition Database (FSANZ). Do not edit by hand: change the script and rebuild. */\n'
      '(function (root) {\n  var DISHES = ' + json.dumps(out, ensure_ascii=False, separators=(',', ':')) + ';\n'
      '  root.DISHES = DISHES;\n  if (typeof module !== "undefined" && module.exports) module.exports = DISHES;\n'
      '})(typeof window !== "undefined" ? window : globalThis);\n')
open(os.path.join(ROOT, 'js', 'dishes.js'), 'w', encoding='utf-8').write(js)
print(len(out), 'dishes,', len(js) // 1024, 'KB')
for o in out:
    s = o['serve']['g']; k = o['per']
    print('%-46s %4d g %5d kcal  P%3d C%3d F%3d  sug %3d (free %3d)' % (o['name'][:46], s, k['kcal'] * s / 100, k['p'] * s / 100, k['c'] * s / 100, k['f'] * s / 100, k['sug'] * s / 100, k['fsug'] * s / 100))
