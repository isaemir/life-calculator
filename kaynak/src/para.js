/* Life Calculator - para: canlı kurlar, kur geçmişi ve alarmı, borç ve alacak (ekrandan bağımsız) */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const C = node ? require('./core.js') : root.Core;
  const L = node ? require('./life.js') : root.Life;

  const arr = v => (Array.isArray(v) ? v : []);
  const num = v => (Number.isFinite(v) ? v : 0);
  const OZ = 31.1034768;   // bir ons kaç gram
  const MAX_UNITS = 100000000000;

  /* ================= KURLAR =================
     Ortak biçim: { src, upd (kaynağın güncelleme anı, ms), items: { KOD: { b: alış, s: satış, c: günlük değişim %, x: 1 yaklaşık } } }
     Değerler 1 birimin TL karşılığıdır (gram altın için 1 gram, çeyrek için 1 adet). */
  const trNum = v => {
    if (typeof v === 'number') return v;
    if (typeof v !== 'string') return NaN;
    const s = v.trim().replace('%', '');
    if (!s || s === '-') return NaN;
    return Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s);
  };
  /* Kaynak bir kuru 100 kat kaydırırsa (Truncgil'de JPY) önceki ya da başka kaynaktaki değere göre düzeltir */
  function scaleOf(code, v, ref) {
    if (!(v > 0)) return 1;
    if (ref > 0) {
      const r = v / ref;
      if (r > 50 && r < 200) return 0.01;
      if (r > 0.005 && r < 0.02) return 100;
      return 1;
    }
    return code === 'JPY' && v < 0.05 ? 100 : 1;
  }
  /* "2026-12-06 23:48:01" İstanbul saati (UTC+3) → ms */
  function parseUpd(s) {
    const m = typeof s === 'string' && s.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 3, +m[5], +(m[6] || 0)) : null;
  }
  const TR_KEY = { GRA: 'XAU', DBITCOIN: 'BTC' };
  function fromTruncgil(j, prevItems) {
    if (!j || typeof j !== 'object') return null;
    const items = {};
    for (const key of Object.keys(j)) {
      const o = j[key];
      if (!o || typeof o !== 'object') continue;
      const code = TR_KEY[key] || key;
      if (!C.FX[code]) continue;
      let b = trNum(o.Buying);
      let s = trNum(o.Selling);
      if (!(s > 0) && b > 0) s = b;
      if (!(b > 0) && s > 0) b = s;
      if (!(s > 0)) continue;
      const k = scaleOf(code, s, prevItems && prevItems[code] && !prevItems[code].x ? prevItems[code].s : 0);
      const ch = trNum(o.Change);
      items[code] = { b: b * k, s: s * k, c: Number.isFinite(ch) && Math.abs(ch) < 100 ? ch : null };
    }
    if (!items.USD || !items.EUR) return null;
    return { src: 'Truncgil', upd: parseUpd(j.Update_Date), items };
  }
  /* Coinbase: 1 TL kaç birim; tersi alınır. Değerli madenler ons başına. */
  function fromCoinbase(j) {
    const r = j && j.data && j.data.rates;
    if (!r || (j.data.currency && j.data.currency !== 'TRY')) return null;
    const inv = k => { const x = Number(r[k]); return x > 0 ? 1 / x : NaN; };
    const items = {};
    const put = (code, v) => { if (v > 0 && Number.isFinite(v)) items[code] = { b: v, s: v, c: null }; };
    for (const f of C.FX_LIST) if (f.kind === 'cur') put(f.code, inv(f.code));
    put('XAU', inv('XAU') / OZ);
    put('GUMUS', inv('XAG') / OZ);
    put('GPL', inv('XPT') / OZ);
    put('PAL', inv('XPD') / OZ);
    put('BTC', inv('BTC'));
    if (!items.USD || !items.EUR) return null;
    return { src: 'Coinbase', upd: null, items };
  }
  /* Avrupa Merkez Bankası (Frankfurter, base=TRY): günde bir kez */
  function fromEcb(j) {
    const r = j && j.rates;
    if (!r || j.base !== 'TRY') return null;
    const items = {};
    for (const k of Object.keys(r)) {
      const x = Number(r[k]);
      if (C.FX[k] && C.FX[k].kind === 'cur' && x > 0) items[k] = { b: 1 / x, s: 1 / x, c: null };
    }
    if (!items.USD || !items.EUR) return null;
    return { src: 'ECB', upd: typeof j.date === 'string' ? Date.parse(`${j.date}T15:00:00Z`) : null, items };
  }
  function fromXaus(j) {
    const v = j && j.xau && Number(j.xau.price);
    return v > 0 ? { src: 'xaus', upd: null, items: { XAU: { b: v, s: v, c: null } } } : null;
  }
  /* Altın çeşitleri gram altına oranla (kaynakta yoksa, yaklaşık). Truncgil'e ulaşılınca oranlar güncellenir. */
  const GOLD_RATIOS = {
    HAS: 0.995, CEYREKALTIN: 1.6774, YARIMALTIN: 3.3343, TAMALTIN: 6.6583, CUMHURIYETALTINI: 6.8164,
    ATAALTIN: 6.8164, RESATALTIN: 6.8164, HAMITALTIN: 6.8164, IKIBUCUKALTIN: 16.1773, BESLIALTIN: 32.873,
    GREMSEALTIN: 16.671, '14AYARALTIN': 0.743, '18AYARALTIN': 0.8166, YIA: 0.9549,
  };
  function goldRatios(items) {
    const g = items && items.XAU;
    if (!g || g.x || !(g.s > 0)) return null;
    const out = {};
    for (const code of Object.keys(GOLD_RATIOS)) {
      const it = items[code];
      if (it && !it.x && it.s > 0) out[code] = Math.round(it.s / g.s * 100000) / 100000;
    }
    return Object.keys(out).length ? out : null;
  }
  function deriveGold(items, ratios) {
    const g = items.XAU;
    if (!g || !(g.s > 0)) return items;
    const rs = Object.assign({}, GOLD_RATIOS, ratios || {});
    for (const code of Object.keys(GOLD_RATIOS)) {
      if (items[code]) continue;
      const v = g.s * rs[code];
      if (v > 0) items[code] = { b: v, s: v, c: g.c, x: 1 };
    }
    return items;
  }
  /* Birinci kaynak kazanır; eksikler sonrakilerden. Eski sürümlerin okuduğu USD/EUR/XAU alanları da yazılır. */
  function combine(list, ratios) {
    const ok = list.filter(Boolean);
    if (!ok.length) return null;
    const items = {};
    for (let i = ok.length - 1; i >= 0; i--) Object.assign(items, ok[i].items);
    deriveGold(items, ratios);
    if (!items.USD) return null;
    const out = { src: ok[0].src, upd: ok[0].upd || null, items };
    out.USD = items.USD.s;
    if (items.EUR) out.EUR = items.EUR.s;
    if (items.XAU) out.XAU = items.XAU.s;
    return out;
  }
  /* 1 birimin TL karşılığı. side 's': satış (sen alırken), 'b': alış (sen satarken). */
  function rateOf(rates, code, side) {
    if (code === 'TRY') return 1;
    const it = rates && rates.items && rates.items[code];
    if (it) {
      const v = side === 'b' ? it.b : it.s;
      return v > 0 ? v : it.s > 0 ? it.s : NaN;
    }
    const v = rates && Number(rates[code]);
    return v > 0 ? v : NaN;
  }
  /* birim (yüzde biri cinsinden) → kuruş */
  function toKurus(units, code, rates, side) {
    if (code === 'TRY') return units;
    const r = rateOf(rates, code, side);
    return r > 0 ? Math.round(units * r) : null;
  }
  /* Çevirici: from biriminden to birimine (bozdururken alış, alırken satış kuru) */
  function convert(amount, from, to, rates) {
    if (from === to) return amount;
    const a = rateOf(rates, from, 'b');
    const b = rateOf(rates, to, 's');
    return a > 0 && b > 0 ? amount * a / b : NaN;
  }

  /* ---------- Biçim ---------- */
  const nf = {};
  const fmtN = (v, d) => (nf[d] || (nf[d] = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d }))).format(v);
  function fmtRate(v) {
    if (!(v > 0) || !Number.isFinite(v)) return '—';
    if (v >= 1000) return fmtN(v, 2);
    if (v >= 1) return fmtN(v, 4);
    const d = Math.min(8, Math.max(4, 3 - Math.floor(Math.log10(v))));
    return (nf['r' + d] || (nf['r' + d] = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 4, maximumFractionDigits: d }))).format(v);
  }
  /* Kullanıcının yazdığı eşik gibi değerler: gereksiz sıfırsız */
  function fmtPlain(v) {
    if (!(v > 0) || !Number.isFinite(v)) return '—';
    const d = v >= 1 ? 4 : 8;
    return (nf['p' + d] || (nf['p' + d] = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 0, maximumFractionDigits: d }))).format(v);
  }
  function fmtChange(c) {
    if (!Number.isFinite(c)) return '';
    const v = fmtN(Math.abs(c), 2);
    return c > 0.004 ? `+%${v}` : c < -0.004 ? `−%${v}` : `%${v}`;
  }
  const PREFIX = new Set(['$', '€', '£', '¥', '₽', '₹', '₺', '₿', '₴', '₾', '₼', '₸', '₪', '₱', '₫', '₩', '₡']);
  /* Birimli tutar (yüzde biri cinsinden): "$20", "20 CHF", "1,5 çeyrek", "12,5 g" */
  function fmtAmount(units, code, frac) {
    if (code === 'TRY' || !C.FX[code]) return C.fmtMoney(units);
    const f = C.FX[code];
    const abs = Math.abs(units) / 100;
    const d = frac != null ? frac : Number.isInteger(abs) || f.kind !== 'cur' ? 0 : 2;   // altın ve gram: 1,5 çeyrek
    const v = (nf['a' + d] || (nf['a' + d] = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: 2 }))).format(abs);
    const sign = units < 0 ? '−' : '';
    return PREFIX.has(f.sym) ? `${sign}${f.sym}${v}` : `${sign}${v} ${f.sym}`;
  }
  function parseUnits(input) {
    const s = String(input == null ? '' : input).replace(/[^\d.,\-]/g, '').trim();
    const k = C.parseAmount(s);
    return Number.isNaN(k) ? NaN : k;
  }
  /* Kullanıcının yazdığı kur: "52,50", "6.000" (binlik), "0,0031" */
  function parseRate(input) {
    let s = String(input == null ? '' : input).replace(/[\s₺]/g, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    const v = Number(s);
    return Number.isFinite(v) ? v : NaN;
  }
  /* Alarm için öneri: büyük kurlar tam sayı, küçükler 3 anlamlı basamak */
  const roundRate = v => (!(v > 0) ? NaN : v >= 100 ? Math.round(v) : v >= 1 ? Math.round(v * 100) / 100 : Number(v.toPrecision(3)));
  /* Arama için: kod, ad ve yaygın söylenişler */
  const ALIAS = {
    USD: 'dolar amerikan', EUR: 'avro euro', GBP: 'sterlin pound ingiliz', XAU: 'gram altin altın', CEYREKALTIN: 'ceyrek çeyrek',
    YARIMALTIN: 'yarim yarım', TAMALTIN: 'tam ziynet', CUMHURIYETALTINI: 'cumhuriyet', GUMUS: 'gumus gümüş silver', BTC: 'bitcoin kripto',
    JPY: 'yen japon', RUB: 'ruble rus', CHF: 'frank isvicre', SAR: 'riyal suudi', AED: 'dirhem dubai', AZN: 'manat',
  };
  const fold = s => String(s || '').toLocaleLowerCase('tr').replace(/[ıİ]/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c');
  function findFx(q) {
    const k = fold(q).trim();
    if (!k) return C.FX_LIST.slice();
    return C.FX_LIST.filter(f => fold(`${f.code} ${f.name} ${ALIAS[f.code] || ''}`).includes(k));
  }

  /* ---------- Bu cihazdaki kur geçmişi: { KOD: [[gün, satış], ...] } en çok 45 gün ---------- */
  function histAdd(hist, items, day, codes) {
    const h = hist && typeof hist === 'object' ? hist : {};
    for (const code of codes) {
      const it = items && items[code];
      if (!it || it.x || !(it.s > 0)) continue;
      const list = Array.isArray(h[code]) ? h[code] : [];
      const last = list[list.length - 1];
      if (last && last[0] === day) last[1] = it.s;
      else if (!last || last[0] < day) list.push([day, it.s]);
      while (list.length > 45) list.shift();
      h[code] = list;
    }
    return h;
  }
  function prevClose(hist, code, today) {
    const list = hist && Array.isArray(hist[code]) ? hist[code] : [];
    for (let i = list.length - 1; i >= 0; i--) if (list[i][0] < today && list[i][1] > 0) return list[i][1];
    return NaN;
  }
  /* Günlük değişim: kaynak veriyorsa o, yoksa dünkü son kayda göre */
  function changeOf(rates, hist, code, today) {
    const it = rates && rates.items && rates.items[code];
    if (!it) return null;
    if (Number.isFinite(it.c)) return it.c;
    const p = prevClose(hist, code, today);
    return p > 0 ? (it.s - p) / p * 100 : null;
  }
  /* ECB zaman serisi (Frankfurter, base=KOD&symbols=TRY) → [[gün, değer]] */
  function ecbSeries(j) {
    const r = j && j.rates;
    if (!r || typeof r !== 'object') return [];
    return Object.keys(r).sort().map(day => [day, Number(r[day] && r[day].TRY)]).filter(x => x[1] > 0);
  }
  /* Grafik: dış seri + bu cihazdaki kayıtlar, son n gün */
  function series(ext, hist, code, today, n) {
    const from = C.addDays(today, -(n || 30));
    const m = new Map();
    for (const [d, v] of arr(ext)) if (d >= from && v > 0) m.set(d, v);
    for (const [d, v] of arr(hist && hist[code])) if (d >= from && v > 0 && !m.has(d)) m.set(d, v);
    return Array.from(m.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  const ECB_CODES = ['USD', 'EUR', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD', 'CNY', 'DKK', 'SEK', 'NOK', 'ISK', 'PLN', 'CZK', 'HUF', 'RON', 'BGN',
    'ILS', 'ZAR', 'INR', 'IDR', 'MYR', 'SGD', 'THB', 'PHP', 'KRW', 'HKD', 'NZD', 'MXN', 'BRL'];

  /* ================= KUR ALARMI =================
     { id, code, side: 's'|'b', op: 'ge'|'le', v: TL, on, firedAt, createdAt, updatedAt } */
  const alarmHit = (a, rates) => { const r = rateOf(rates, a.code, a.side); return r > 0 && (a.op === 'ge' ? r >= a.v : r <= a.v); };
  const dueAlarms = (alarms, rates) => arr(alarms).filter(a => a.on && !a.firedAt && alarmHit(a, rates));
  function alarmText(a) {
    const f = C.FX[a.code];
    return `${f ? f.name : a.code} ${a.side === 'b' ? 'alış' : 'satış'} ${a.op === 'ge' ? '≥' : '≤'} ${fmtPlain(a.v)} ₺`;
  }

  /* ================= BORÇ VE ALACAK =================
     { id, kind: 'alacak' (bana borçlu) | 'borc' (benim borcum), who, phone, unit, amount (yüzde biri), date, due,
       plan: { n, first, step: 'ay'|'hafta' } | null, note, posted: { kasaId, tl } | null,
       pays: [{ id, date, amount, tl, kasaId, note }], closedAt, createdAt, updatedAt } */
  const okUnits = a => Number.isInteger(a) && a > 0 && a <= MAX_UNITS;
  const okId = v => typeof v === 'string' && v && v.length <= 64;
  const DEF_WATCH = 'USD,EUR,GBP,XAU,CEYREKALTIN,GUMUS';
  const DEF_STRIP = 'USD,EUR,XAU';
  function codeList(v, def, max) {
    const src = typeof v === 'string' ? v : def;
    const out = [];
    for (const c of src.split(',')) if (C.FX[c] && !out.includes(c)) out.push(c);
    return out.slice(0, max).join(',');
  }
  function attach(raw, d) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const ids = new Set();
    for (const k of Object.keys(d)) for (const x of arr(d[k])) if (x && typeof x.id === 'string') ids.add(x.id);
    const take = id => {
      let v = okId(id) && !ids.has(id) ? id : C.newId();
      while (ids.has(v)) v = C.newId();
      ids.add(v);
      return v;
    };

    const fx = src.fx && typeof src.fx === 'object' ? src.fx : {};
    d.fx = { watch: codeList(fx.watch, DEF_WATCH, 40), strip: codeList(fx.strip, DEF_STRIP, 4), alarms: [] };
    for (const a of arr(fx.alarms)) {
      if (!a || typeof a !== 'object' || !C.FX[a.code] || !(Number.isFinite(a.v) && a.v > 0 && a.v < 1e9)) continue;
      d.fx.alarms.push({
        id: take(a.id), code: a.code, side: a.side === 'b' ? 'b' : 's', op: a.op === 'le' ? 'le' : 'ge', v: a.v,
        on: a.on !== false, firedAt: Number.isFinite(a.firedAt) && a.firedAt > 0 ? a.firedAt : null,
        createdAt: num(a.createdAt), updatedAt: num(a.updatedAt),
      });
    }

    d.debts = [];
    for (const x of arr(src.debts)) {
      if (!x || typeof x !== 'object' || (x.kind !== 'alacak' && x.kind !== 'borc')) continue;
      const who = L.clean(x.who, 40);
      const unit = x.unit === 'TRY' || C.FX[x.unit] ? x.unit : null;
      if (!who || !unit || !okUnits(x.amount) || !C.isYmd(x.date)) continue;
      const dbt = {
        id: take(x.id), kind: x.kind, who, phone: typeof x.phone === 'string' ? x.phone.replace(/[^\d+]/g, '').slice(0, 20) : '',
        unit, amount: x.amount, date: x.date, due: C.isYmd(x.due) ? x.due : null, plan: null,
        note: L.cleanMulti(x.note, 200), posted: null, pays: [],
        closedAt: Number.isFinite(x.closedAt) && x.closedAt > 0 ? x.closedAt : null,
        createdAt: num(x.createdAt), updatedAt: num(x.updatedAt),
      };
      if (dbt.closedAt && x.manualClose === true) dbt.manualClose = true;
      const p = x.plan;
      if (p && typeof p === 'object' && Number.isInteger(p.n) && p.n >= 2 && p.n <= 120 && C.isYmd(p.first)) {
        dbt.plan = { n: p.n, first: p.first, step: p.step === 'hafta' ? 'hafta' : 'ay' };
      }
      if (x.posted && typeof x.posted === 'object' && okId(x.posted.kasaId) && Number.isInteger(x.posted.tl) && x.posted.tl > 0) {
        dbt.posted = { kasaId: x.posted.kasaId, tl: x.posted.tl };
      }
      const pids = new Set();
      for (const y of arr(x.pays)) {
        if (!y || typeof y !== 'object' || !okUnits(y.amount) || !C.isYmd(y.date)) continue;
        let pid = okId(y.id) && !pids.has(y.id) ? y.id : C.newId();
        while (pids.has(pid)) pid = C.newId();
        pids.add(pid);
        dbt.pays.push({
          id: pid, date: y.date, amount: y.amount, tl: Number.isInteger(y.tl) && y.tl >= 0 && y.tl <= MAX_UNITS ? y.tl : 0,
          kasaId: okId(y.kasaId) ? y.kasaId : null, note: L.clean(y.note, 80),
        });
      }
      dbt.pays.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      d.debts.push(dbt);
    }
    return d;
  }

  const paidOf = dbt => dbt.pays.reduce((s, p) => s + p.amount, 0);
  const leftOf = dbt => Math.max(0, dbt.amount - paidOf(dbt));
  const isClosed = dbt => !!dbt.closedAt || leftOf(dbt) <= 0;
  /* Taksitler: eşit bölünür, kalan kuruş sonuncuya. Plansız ama vadeli kayıt tek taksittir. */
  function schedule(dbt) {
    if (!dbt.plan) return dbt.due ? [{ date: dbt.due, amount: dbt.amount }] : [];
    const { n, first, step } = dbt.plan;
    const base = Math.floor(dbt.amount / n);
    const out = [];
    for (let i = 0; i < n; i++) {
      out.push({ date: step === 'hafta' ? C.addDays(first, 7 * i) : C.addMonths(first, i), amount: base + (i === n - 1 ? dbt.amount - base * n : 0) });
    }
    return out;
  }
  /* Sıradaki ödenmemiş taksit: ödemeler taksitleri sırayla kapatır */
  function nextDue(dbt, today) {
    if (isClosed(dbt)) return null;
    const sch = schedule(dbt);
    let paid = paidOf(dbt);
    for (let i = 0; i < sch.length; i++) {
      const it = sch[i];
      if (paid >= it.amount) { paid -= it.amount; continue; }
      return { date: it.date, amount: it.amount - paid, index: i + 1, of: sch.length, late: !!today && it.date < today, days: today ? C.daysBetween(today, it.date) : null };
    }
    return null;
  }
  function statusOf(dbt, today) {
    if (isClosed(dbt)) return 'closed';
    const n = nextDue(dbt, today);
    if (!n) return 'open';
    if (n.date < today) return 'late';
    return n.days <= 3 ? 'soon' : 'open';
  }
  /* TL karşılığı: alacak alış, borç satış kuruyla (temkinli) */
  function debtTl(dbt, units, rates) {
    return toKurus(units == null ? leftOf(dbt) : units, dbt.unit, rates, dbt.kind === 'alacak' ? 'b' : 's');
  }
  function totals(debts, rates, today) {
    const t = { alacak: 0, borc: 0, nAlacak: 0, nBorc: 0, late: 0, soon: 0, missing: false };
    for (const dbt of arr(debts)) {
      if (isClosed(dbt)) continue;
      const tl = debtTl(dbt, null, rates);
      if (tl == null) t.missing = true;
      else t[dbt.kind] += tl;
      t[dbt.kind === 'alacak' ? 'nAlacak' : 'nBorc']++;
      const st = statusOf(dbt, today);
      if (st === 'late') t.late++;
      else if (st === 'soon') t.soon++;
    }
    return t;
  }
  /* Bildirimler: vadeden bir gün önce akşam ve o gün sabah */
  function debtReminders(d, nowMs, horizonDays, atMs) {
    const n = d.settings && d.settings.notify;
    if (!n || !n.on || n.debt === false) return [];
    const today = C.todayStr(new Date(nowMs));
    const limit = nowMs + (horizonDays || 7) * 86400000;
    const out = [];
    for (const dbt of arr(d.debts)) {
      const nd = nextDue(dbt, today);
      if (!nd) continue;
      const what = `${dbt.who} · ${fmtAmount(nd.amount, dbt.unit)}${nd.of > 1 ? ` (${nd.index}/${nd.of}. taksit)` : ''}`;
      const title = dbt.kind === 'alacak' ? 'Alacak' : 'Borç ödemesi';
      const push = (id, at, t) => { if (at > nowMs + 30000 && at <= limit) out.push({ id, at, title: t, body: what, tab: 'kasa' }); };
      push(`borc1-${dbt.id}-${nd.date}`, atMs(C.addDays(nd.date, -1), '20:00'), `Yarın · ${title}`);
      push(`borc0-${dbt.id}-${nd.date}`, atMs(nd.date, '09:30'), `Bugün · ${title}`);
    }
    return out;
  }
  /* Ajanda ve Bugün için: tarihi verilen aralıktaki vadeler */
  function debtAgenda(d, from, to, today) {
    const out = [];
    for (const dbt of arr(d.debts)) {
      if (isClosed(dbt)) continue;
      let paid = paidOf(dbt);
      const sch = schedule(dbt);
      sch.forEach((it, i) => {
        const rest = Math.max(0, it.amount - paid);
        paid = Math.max(0, paid - it.amount);
        if (!rest || it.date < from || it.date > to) return;
        out.push({ date: it.date, debt: dbt, amount: rest, index: i + 1, of: sch.length, late: it.date < today });
      });
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }
  /* WhatsApp hatırlatma metni (kullanıcı göndermeden önce düzenleyebilir) */
  function whatsappText(dbt, today) {
    const nd = nextDue(dbt, today);
    const left = fmtAmount(leftOf(dbt), dbt.unit);
    const when = C.fmtDayLong(dbt.date);
    let s = `Merhaba ${dbt.who}, ${when} tarihli ${fmtAmount(dbt.amount, dbt.unit)} için hatırlatma yapmak istedim.`;
    if (paidOf(dbt) > 0) s += ` Kalan ${left}.`;
    if (nd && nd.of > 1) s += ` Sıradaki taksit ${fmtAmount(nd.amount, dbt.unit)} (${C.fmtDayLong(nd.date)}).`;
    else if (nd) s += ` Vadesi ${C.fmtDayLong(nd.date)}.`;
    return `${s} Uygun olduğunda gönderebilirsen sevinirim. Teşekkürler!`;
  }
  function waLink(dbt, text) {
    let p = (dbt.phone || '').replace(/[^\d]/g, '');
    if (p.startsWith('0')) p = '90' + p.slice(1);
    else if (p.length === 10 && p.startsWith('5')) p = '90' + p;
    return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
  }
  /* Excel sayfası */
  function debtSheet(d, rates, today) {
    const N = kurus => ({ v: kurus / 100, s: 2 });   // para biçimli sayı
    const B = v => ({ v, s: 1 });                     // kalın başlık
    const rows = [['Tür', 'Kişi', 'Tarih', 'Tutar', 'Birim', 'Ödenen', 'Kalan', 'Kalan TL', 'Sıradaki vade', 'Durum', 'Not'].map(B)];
    const ST = { closed: 'Kapandı', late: 'Gecikti', soon: 'Yaklaştı', open: 'Açık' };
    for (const dbt of arr(d.debts)) {
      const nd = nextDue(dbt, today);
      const tl = debtTl(dbt, null, rates);
      rows.push([dbt.kind === 'alacak' ? 'Alacak' : 'Borç', dbt.who, dbt.date, dbt.amount / 100, dbt.unit === 'TRY' ? 'TL' : (C.FX[dbt.unit] || {}).name || dbt.unit,
        paidOf(dbt) / 100, leftOf(dbt) / 100, tl == null ? '' : N(tl), nd ? nd.date : '', ST[statusOf(dbt, today)], dbt.note]);
    }
    rows.push([]);
    rows.push([B('Ödemeler')]);
    rows.push(['Kişi', 'Tarih', 'Tutar', 'Birim', 'TL', 'Not'].map(B));
    for (const dbt of arr(d.debts)) for (const p of dbt.pays) rows.push([dbt.who, p.date, p.amount / 100, dbt.unit === 'TRY' ? 'TL' : dbt.unit, p.tl ? N(p.tl) : '', p.note]);
    return { name: 'Borç ve alacak', cols: [9, 18, 12, 12, 14, 12, 12, 14, 14, 10, 30], rows };
  }
  /* Asistan'ın önerdiği kayıt için: kişi adı ve metinden tür tahmini ("Ahmet'e 500 TL borç verdim" → alacak) */
  function guessKind(text) {
    const t = fold(text);
    if (/borc (verdim|verdik)|odunc verdim|bana borclu|alacagim|alacak/.test(t)) return 'alacak';
    if (/borc (aldim|aldik)|odunc aldim|borcum|ona borcluyum|borclandim/.test(t)) return 'borc';
    return null;
  }

  const Para = {
    OZ, GOLD_RATIOS, ECB_CODES, DEF_WATCH, DEF_STRIP,
    trNum, scaleOf, parseUpd, fromTruncgil, fromCoinbase, fromEcb, fromXaus, goldRatios, deriveGold, combine,
    rateOf, toKurus, convert, fmtRate, fmtPlain, fmtChange, fmtAmount, parseUnits, parseRate, roundRate, findFx, fold,
    histAdd, prevClose, changeOf, ecbSeries, series,
    alarmHit, dueAlarms, alarmText,
    attach, paidOf, leftOf, isClosed, schedule, nextDue, statusOf, debtTl, totals, debtReminders, debtAgenda,
    whatsappText, waLink, debtSheet, guessKind,
  };
  if (node) module.exports = Para;
  else root.Para = Para;
})(typeof window !== 'undefined' ? window : globalThis);
