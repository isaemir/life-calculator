const assert = require('assert');
const fs = require('fs');
const C = require('../src/core.js');
const X = require('../src/xlsx.js');

let passed = 0;
function t(name, fn) {
  try { fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; }
}

const D = (extra) => Object.assign(C.emptyData(), extra || {});
const exp = (date, cat, tl, note) => ({ id: C.newId(), date, cat, amount: Math.round(tl * 100), note: note || '', createdAt: 0 });
const inc = (date, type, tl, toNext) => ({ id: C.newId(), date, type, amount: Math.round(tl * 100), note: '', toNext: !!toNext, createdAt: 0 });

t('dönem başlangıcı', () => {
  assert.strictEqual(C.periodStartFor('2026-12-10', 10), '2026-12-10');
  assert.strictEqual(C.periodStartFor('2026-12-09', 10), '2026-11-10');
  assert.strictEqual(C.periodStartFor('2026-12-04', 10), '2026-11-10');
  assert.strictEqual(C.periodStartFor('2027-01-05', 10), '2026-12-10');
  assert.strictEqual(C.periodStartFor('2026-01-09', 10), '2025-12-10');
  assert.strictEqual(C.periodEnd('2026-11-10'), '2026-12-09');
  assert.strictEqual(C.periodEnd('2026-12-10'), '2027-01-09');
  assert.strictEqual(C.periodEnd('2027-01-10'), '2027-02-09');
  assert.strictEqual(C.periodLabel('2026-11-10'), '10 Kas – 9 Ara 2026');
  assert.strictEqual(C.periodLabel('2026-12-10'), '10 Ara 2026 – 9 Oca 2027');
});

t('tutar okuma', () => {
  assert.strictEqual(C.parseAmount('850'), 85000);
  assert.strictEqual(C.parseAmount('850,50'), 85050);
  assert.strictEqual(C.parseAmount('850,5'), 85050);
  assert.strictEqual(C.parseAmount('1.250,75'), 125075);
  assert.strictEqual(C.parseAmount('12.500'), 1250000);
  assert.strictEqual(C.parseAmount('1250.50'), 125050);
  assert.strictEqual(C.parseAmount('₺ 300'), 30000);
  assert.strictEqual(C.parseAmount('300 TL'), 30000);
  assert.strictEqual(C.parseAmount('1250,'), 125000);
  assert.ok(isNaN(C.parseAmount('')));
  assert.ok(isNaN(C.parseAmount('0')));
  assert.ok(isNaN(C.parseAmount('abc')));
  assert.ok(isNaN(C.parseAmount('-50')));
  assert.ok(isNaN(C.parseAmount('1,2,3')));
});

t('para yazımı', () => {
  assert.strictEqual(C.fmtMoney(1425000), '₺14.250');
  assert.strictEqual(C.fmtMoney(85050), '₺850,50');
  assert.strictEqual(C.fmtMoney(-120000), '−₺1.200');
  assert.strictEqual(C.fmtMoney(3200000, { plus: true }), '+₺32.000');
  assert.strictEqual(C.fmtMoney(0), '₺0');
  assert.strictEqual(C.amountToInput(85050), '850,50');
  assert.strictEqual(C.amountToInput(85000), '850');
});

t('devreden bakiye (artı ve eksi)', () => {
  const data = D({
    incomes: [inc('2026-10-10', 'maas', 30000), inc('2026-11-10', 'maas', 30000), inc('2026-11-20', 'kazanilan', 2000)],
    expenses: [exp('2026-10-15', 'yakit', 28000), exp('2026-11-12', 'fatura', 35000)],
  });
  const res = C.compute(data, '2026-12-04');
  assert.deepStrictEqual(res.list.map(p => p.start), ['2026-10-10', '2026-11-10']);
  const oct = res.map['2026-10-10'];
  const nov = res.map['2026-11-10'];
  assert.strictEqual(oct.balance, 200000);
  assert.strictEqual(nov.carryIn, 200000);
  assert.strictEqual(nov.income, 3200000);
  assert.strictEqual(nov.balance, 200000 + 3200000 - 3500000);
  assert.ok(nov.isCurrent && oct.isPast);

  // eksi bakiye devretmesin
  data.settings.carryNegative = false;
  data.expenses.push(exp('2026-10-20', 'keyfi', 5000));
  const r2 = C.compute(data, '2026-12-04');
  assert.strictEqual(r2.map['2026-10-10'].balance, -300000);
  assert.strictEqual(r2.map['2026-11-10'].carryIn, 0);
  data.settings.carryNegative = true;
  const r3 = C.compute(data, '2026-12-04');
  assert.strictEqual(r3.map['2026-11-10'].carryIn, -300000);
});

t('boş aylar da zinciri bozmaz', () => {
  const data = D({ incomes: [inc('2026-08-10', 'maas', 1000)], expenses: [] });
  const res = C.compute(data, '2026-12-04');
  assert.strictEqual(res.list.length, 4);
  assert.strictEqual(res.current.carryIn, 100000);
  assert.strictEqual(res.current.balance, 100000);
});

t('maaş erken yatarsa yeni döneme sayılır', () => {
  assert.ok(C.canCountNext('2026-12-08', 10));
  assert.ok(C.canCountNext('2026-12-03', 10));
  assert.ok(!C.canCountNext('2026-12-02', 10));
  assert.ok(!C.canCountNext('2026-11-25', 10));
  const data = D({ incomes: [inc('2026-12-08', 'maas', 32000, true)], expenses: [] });
  const res = C.compute(data, '2026-12-08');
  assert.strictEqual(res.current.start, '2026-11-10');
  assert.strictEqual(res.current.income, 0);
  assert.strictEqual(res.pendingIncomes.length, 1);
  const later = C.compute(data, '2026-12-10');
  assert.strictEqual(later.current.start, '2026-12-10');
  assert.strictEqual(later.current.income, 3200000);
  assert.strictEqual(later.pendingIncomes.length, 0);
});

t('günlük harcama hakkı', () => {
  const data = D({ incomes: [inc('2026-11-10', 'maas', 12000)], expenses: [] });
  const res = C.compute(data, '2026-12-04');
  const dl = C.dailyAllowance(res.current, '2026-12-04');
  assert.strictEqual(dl.daysLeft, 6);
  assert.strictEqual(dl.perDay, 200000);
  const lastDay = C.dailyAllowance(C.compute(data, '2026-12-09').current, '2026-12-09');
  assert.strictEqual(lastDay.daysLeft, 1);
});

t('geçen dönemle karşılaştırma (aynı günler)', () => {
  const data = D({
    incomes: [],
    expenses: [
      exp('2026-10-11', 'disyemek', 1000), exp('2026-10-30', 'disyemek', 4000),
      exp('2026-11-11', 'disyemek', 1500), exp('2026-11-12', 'sigara', 200),
    ],
  });
  const res = C.compute(data, '2026-11-15');
  const cmp = C.compareWithPrev(res, '2026-11-10');
  assert.ok(cmp.partial);
  assert.strictEqual(cmp.byCat.disyemek.prev, 100000);
  assert.strictEqual(cmp.byCat.disyemek.pct, 50);
  assert.ok(cmp.byCat.sigara.isNew);
  const full = C.compareWithPrev(C.compute(data, '2026-12-20'), '2026-11-10');
  assert.ok(!full.partial);
  assert.strictEqual(full.byCat.disyemek.prev, 500000);
  assert.strictEqual(full.byCat.disyemek.pct, -70);
});

t('limitler', () => {
  assert.strictEqual(C.limitCrossing(200000, 250000, 300000), 'warn');
  assert.strictEqual(C.limitCrossing(250000, 310000, 300000), 'over');
  assert.strictEqual(C.limitCrossing(100000, 150000, 300000), null);
  assert.strictEqual(C.limitCrossing(250000, 260000, 300000), null);
  assert.strictEqual(C.limitInfo(270000, 300000).level, 'warn');
  assert.strictEqual(C.limitInfo(300000, 300000).level, 'over');
});

t('varsayılan gelir türü', () => {
  const data = D();
  assert.strictEqual(C.defaultIncomeType(C.compute(data, '2026-12-10'), '2026-12-10'), 'maas');
  assert.strictEqual(C.defaultIncomeType(C.compute(data, '2026-12-20'), '2026-12-20'), null);
  data.incomes.push(inc('2026-12-10', 'maas', 1000));
  assert.strictEqual(C.defaultIncomeType(C.compute(data, '2026-12-11'), '2026-12-11'), null);
});

t('bozuk veriyi temizleme', () => {
  const clean = C.sanitize({
    app: 'duzenim',
    settings: { startDay: 45, limits: { yakit: 500000, x: 5, keyfi: -3 }, carryNegative: false },
    expenses: [
      { id: 'a', date: '2026-12-01', cat: 'yakit', amount: 1500, note: 'Shell' },
      { id: 'a', date: '2026-12-02', cat: 'yakit', amount: 100 },
      { id: 'b', date: '2026-02-31', cat: 'yakit', amount: 100 },
      { id: 'c', date: '2026-12-01', cat: 'yok', amount: 100 },
      { id: 'd', date: '2026-12-01', cat: 'keyfi', amount: 1.5 },
    ],
    incomes: [{ id: 'e', date: '2026-12-10', type: 'alinan', amount: 5000, toNext: 'evet' }],
  });
  assert.strictEqual(clean.settings.startDay, 10);
  assert.strictEqual(clean.settings.carryNegative, false);
  assert.deepStrictEqual(clean.settings.limits, { yakit: 500000 });
  assert.strictEqual(clean.expenses.length, 2);
  assert.notStrictEqual(clean.expenses[0].id, clean.expenses[1].id);
  assert.strictEqual(clean.incomes.length, 1);
  assert.strictEqual(clean.incomes[0].toNext, false);
});

t('farklı başlangıç günü', () => {
  assert.strictEqual(C.periodStartFor('2026-12-04', 1), '2026-12-01');
  assert.strictEqual(C.periodStartFor('2026-12-04', 15), '2026-11-15');
  assert.strictEqual(C.periodEnd('2026-01-28'), '2026-02-27');
});

t('excel dosyası', () => {
  const data = D({
    incomes: [inc('2026-11-10', 'maas', 32000), inc('2026-11-25', 'alinan', 1500)],
    expenses: [exp('2026-11-11', 'yakit', 1500, 'Shell & <BP>'), exp('2026-11-12', 'disyemek', 420.5, 'öğle yemeği')],
  });
  data.settings.limits.disyemek = 300000;
  const res = C.compute(data, '2026-12-04');
  fs.writeFileSync('/tmp/duzenim-period.xlsx', X.buildXlsx(C.periodSheets(res, '2026-11-10')));
  fs.writeFileSync('/tmp/duzenim-all.xlsx', X.buildXlsx(C.allSheets(res)));
  assert.strictEqual(X.crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
});

t('5.1: yeni kalem, silinen temel kalem, eski harcamalar ve raporlar', () => {
  const raw = {
    settings: { startDay: 1, hiddenCats: ['sigara', 'olmayan'], limits: { 'k-1': 500000, sigara: 100000 } },
    cats: [{ id: 'k-1', name: 'Kira', icon: 'ev' }, { id: 'k-2', name: 'Eski kalem', icon: 'xx', deleted: true }, { id: 'yakit', name: 'Çakışan' }, { id: 'k-3', name: 'KİRA' }],
    expenses: [
      { id: 'a', date: '2026-12-01', cat: 'k-1', amount: 1500000 },
      { id: 'b', date: '2026-12-02', cat: 'sigara', amount: 10000 },
      { id: 'c', date: '2026-12-02', cat: 'k-2', amount: 2000 },
      { id: 'd', date: '2026-12-02', cat: 'k-9', amount: 3000 },
    ],
  };
  const d = C.sanitize(raw);
  assert.deepStrictEqual(d.cats.map(c => c.id), ['k-1', 'k-2']);
  assert.strictEqual(d.cats[1].icon, 'etiket');
  assert.deepStrictEqual(d.settings.hiddenCats, ['sigara']);
  assert.deepStrictEqual(d.expenses.map(e => e.id), ['a', 'b', 'c']);       // bilinmeyen kalem düşer, silinmişler kalır
  assert.strictEqual(d.settings.limits['k-1'], 500000);
  assert.ok(!C.ACTIVE_CATS.some(c => c.id === 'sigara' || c.id === 'k-2'));
  assert.ok(C.ACTIVE_CATS.some(c => c.id === 'k-1'));
  assert.strictEqual(C.CAT['k-2'].name, 'Eski kalem');
  const res = C.compute(d, '2026-12-05');
  assert.strictEqual(res.current.byCat['k-1'], 1500000);
  assert.strictEqual(res.current.byCat.sigara, 10000);
  const head = C.allSheets(res)[0].rows[0].map(c => (c && c.v !== undefined ? c.v : c));
  const names = JSON.stringify(head);
  assert.ok(names.includes('Kira') && names.includes('Sigara') && names.includes('Eski kalem'));   // harcaması olan silinmişler raporda
  const d2 = C.sanitize({ settings: { hiddenCats: ['yakit', 'evyemek', 'disyemek', 'sigara', 'fatura', 'keyfi', 'ekstra'] } });
  assert.deepStrictEqual(C.ACTIVE_CATS.map(c => c.id), ['ekstra']);     // en az bir kalem açık kalır
  assert.ok(!d2.settings.hiddenCats.includes('ekstra'));
  C.sanitize(null);
  assert.strictEqual(C.ACTIVE_CATS.length, 7);
});

t('5.2 temaları kaydedilir, bilinmeyen tema varsayılana döner', () => {
  for (const th of ['onyx', 'ivory', 'mono', 'gece', 'zumrut', 'bordo', 'kum', 'lavanta', 'deniz']) {
    const d = C.emptyData();
    d.settings.theme = th;
    assert.strictEqual(C.sanitize(JSON.parse(JSON.stringify(d))).settings.theme, th);
  }
  const d = C.emptyData();
  d.settings.theme = 'neon';
  assert.strictEqual(C.sanitize(d).settings.theme, 'onyx');
});

console.log(`Tüm testler geçti (${passed})`);
