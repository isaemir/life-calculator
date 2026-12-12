const assert = require('assert');
const C = require('../src/core.js');
const P = require('../src/para.js');
const PL = require('../src/plus.js');
const SY = require('../src/sync.js');

let passed = 0;
function t(name, fn) { try { fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; } }
const near = (a, b, eps) => Math.abs(a - b) < (eps || 1e-6);

const TR = {
  Update_Date: '2026-12-06 23:48:01',
  USD: { Type: 'Currency', Buying: 50.9806, Selling: 50.9868, Change: 0.21 },
  EUR: { Type: 'Currency', Buying: '55,2511', Selling: '55,2738', Change: '0,18' },
  JPY: { Type: 'Currency', Buying: 0.003173, Selling: 0.003181, Change: 0 },
  GRA: { Type: 'Gold', Buying: 6207.42, Selling: 6208.45, Change: 1.4 },
  CEYREKALTIN: { Type: 'Gold', Buying: 10230, Selling: 10414, Change: 2.4 },
  ONS: { Type: 'Gold', Buying: 0, Selling: 0, Change: 1.19 },
  XU100: { Type: 'Gold', Selling: 10922.46, Change: 0.31 },
  DBITCOIN: { Type: 'Gold', Selling: 0, Change: 8.45 },
};

t('katalog: kodlar tek, birikim birimleri hepsini kapsıyor', () => {
  const codes = C.FX_LIST.map(f => f.code);
  assert.strictEqual(new Set(codes).size, codes.length);
  assert.ok(codes.length >= 80);
  assert.ok(C.GOAL_UNITS.includes('CEYREKALTIN') && C.GOAL_UNITS.includes('GBP') && C.GOAL_UNITS[0] === 'TRY');
  assert.strictEqual(C.FX.XAU.name, 'Gram Altın');
  for (const f of C.FX_LIST) assert.ok(f.name && f.sym && ['cur', 'gold', 'metal', 'kripto'].includes(f.kind), f.code);
});

t('Truncgil: alış, satış, değişim, saat; JPY 100 kat düzeltilir; sıfırlar atlanır', () => {
  const r = P.fromTruncgil(TR, null);
  assert.strictEqual(r.src, 'Truncgil');
  assert.strictEqual(new Date(r.upd).toISOString(), '2026-12-06T20:48:01.000Z');
  assert.deepStrictEqual(r.items.USD, { b: 50.9806, s: 50.9868, c: 0.21 });
  assert.deepStrictEqual(r.items.EUR, { b: 55.2511, s: 55.2738, c: 0.18 });
  assert.ok(near(r.items.JPY.s, 0.3181) && near(r.items.JPY.b, 0.3173));
  assert.strictEqual(r.items.XAU.s, 6208.45);
  assert.ok(!r.items.BTC && !r.items.ONS && !r.items.XU100);
  /* önceki değer doğruysa ona göre de düzeltir */
  const again = P.fromTruncgil(TR, { JPY: { s: 0.32 } });
  assert.ok(near(again.items.JPY.s, 0.3181));
  assert.strictEqual(P.fromTruncgil({ USD: { Selling: 1 } }), null);
  assert.strictEqual(P.scaleOf('USD', 51, 50.9), 1);
});

t('birleştirme: altın çeşitleri gram altından yaklaşık, oranlar Truncgil’den', () => {
  const tr = P.fromTruncgil(TR, null);
  const ratios = P.goldRatios(tr.items);
  assert.ok(near(ratios.CEYREKALTIN, 10414 / 6208.45, 1e-4));
  const r = P.combine([tr], ratios);
  assert.ok(!r.items.CEYREKALTIN.x, 'kaynakta olan yaklaşık değil');
  assert.strictEqual(r.items.YARIMALTIN.x, 1);
  assert.ok(near(r.items.YARIMALTIN.s, 6208.45 * P.GOLD_RATIOS.YARIMALTIN, 1e-6));
  assert.strictEqual(r.USD, 50.9868);
  assert.strictEqual(r.XAU, 6208.45);
  /* yedek kaynaklar */
  const cb = P.fromCoinbase({ data: { currency: 'TRY', rates: { USD: '0.0196', EUR: '0.0181', XAU: '0.0000052', XAG: '0.0004', BTC: '0.0000002' } } });
  assert.ok(near(cb.items.USD.s, 1 / 0.0196) && near(cb.items.XAU.s, 1 / 0.0000052 / P.OZ));
  assert.ok(cb.items.GUMUS.s > 0 && cb.items.BTC.s > 0);
  const ecb = P.fromEcb({ base: 'TRY', date: '2026-12-04', rates: { USD: 0.0196, EUR: 0.0181, GBP: 0.0151 } });
  assert.ok(near(ecb.items.GBP.s, 1 / 0.0151));
  const both = P.combine([null, cb, ecb, P.fromXaus({ xau: { price: 6150 } })]);
  assert.strictEqual(both.src, 'Coinbase');
  assert.ok(near(both.items.GBP.s, 1 / 0.0151), 'eksik ECB’den');
  assert.ok(both.items.CEYREKALTIN.x);
  assert.strictEqual(P.combine([null, null]), null);
});

t('çevirme ve biçim', () => {
  const r = P.combine([P.fromTruncgil(TR, null)]);
  assert.ok(near(P.convert(100, 'USD', 'TRY', r), 5098.06));
  assert.ok(near(P.convert(1000, 'TRY', 'USD', r), 1000 / 50.9868));
  assert.ok(near(P.convert(1, 'EUR', 'USD', r), 55.2511 / 50.9868));
  assert.strictEqual(P.toKurus(2000, 'USD', r, 's'), 101974);
  assert.strictEqual(P.toKurus(2000, 'USD', r, 'b'), 101961);
  assert.strictEqual(P.toKurus(500, 'TRY', r), 500);
  assert.strictEqual(P.toKurus(100, 'GBP', r), null);
  assert.strictEqual(P.toKurus(100, 'USD', { USD: 50 }), 5000, 'eski önbellek biçimi');
  assert.strictEqual(P.fmtRate(50.9868), '50,9868');
  assert.strictEqual(P.fmtRate(6208.45), '6.208,45');
  assert.strictEqual(P.fmtRate(0.0006), '0,0006');
  assert.strictEqual(P.fmtRate(NaN), '—');
  assert.strictEqual(P.fmtChange(0.21), '+%0,21');
  assert.strictEqual(P.fmtChange(-1.5), '−%1,50');
  assert.strictEqual(P.fmtAmount(2000, 'USD'), '$20');
  assert.strictEqual(P.fmtAmount(2050, 'USD'), '$20,50');
  assert.strictEqual(P.fmtAmount(150, 'CEYREKALTIN'), '1,5 çeyrek');
  assert.strictEqual(P.fmtAmount(5000, 'CHF'), '50 CHF');
  assert.strictEqual(PL.fmtUnits(1250, 'XAU'), '12,5 g');
  assert.strictEqual(P.parseUnits('1,5 çeyrek'), 150);
  assert.deepStrictEqual(P.findFx('çeyrek').map(f => f.code), ['CEYREKALTIN']);
  assert.ok(P.findFx('dolar').some(f => f.code === 'USD'));
  assert.ok(P.findFx('altin').length >= 10);
});

t('kur geçmişi ve günlük değişim', () => {
  let h = P.histAdd({}, { USD: { s: 50 }, XAU: { s: 6000, x: 1 } }, '2026-12-05', ['USD', 'XAU']);
  assert.deepStrictEqual(h, { USD: [['2026-12-05', 50]] }, 'yaklaşık değer kaydedilmez');
  h = P.histAdd(h, { USD: { s: 51 } }, '2026-12-06', ['USD']);
  h = P.histAdd(h, { USD: { s: 51.5 } }, '2026-12-06', ['USD']);
  assert.deepStrictEqual(h.USD, [['2026-12-05', 50], ['2026-12-06', 51.5]]);
  assert.ok(near(P.changeOf({ items: { USD: { s: 51.5, c: null } } }, h, 'USD', '2026-12-06'), 3));
  assert.strictEqual(P.changeOf({ items: { USD: { s: 51.5, c: 0.4 } } }, h, 'USD', '2026-12-06'), 0.4);
  for (let i = 0; i < 60; i++) h = P.histAdd(h, { USD: { s: 52 } }, C.addDays('2026-12-07', i), ['USD']);
  assert.strictEqual(h.USD.length, 45);
  const ser = P.series(P.ecbSeries({ rates: { '2026-11-20': { TRY: 49 }, '2026-11-21': { TRY: 49.2 } } }), { USD: [['2026-11-21', 99], ['2026-11-22', 49.5]] }, 'USD', '2026-12-06', 30);
  assert.deepStrictEqual(ser, [['2026-11-20', 49], ['2026-11-21', 49.2], ['2026-11-22', 49.5]]);
});

t('kur alarmı', () => {
  const r = { items: { USD: { b: 50.9, s: 51.1 } } };
  const a = [
    { id: 'a', code: 'USD', side: 's', op: 'ge', v: 51, on: true, firedAt: null },
    { id: 'b', code: 'USD', side: 'b', op: 'ge', v: 51, on: true, firedAt: null },
    { id: 'c', code: 'USD', side: 's', op: 'le', v: 52, on: false, firedAt: null },
    { id: 'd', code: 'USD', side: 's', op: 'le', v: 52, on: true, firedAt: 5 },
  ];
  assert.deepStrictEqual(P.dueAlarms(a, r).map(x => x.id), ['a']);
  assert.strictEqual(P.alarmText(a[0]), 'ABD Doları satış ≥ 51 ₺');
});

t('veri: döviz ayarları ve borçlar temizleniyor', () => {
  const raw = {
    fx: { watch: 'USD,XXX,USD,CEYREKALTIN', strip: 'EUR,USD,XAU,GBP,CHF', alarms: [{ id: 'a1', code: 'USD', v: 51 }, { code: 'NOPE', v: 1 }, { code: 'EUR', v: -2 }] },
    debts: [
      { id: 'd1', kind: 'alacak', who: '  Ahmet  ', phone: '0532 111 22 33', unit: 'TRY', amount: 60000, date: '2026-12-01',
        plan: { n: 3, first: '2026-12-10', step: 'ay' }, pays: [{ id: 'p1', date: '2026-12-05', amount: 25000, tl: 25000 }, { id: 'p1', date: '2026-12-06', amount: 100 }] },
      { kind: 'borc', who: 'Banka', unit: 'USD', amount: 100000, date: '2026-11-01', due: '2026-12-20', plan: { n: 1, first: '2026-12-01' } },
      { kind: 'x', who: 'A', unit: 'TRY', amount: 1, date: '2026-12-01' },
      { kind: 'borc', who: '', unit: 'TRY', amount: 1, date: '2026-12-01' },
      { kind: 'borc', who: 'B', unit: 'ABC', amount: 1, date: '2026-12-01' },
    ],
  };
  const d = P.attach(raw, { settings: {}, expenses: [{ id: 'd1' }] });
  assert.deepStrictEqual([d.fx.watch, d.fx.strip], ['USD,CEYREKALTIN', 'EUR,USD,XAU,GBP']);
  assert.strictEqual(d.fx.alarms.length, 1);
  assert.deepStrictEqual(d.fx.alarms[0], { id: 'a1', code: 'USD', side: 's', op: 'ge', v: 51, on: true, firedAt: null, createdAt: 0, updatedAt: 0 });
  assert.strictEqual(d.debts.length, 2);
  const [a, b] = d.debts;
  assert.notStrictEqual(a.id, 'd1', 'çakışan kimlik yenilendi');
  assert.strictEqual(a.who, 'Ahmet');
  assert.strictEqual(a.phone, '05321112233');
  assert.strictEqual(a.pays.length, 2);
  assert.notStrictEqual(a.pays[0].id, a.pays[1].id);
  assert.strictEqual(b.plan, null, 'tek taksitli plan geçersiz');
  assert.strictEqual(b.due, '2026-12-20');
  const empty = P.attach({}, { settings: {} });
  assert.deepStrictEqual(empty.fx, { watch: P.DEF_WATCH, strip: P.DEF_STRIP, alarms: [] });
  assert.deepStrictEqual(empty.debts, []);
});

t('borç: taksitler, sıradaki vade, durum, toplam', () => {
  const d = P.attach({ debts: [
    { id: 'x', kind: 'alacak', who: 'Ahmet', unit: 'TRY', amount: 60001, date: '2026-12-01', plan: { n: 3, first: '2026-12-10', step: 'ay' }, pays: [{ id: 'p', date: '2026-12-05', amount: 25000, tl: 25000 }] },
    { id: 'y', kind: 'borc', who: 'Mehmet', unit: 'USD', amount: 10000, date: '2026-11-01', due: '2026-12-08' },
    { id: 'z', kind: 'borc', who: 'Ayşe', unit: 'XAU', amount: 500, date: '2026-11-01' },
    { id: 'w', kind: 'alacak', who: 'Can', unit: 'TRY', amount: 1000, date: '2026-11-01', pays: [{ id: 'q', date: '2026-11-02', amount: 1000 }] },
  ] }, { settings: {} });
  const [x, y, z, w] = d.debts;
  assert.deepStrictEqual(P.schedule(x).map(i => [i.date, i.amount]), [['2026-12-10', 20000], ['2027-01-10', 20000], ['2027-02-10', 20001]]);
  assert.deepStrictEqual(P.nextDue(x, '2026-12-20'), { date: '2027-01-10', amount: 15000, index: 2, of: 3, late: false, days: 21 });
  assert.strictEqual(P.leftOf(x), 35001);
  assert.strictEqual(P.statusOf(y, '2026-12-09'), 'late');
  assert.strictEqual(P.statusOf(y, '2026-12-06'), 'soon');
  assert.strictEqual(P.statusOf(z, '2026-12-06'), 'open');
  assert.strictEqual(P.statusOf(w, '2026-12-06'), 'closed');
  assert.strictEqual(P.nextDue(w, '2026-12-06'), null);
  const weekly = P.schedule({ amount: 300, plan: { n: 3, first: '2026-12-01', step: 'hafta' } });
  assert.deepStrictEqual(weekly.map(i => i.date), ['2026-12-01', '2026-12-08', '2026-12-15']);
  const r = { items: { USD: { b: 50, s: 51 }, XAU: { b: 6000, s: 6100 } } };
  const tot = P.totals(d.debts, r, '2026-12-09');
  assert.deepStrictEqual(tot, { alacak: 35001, borc: 510000 + 3050000, nAlacak: 1, nBorc: 2, late: 1, soon: 0, missing: false });
  assert.ok(P.totals(d.debts, {}, '2026-12-09').missing);
  const ag = P.debtAgenda(d, '2026-12-01', '2027-01-31', '2026-12-09');
  assert.deepStrictEqual(ag.map(i => [i.date, i.debt.who, i.amount, i.late]), [['2026-12-08', 'Mehmet', 10000, true], ['2027-01-10', 'Ahmet', 15000, false]]);
  assert.ok(P.whatsappText(x, '2026-12-20').includes('Kalan ₺350,01'));
  assert.strictEqual(P.waLink({ phone: '05321112233' }, 'a b'), 'https://wa.me/905321112233?text=a%20b');
  assert.strictEqual(P.waLink({ phone: '' }, 'x'), 'https://wa.me/?text=x');
  const sheet = P.debtSheet(d, r, '2026-12-09');
  assert.strictEqual(sheet.name, 'Borç ve alacak');
  assert.strictEqual(sheet.rows[1][1], 'Ahmet');
  assert.strictEqual(P.guessKind("Ahmet'e 500 TL borç verdim"), 'alacak');
  assert.strictEqual(P.guessKind('Mehmetten 2000 lira borç aldım'), 'borc');
});

t('bildirimler: vadeden bir gün önce ve o gün', () => {
  const d = P.attach({ debts: [{ id: 'x', kind: 'borc', who: 'Banka', unit: 'TRY', amount: 5000, date: '2026-12-01', due: '2026-12-10' }] }, { settings: {} });
  d.settings = { notify: { on: true, debt: true } };
  const now = new Date(2026, 11, 8, 12, 0).getTime();
  const atMs = (date, hhmm) => { const [y, m, dd] = date.split('-').map(Number); const [h, mi] = hhmm.split(':').map(Number); return new Date(y, m - 1, dd, h, mi).getTime(); };
  const list = P.debtReminders(d, now, 7, atMs);
  assert.deepStrictEqual(list.map(x => x.title), ['Yarın · Borç ödemesi', 'Bugün · Borç ödemesi']);
  assert.strictEqual(list[0].body, 'Banka · ₺50');
  d.settings.notify.debt = false;
  assert.deepStrictEqual(P.debtReminders(d, now, 7, atMs), []);
});

t('çekirdek: sistem kalemleri, gelir türleri, dövizle harcama', () => {
  const d = C.sanitize({
    expenses: [
      { id: 'e1', date: '2026-12-01', cat: 'borc', amount: 1000, debtId: 'd1' },
      { id: 'e2', date: '2026-12-01', cat: 'keyfi', amount: 101974, fx: { u: 'USD', a: 2000, r: 50.987 } },
      { id: 'e3', date: '2026-12-01', cat: 'keyfi', amount: 100, fx: { u: 'XXX', a: 1, r: 1 } },
    ],
    incomes: [{ id: 'i1', date: '2026-12-01', type: 'tahsilat', amount: 500, debtId: 'd1' }, { id: 'i2', date: '2026-12-01', type: 'borcal', amount: 700 }],
    cats: [{ id: 'borc', name: 'Sahte' }],
  });
  assert.strictEqual(d.expenses.length, 3);
  assert.strictEqual(d.expenses[0].debtId, 'd1');
  assert.deepStrictEqual(d.expenses[1].fx, { u: 'USD', a: 2000, r: 50.987 });
  assert.strictEqual(d.expenses[2].fx, undefined);
  assert.strictEqual(d.incomes.length, 2);
  assert.strictEqual(d.cats.length, 0, 'sistem kimliğiyle kalem eklenemez');
  C.useCats(d);
  assert.ok(C.CAT.borc.system && !C.ACTIVE_CATS.some(c => c.system));
  assert.ok(C.reportCats(id => id === 'borc').some(c => c.id === 'borc'));
  assert.ok(!C.reportCats(() => false).some(c => c.system));
  const res = C.compute(d, '2026-12-15');
  const per = res.map[C.periodStartFor('2026-12-01', d.settings.startDay)];
  assert.strictEqual(per.byType.tahsilat, 500);
  assert.strictEqual(per.byCat.borc, 1000);
});

t('eşitleme: izleme listesi ve borçlar birleşiyor', () => {
  const base = { fx: { watch: 'USD,EUR', strip: 'USD', alarms: [] }, debts: [] };
  const local = { fx: { watch: 'USD,EUR,GBP', strip: 'USD', alarms: [{ id: 'a', code: 'USD', v: 51 }] }, debts: [{ id: 'd', who: 'A', pays: [] }] };
  const remote = { fx: { watch: 'USD,EUR', strip: 'EUR,USD', alarms: [] }, debts: [{ id: 'e', who: 'B', pays: [] }] };
  const m = SY.merge(base, local, remote);
  assert.strictEqual(m.fx.watch, 'USD,EUR,GBP');
  assert.strictEqual(m.fx.strip, 'EUR,USD');
  assert.deepStrictEqual(m.fx.alarms.map(a => a.id), ['a']);
  assert.deepStrictEqual(m.debts.map(x => x.id).sort(), ['d', 'e']);
});

console.log(`para: ${passed} test geçti`);
