const assert = require('assert');
const fs = require('fs');
const C = require('../src/core.js');
const K = require('../src/cal.js');
const X = require('../src/xlsx.js');

let passed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; } }
const data = () => K.attach(null, C.emptyData());
const food = (date, desc, kcal, meal, p, c, f) => ({ id: C.newId(), date, desc, kcal, meal: meal || null, protein: p ?? null, carb: c ?? null, fat: f ?? null, createdAt: 0 });

t('tema varsayılanı ve temizleme', () => {
  assert.strictEqual(C.emptyData().settings.theme, 'onyx');
  assert.strictEqual(C.sanitize({ settings: { theme: 'ivory' } }).settings.theme, 'ivory');
  assert.strictEqual(C.sanitize({ settings: { theme: 'pembe' } }).settings.theme, 'onyx');
});

t('okuma', () => {
  assert.strictEqual(K.parseKcal('700'), 700);
  assert.strictEqual(K.parseKcal('1.200'), 1200);
  assert.strictEqual(K.parseKcal('700 kcal'), 700);
  assert.ok(isNaN(K.parseKcal('0')));
  assert.ok(isNaN(K.parseKcal('abc')));
  assert.strictEqual(K.parseKg('82,4'), 82.4);
  assert.strictEqual(K.parseKg('82.45') !== K.parseKg('82.45') || isNaN(K.parseKg('82.45')), true);
  assert.strictEqual(K.parseKg(''), null);
  assert.ok(isNaN(K.parseKg('5')));
  assert.strictEqual(K.parseGrams('14,5'), 14.5);
  assert.strictEqual(K.parseGrams(''), null);
  assert.strictEqual(K.fmtKg(82.4), '82,4 kg');
  assert.strictEqual(K.fmtKcal(2150), '2.150 kcal');
});

t('Mifflin-St Jeor hedefi', () => {
  const prof = { heightCm: 180, gender: 'erkek', birthYear: 1990, activity: 'masa', goal: 'koru', pace: 50 };
  // 2026'da 36 yaş: 10*85 + 6.25*180 - 5*36 + 5 = 1800 ; x1.2 = 2160
  const r = K.target(prof, 85, '2026-12-04');
  assert.strictEqual(r.bmr, 1800);
  assert.strictEqual(r.tdee, 2160);
  assert.strictEqual(r.target, 2160);
  assert.strictEqual(K.target(Object.assign({}, prof, { goal: 'ver' }), 85, '2026-12-04').target, 1610);
  assert.strictEqual(K.target(Object.assign({}, prof, { goal: 'al', pace: 25 }), 85, '2026-12-04').target, 2440);
  assert.strictEqual(K.target(Object.assign({}, prof, { heightCm: null }), 85, '2026-12-04'), null);
  assert.deepStrictEqual(K.missingProfile(K.defaultProfile()), ['boy', 'cinsiyet', 'doğum yılı', 'hareket seviyesi']);
});

t('kilo verirken sağlıklı alt sınır', () => {
  const prof = { heightCm: 158, gender: 'kadin', birthYear: 1970, activity: 'masa', goal: 'ver', pace: 50 };
  const r = K.target(prof, 52, '2026-12-04');
  // BMR = 520 + 987.5 - 280 - 161 = 1066.5 ; TDEE = 1279.8 -> 1280 ; 1280-550 < 1200 -> 1200
  assert.strictEqual(r.target, 1200);
  assert.ok(r.floored);
  const tiny = K.target(Object.assign({}, prof, { heightCm: 150 }), 42, '2026-12-04');
  assert.ok(tiny.target <= tiny.tdee, 'hedef günlük ihtiyacın üstüne çıkmaz');
});

t('kilo geçmişi', () => {
  const d = data();
  d.weights.push({ id: 'a', date: '2026-11-01', kg: 86, createdAt: 1 }, { id: 'b', date: '2026-11-20', kg: 84.6, createdAt: 2 }, { id: 'c', date: '2026-12-03', kg: 83.9, createdAt: 3 });
  assert.strictEqual(K.latestWeight(d, null).kg, 83.9);
  assert.strictEqual(K.weightFor(d, '2026-11-25').kg, 84.6);
  assert.strictEqual(K.weightFor(d, '2026-10-01').kg, 86);
  assert.strictEqual(K.weightSeries(d).length, 3);
});

t('gün ve hafta özeti', () => {
  const d = data();
  Object.assign(d.settings.profile, { heightCm: 180, gender: 'erkek', birthYear: 1990, activity: 'masa', goal: 'koru' });
  d.weights.push({ id: 'w', date: '2026-11-01', kg: 85, createdAt: 0 });
  d.foods.push(
    food('2026-11-30', 'Yağda yumurta', 700, 'kahvalti', 14, 2, 20),
    food('2026-11-30', 'Mercimek çorbası', 250, 'ogle'),
    food('2026-12-01', 'Lahmacun', 2400, 'aksam'),
    food('2026-11-30', 'Muz', 100, 'ara'),
  );
  assert.strictEqual(K.weekStart('2026-12-04'), '2026-11-30');
  assert.strictEqual(K.weekStart('2026-11-30'), '2026-11-30');
  assert.strictEqual(K.weekStart('2026-12-06'), '2026-11-30');
  assert.strictEqual(K.dayName('2026-11-30'), 'Pazartesi');
  const r = K.rangeSummary(d, '2026-11-30', '2026-12-06', '2026-12-04');
  assert.strictEqual(r.days.length, 7);
  assert.strictEqual(r.logged, 2);
  assert.strictEqual(r.total, 3450);
  assert.strictEqual(r.avg, 1725);
  assert.strictEqual(r.over, 1);
  assert.strictEqual(r.days[0].items[0].desc, 'Yağda yumurta');
  assert.strictEqual(r.days[0].items[2].desc, 'Muz');
  assert.ok(r.days[5].isFuture);
  assert.strictEqual(K.monthStart('2026-12-04'), '2026-12-01');
  assert.strictEqual(K.monthEnd('2026-02-10'), '2026-02-28');
  assert.strictEqual(K.rangeLabel('ay', '2026-12-01'), 'Aralık 2026');
  assert.strictEqual(K.rangeLabel('hafta', '2026-11-30'), '30 Kas – 6 Ara 2026');
});

t('sık yediklerin ve öğün', () => {
  const d = data();
  d.foods.push(food('2026-12-01', 'Yağda yumurta', 700), food('2026-12-02', 'yağda  yumurta', 650), food('2026-12-02', 'Tost', 400));
  const fr = K.frequentFoods(d, 6);
  assert.strictEqual(fr[0].count, 2);
  assert.strictEqual(fr[0].last.kcal, 650);
  assert.strictEqual(K.defaultMeal(8), 'kahvalti');
  assert.strictEqual(K.defaultMeal(13), 'ogle');
  assert.strictEqual(K.defaultMeal(19), 'aksam');
  assert.strictEqual(K.defaultMeal(23), 'ara');
});

t('kalori verisini temizleme', () => {
  const raw = {
    expenses: [{ id: 'x1', date: '2026-12-01', cat: 'yakit', amount: 100 }],
    settings: { profile: { heightCm: 180.4, gender: 'erkek', birthYear: 1990, activity: 'orta', goal: 'ver', pace: 25 } },
    weights: [{ id: 'x1', date: '2026-12-01', kg: 82.44 }, { date: '2026-12-02', kg: 10 }],
    foods: [{ id: 'f', date: '2026-12-01', desc: '  Yağda   yumurta ', kcal: 700, meal: 'kahvalti', protein: '14' }, { date: '2026-12-01', desc: '', kcal: 5 }, { date: '2026-12-01', desc: 'X', kcal: 1.5 }],
  };
  const d = K.attach(raw, C.sanitize(raw));
  assert.strictEqual(d.settings.profile.heightCm, 180);
  assert.strictEqual(d.settings.profile.pace, 25);
  assert.strictEqual(d.weights.length, 1);
  assert.strictEqual(d.weights[0].kg, 82.4);
  assert.notStrictEqual(d.weights[0].id, 'x1');
  assert.strictEqual(d.foods.length, 1);
  assert.strictEqual(d.foods[0].desc, 'Yağda yumurta');
  assert.strictEqual(d.foods[0].protein, 14);
});

t('kalori Excel dosyası', () => {
  const d = data();
  d.foods.push(food('2026-12-01', 'Yağda yumurta', 700, 'kahvalti', 14, 2, 20), food('2026-12-02', 'Tost & çay <sıcak>', 400));
  d.weights.push({ id: 'w', date: '2026-12-01', kg: 83.9, createdAt: 0 });
  fs.writeFileSync('/tmp/duzenim-kalori.xlsx', X.buildXlsx(K.calorieSheets(d, '2026-11-30', '2026-12-06', '2026-12-04', '30 Kas – 6 Ara 2026')));
});

console.log(`Kalori testleri geçti (${passed})`);
