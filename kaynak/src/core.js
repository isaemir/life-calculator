/* Life Calculator - çekirdek hesaplar (ekrandan bağımsız) */
(function (root) {
  'use strict';

  /* Temel kalemler. Kullanıcı yeni kalem ekleyebilir, temel kalemleri gizleyebilir (veride cats ve settings.hiddenCats). */
  const BASE_CATS = [
    { id: 'yakit',    name: 'Araç Yakıtı',   emoji: '⛽', color: '#F59E0B' },
    { id: 'evyemek',  name: 'Evde Yemek',    emoji: '🍳', color: '#10B981' },
    { id: 'disyemek', name: 'Dışarda Yemek', emoji: '🍽️', color: '#F97316' },
    { id: 'sigara',   name: 'Sigara',        emoji: '🚬', color: '#8E8E93' },
    { id: 'fatura',   name: 'Faturalar',     emoji: '🧾', color: '#3B82F6' },
    { id: 'keyfi',    name: 'Keyfi',         emoji: '🎉', color: '#EC4899' },
    { id: 'ekstra',   name: 'Ekstralar',     emoji: '✨', color: '#8B5CF6' },
  ];
  const INCOME_TYPES = [
    { id: 'maas',      name: 'Maaş',             emoji: '💼', color: '#0E8F6B' },
    { id: 'alinan',    name: 'Alınan Ekstra',    emoji: '🤝', color: '#0EA5E9' },
    { id: 'kazanilan', name: 'Kazanılan Ekstra', emoji: '💰', color: '#22C55E' },
    /* Sistem türleri: Borç ve alacak listesinden gelir; para yüklerken seçilmez */
    { id: 'tahsilat',  name: 'Alacak tahsilatı', emoji: '🫴', color: '#0891B2', system: true },
    { id: 'borcal',    name: 'Alınan borç',      emoji: '🫱', color: '#7C3AED', system: true },
  ];
  /* Sistem kalemleri: borç ödemesi ve verilen borç. Yeni harcamada seçilmez, raporda tutarı varsa görünür. */
  const SYSTEM_CATS = [
    { id: 'borc',  name: 'Borç ödemesi', emoji: '🤝', color: '#64748B' },
    { id: 'odunc', name: 'Verilen borç', emoji: '🫴', color: '#94A3B8' },
  ];

  /* Döviz ve altın kataloğu (kur kaynağındaki kodlarla). kind: cur döviz, gold altın, metal diğer madenler, kripto.
     XAU gram altındır (eski sürümlerle aynı kod). sym: kısa gösterim, per: fiyatın birimi. */
  const FX_LIST = [
    ['USD', 'ABD Doları', 'cur', '$'], ['EUR', 'Euro', 'cur', '€'], ['GBP', 'İngiliz Sterlini', 'cur', '£'],
    ['CHF', 'İsviçre Frangı', 'cur', 'CHF'], ['CAD', 'Kanada Doları', 'cur', 'C$'], ['AUD', 'Avustralya Doları', 'cur', 'A$'],
    ['JPY', 'Japon Yeni', 'cur', '¥'], ['CNY', 'Çin Yuanı', 'cur', 'CN¥'], ['RUB', 'Rus Rublesi', 'cur', '₽'],
    ['SAR', 'Suudi Arabistan Riyali', 'cur', 'SAR'], ['AED', 'BAE Dirhemi', 'cur', 'AED'], ['KWD', 'Kuveyt Dinarı', 'cur', 'KWD'],
    ['QAR', 'Katar Riyali', 'cur', 'QAR'], ['BHD', 'Bahreyn Dinarı', 'cur', 'BHD'], ['OMR', 'Umman Riyali', 'cur', 'OMR'],
    ['DKK', 'Danimarka Kronu', 'cur', 'DKK'], ['SEK', 'İsveç Kronu', 'cur', 'SEK'], ['NOK', 'Norveç Kronu', 'cur', 'NOK'],
    ['ISK', 'İzlanda Kronu', 'cur', 'ISK'], ['PLN', 'Polonya Zlotisi', 'cur', 'zł'], ['CZK', 'Çek Korunası', 'cur', 'Kč'],
    ['HUF', 'Macar Forinti', 'cur', 'Ft'], ['RON', 'Romen Leyi', 'cur', 'lei'], ['BGN', 'Bulgar Levası', 'cur', 'лв'],
    ['RSD', 'Sırp Dinarı', 'cur', 'RSD'], ['MKD', 'Makedon Dinarı', 'cur', 'MKD'], ['BAM', 'Bosna-Hersek Markı', 'cur', 'KM'],
    ['ALL', 'Arnavut Leki', 'cur', 'ALL'], ['MDL', 'Moldova Leyi', 'cur', 'MDL'], ['UAH', 'Ukrayna Grivnası', 'cur', '₴'],
    ['GEL', 'Gürcü Larisi', 'cur', '₾'], ['AZN', 'Azerbaycan Manatı', 'cur', '₼'], ['KZT', 'Kazak Tengesi', 'cur', '₸'],
    ['ILS', 'İsrail Şekeli', 'cur', '₪'], ['EGP', 'Mısır Lirası', 'cur', 'E£'], ['LYD', 'Libya Dinarı', 'cur', 'LYD'],
    ['TND', 'Tunus Dinarı', 'cur', 'TND'], ['DZD', 'Cezayir Dinarı', 'cur', 'DZD'], ['MAD', 'Fas Dirhemi', 'cur', 'MAD'],
    ['IQD', 'Irak Dinarı', 'cur', 'IQD'], ['SYP', 'Suriye Lirası', 'cur', 'SYP'], ['LBP', 'Lübnan Lirası', 'cur', 'LBP'],
    ['ZAR', 'Güney Afrika Randı', 'cur', 'R'], ['INR', 'Hindistan Rupisi', 'cur', '₹'], ['PKR', 'Pakistan Rupisi', 'cur', 'PKR'],
    ['LKR', 'Sri Lanka Rupisi', 'cur', 'LKR'], ['IDR', 'Endonezya Rupisi', 'cur', 'Rp'], ['MYR', 'Malezya Ringgiti', 'cur', 'RM'],
    ['SGD', 'Singapur Doları', 'cur', 'S$'], ['THB', 'Tayland Bahtı', 'cur', '฿'], ['PHP', 'Filipin Pesosu', 'cur', '₱'],
    ['VND', 'Vietnam Dongu', 'cur', '₫'], ['KRW', 'Güney Kore Wonu', 'cur', '₩'], ['TWD', 'Tayvan Doları', 'cur', 'NT$'],
    ['HKD', 'Hong Kong Doları', 'cur', 'HK$'], ['NZD', 'Yeni Zelanda Doları', 'cur', 'NZ$'], ['MXN', 'Meksika Pesosu', 'cur', 'MX$'],
    ['BRL', 'Brezilya Reali', 'cur', 'R$'], ['ARS', 'Arjantin Pesosu', 'cur', 'AR$'], ['CLP', 'Şili Pesosu', 'cur', 'CLP'],
    ['COP', 'Kolombiya Pesosu', 'cur', 'COP'], ['PEN', 'Peru Solü', 'cur', 'S/'], ['UYU', 'Uruguay Pesosu', 'cur', 'UYU'],
    ['CRC', 'Kosta Rika Kolonu', 'cur', '₡'],
    ['XAU', 'Gram Altın', 'gold', 'g'], ['HAS', 'Has Altın', 'gold', 'g has'], ['CEYREKALTIN', 'Çeyrek Altın', 'gold', 'çeyrek'],
    ['YARIMALTIN', 'Yarım Altın', 'gold', 'yarım'], ['TAMALTIN', 'Tam Altın', 'gold', 'tam'],
    ['CUMHURIYETALTINI', 'Cumhuriyet Altını', 'gold', 'cumhuriyet'], ['ATAALTIN', 'Ata Altın', 'gold', 'ata'],
    ['RESATALTIN', 'Reşat Altın', 'gold', 'reşat'], ['HAMITALTIN', 'Hamit Altın', 'gold', 'hamit'],
    ['IKIBUCUKALTIN', 'İkibuçuk Altın', 'gold', 'ikibuçuk'], ['BESLIALTIN', 'Beşli Altın', 'gold', 'beşli'],
    ['GREMSEALTIN', 'Gremse Altın', 'gold', 'gremse'], ['14AYARALTIN', '14 Ayar Altın', 'gold', 'g 14 ayar'],
    ['18AYARALTIN', '18 Ayar Altın', 'gold', 'g 18 ayar'], ['YIA', '22 Ayar Bilezik', 'gold', 'g bilezik'],
    ['GUMUS', 'Gümüş', 'metal', 'g gümüş'], ['GPL', 'Platin', 'metal', 'g platin'], ['PAL', 'Paladyum', 'metal', 'g paladyum'],
    ['BTC', 'Bitcoin', 'kripto', '₿'],
  ].map(([code, name, kind, sym]) => ({ code, name, kind, sym }));
  const FX = Object.fromEntries(FX_LIST.map(f => [f.code, f]));
  /* Kalem kaydı: veriye göre yeniden kurulur (setCats). EXPENSE_CATS silinmişler dahil hepsi (geçmiş ve raporlar için),
     ACTIVE_CATS yeni harcamada seçilebilenler, CAT kimlikten kaleme. Diziler ve nesne yerinde güncellenir. */
  const CAT_ICONS = ['etiket', 'ev', 'cart', 'kahve', 'car', 'otobus', 'ucak', 'dumbbell', 'book', 'ilac', 'heart', 'giysi',
    'pati', 'telefon', 'monitor', 'gift', 'glass', 'briefcase', 'coins', 'wrench', 'shield', 'star', 'sun', 'camera'];
  const CAT_COLORS = ['#F59E0B', '#10B981', '#F97316', '#3B82F6', '#EC4899', '#8B5CF6', '#14B8A6', '#EF4444', '#84CC16', '#06B6D4', '#A16207', '#8E8E93'];
  const EXPENSE_CATS = [];
  const ACTIVE_CATS = [];
  const CAT = {};
  function setCats(custom, hidden) {
    const hide = new Set(Array.isArray(hidden) ? hidden : []);
    EXPENSE_CATS.length = 0;
    ACTIVE_CATS.length = 0;
    for (const k of Object.keys(CAT)) delete CAT[k];
    const add = m => { EXPENSE_CATS.push(m); CAT[m.id] = m; if (!m.deleted) ACTIVE_CATS.push(m); };
    for (const c of BASE_CATS) add({ id: c.id, name: c.name, emoji: c.emoji, color: c.color, icon: c.id, base: true, deleted: hide.has(c.id) });
    for (const c of Array.isArray(custom) ? custom : []) {
      if (c && typeof c.id === 'string' && !CAT[c.id]) add({ id: c.id, name: c.name, emoji: '', color: c.color, icon: c.icon, base: false, deleted: c.deleted === true });
    }
    if (!ACTIVE_CATS.length) { CAT.ekstra.deleted = false; ACTIVE_CATS.push(CAT.ekstra); }  // en az bir kalem seçilebilir kalır
    for (const c of SYSTEM_CATS) {
      const m = { id: c.id, name: c.name, emoji: c.emoji, color: c.color, icon: 'hand', base: true, system: true, deleted: true };
      EXPENSE_CATS.push(m);
      CAT[m.id] = m;
    }
  }
  setCats([], []);
  /* Uygulamanın o anki verisine göre kalem kaydını kurar (eşitleme ya da içe aktarmadan sonra da çağrılır) */
  function useCats(d) {
    setCats(d && Array.isArray(d.cats) ? d.cats : [], d && d.settings && Array.isArray(d.settings.hiddenCats) ? d.settings.hiddenCats : []);
  }
  /* Raporda gösterilecek kalemler: silinmemişler ve silinmiş olup harcaması olanlar */
  function reportCats(hasSpend) {
    return EXPENSE_CATS.filter(c => !c.deleted || hasSpend(c.id));
  }
  function sanitizeCats(raw, ids) {
    const out = [];
    const names = new Set();
    for (const c of Array.isArray(raw) ? raw : []) {
      if (!c || typeof c !== 'object') continue;
      const name = cleanText(c.name, 24);
      if (!name || typeof c.id !== 'string' || !c.id || c.id.length > 64 || BASE_CATS.some(b => b.id === c.id) || SYSTEM_CATS.some(b => b.id === c.id) || ids.has(c.id)) continue;
      const key = name.toLocaleLowerCase('tr');
      if (c.deleted !== true && names.has(key)) continue;
      if (c.deleted !== true) names.add(key);
      ids.add(c.id);
      out.push({
        id: c.id, name, icon: CAT_ICONS.includes(c.icon) ? c.icon : 'etiket',
        color: CAT_COLORS.includes(c.color) ? c.color : CAT_COLORS[CAT_COLORS.length - 1],
        deleted: c.deleted === true, createdAt: Number.isFinite(c.createdAt) ? c.createdAt : 0,
      });
    }
    return out;
  }
  const TYPE = Object.fromEntries(INCOME_TYPES.map(t => [t.id, t]));

  const THEMES = ['onyx', 'ivory', 'mono', 'gece', 'zumrut', 'bordo', 'kum', 'lavanta', 'deniz'];
  /* Birikim birimi: TL ya da gram altın / dolar / euro (birimliler yüzde biri cinsinden tutulur: 12,50 g = 1250) */
  const GOAL_UNITS = ['TRY'].concat(FX_LIST.map(f => f.code));
  const EARLY_SALARY_DAYS = 7;  // dönem bitimine bu kadar gün kala "yeni döneme say" seçeneği çıkar
  const MAAS_DEFAULT_DAYS = 5;  // dönemin ilk 5 gününde ilk yükleme varsayılan olarak Maaş seçilir

  /* ---------- Tarih (hep 'YYYY-AA-GG' metni, yerel saat) ---------- */
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const MONTHS_SHORT = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];
  const DAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

  const pad = n => String(n).padStart(2, '0');
  const ymd = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`;
  function parseYmd(s) { const [y, m, d] = s.split('-').map(Number); return { y, m, d }; }
  function toDate(s) { const { y, m, d } = parseYmd(s); return new Date(y, m - 1, d, 12); }
  function fromDate(dt) { return ymd(dt.getFullYear(), dt.getMonth() + 1, dt.getDate()); }
  function isYmd(s) {
    if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const y = Number(s.slice(0, 4));
    return y >= 2000 && y <= 2099 && fromDate(toDate(s)) === s;
  }
  function todayStr(now) { return fromDate(now || new Date()); }
  function addDays(s, n) { const dt = toDate(s); dt.setDate(dt.getDate() + n); return fromDate(dt); }
  function daysBetween(a, b) { return Math.round((toDate(b) - toDate(a)) / 86400000); }
  function addMonths(s, n) {
    const { y, m, d } = parseYmd(s);
    const idx = y * 12 + (m - 1) + n;
    const yy = Math.floor(idx / 12);
    const mm = idx - yy * 12 + 1;
    const last = new Date(yy, mm, 0).getDate();
    return ymd(yy, mm, Math.min(d, last));
  }

  function fmtDay(s, withYear) { const { y, m, d } = parseYmd(s); return `${d} ${MONTHS_SHORT[m - 1]}` + (withYear ? ` ${y}` : ''); }
  function fmtDayLong(s) { const { m, d } = parseYmd(s); return `${d} ${MONTHS[m - 1]}`; }
  function fmtDots(s) { const { y, m, d } = parseYmd(s); return `${pad(d)}.${pad(m)}.${y}`; }
  function fmtDayHead(s, today) {
    const diff = daysBetween(s, today);
    if (diff === 0) return 'Bugün';
    if (diff === 1) return 'Dün';
    const { y, m, d } = parseYmd(s);
    const yearPart = y !== parseYmd(today).y ? ` ${y}` : '';
    return `${d} ${MONTHS[m - 1]}${yearPart}, ${DAYS[toDate(s).getDay()]}`;
  }
  function relativeDays(s, today) {
    const diff = daysBetween(s, today);
    if (diff <= 0) return 'bugün';
    if (diff === 1) return 'dün';
    if (diff < 60) return `${diff} gün önce`;
    return fmtDay(s, true);
  }

  /* ---------- Para (kuruş cinsinden tam sayı) ---------- */
  function parseAmount(input) {
    let s = String(input == null ? '' : input).trim().replace(/[\s₺]/g, '').replace(/tl$/i, '');
    if (!s) return NaN;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+(\.\d{0,2})?$/.test(s)) return NaN;
    const v = Math.round(parseFloat(s) * 100);
    return v > 0 && v <= 100000000000 ? v : NaN;
  }
  const NF0 = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
  const NF2 = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function fmtMoney(kurus, opts) {
    const o = opts || {};
    const v = Math.round(kurus);
    const abs = Math.abs(v);
    const body = abs % 100 === 0 ? NF0.format(abs / 100) : NF2.format(abs / 100);
    const sign = v < 0 ? '−' : (o.plus && abs > 0 ? '+' : '');
    return `${sign}₺${body}`;
  }
  function amountToInput(kurus) {
    const abs = Math.abs(kurus);
    return abs % 100 === 0 ? String(abs / 100) : (abs / 100).toFixed(2).replace('.', ',');
  }

  /* ---------- Veri ---------- */
  function newId() {
    const c = root.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function emptyData() {
    return {
      app: 'duzenim',
      version: 1,
      settings: { startDay: 10, carryNegative: true, limits: {}, pin: null, lastBackupAt: null, theme: 'onyx', hiddenCats: [] },
      cats: [],
      expenses: [],
      incomes: [],
      goals: [],
      goalMoves: [],
    };
  }
  function cleanText(s, max) {
    return typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '';
  }
  function sanitize(raw) {
    const out = emptyData();
    setCats([], []);
    if (!raw || typeof raw !== 'object') return out;
    const st = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
    out.cats = sanitizeCats(raw.cats, new Set());
    out.settings.hiddenCats = Array.from(new Set((Array.isArray(st.hiddenCats) ? st.hiddenCats : []).filter(id => BASE_CATS.some(b => b.id === id))));
    if (out.settings.hiddenCats.length === BASE_CATS.length && !out.cats.some(c => !c.deleted)) out.settings.hiddenCats = out.settings.hiddenCats.filter(id => id !== 'ekstra');
    setCats(out.cats, out.settings.hiddenCats);
    const sd = Number(st.startDay);
    out.settings.startDay = Number.isInteger(sd) && sd >= 1 && sd <= 28 ? sd : 10;
    out.settings.carryNegative = st.carryNegative !== false;
    if (THEMES.includes(st.theme)) out.settings.theme = st.theme;
    if (st.limits && typeof st.limits === 'object') {
      for (const c of EXPENSE_CATS) {
        const v = Number(st.limits[c.id]);
        if (Number.isInteger(v) && v > 0) out.settings.limits[c.id] = v;
      }
    }
    const p = st.pin;
    if (p && typeof p === 'object' && typeof p.hash === 'string' && typeof p.salt === 'string') {
      out.settings.pin = {
        salt: p.salt, hash: p.hash,
        recoverySalt: typeof p.recoverySalt === 'string' ? p.recoverySalt : '',
        recoveryHash: typeof p.recoveryHash === 'string' ? p.recoveryHash : '',
      };
    }
    if (typeof st.lastBackupAt === 'string' && !isNaN(Date.parse(st.lastBackupAt))) out.settings.lastBackupAt = st.lastBackupAt;

    const ids = new Set(out.cats.map(c => c.id));
    const takeId = id => {
      let v = typeof id === 'string' && id && id.length <= 64 && !ids.has(id) ? id : newId();
      while (ids.has(v)) v = newId();
      ids.add(v);
      return v;
    };
    const okAmount = a => Number.isInteger(a) && a > 0 && a <= 100000000000;
    for (const e of Array.isArray(raw.expenses) ? raw.expenses : []) {
      if (!e || typeof e !== 'object' || !isYmd(e.date) || !CAT[e.cat] || !okAmount(e.amount)) continue;
      const x = {
        id: takeId(e.id), date: e.date, cat: e.cat, amount: e.amount,
        note: cleanText(e.note, 120), createdAt: Number.isFinite(e.createdAt) ? e.createdAt : 0,
      };
      if (e.cat === 'yakit') {
        if (Number.isInteger(e.km) && e.km > 0 && e.km <= 5000000) x.km = e.km;
        if (Number.isFinite(e.liters) && e.liters > 0 && e.liters <= 1000) x.liters = Math.round(e.liters * 100) / 100;
      }
      if (e.work === true) { x.work = true; if (e.workPaid === true) x.workPaid = true; }
      if (e.receipt === true) x.receipt = true;
      if (typeof e.recurringId === 'string' && e.recurringId && e.recurringId.length <= 64) x.recurringId = e.recurringId;
      if (typeof e.debtId === 'string' && e.debtId && e.debtId.length <= 64) x.debtId = e.debtId;
      const f = e.fx;   // dövizle girildi: u birim, a yüzde biri cinsinden tutar, r kullanılan kur
      if (f && typeof f === 'object' && FX[f.u] && Number.isInteger(f.a) && f.a > 0 && f.a <= 100000000000 && Number.isFinite(f.r) && f.r > 0 && f.r < 1e9) x.fx = { u: f.u, a: f.a, r: f.r };
      out.expenses.push(x);
    }
    for (const i of Array.isArray(raw.incomes) ? raw.incomes : []) {
      if (!i || typeof i !== 'object' || !isYmd(i.date) || !TYPE[i.type] || !okAmount(i.amount)) continue;
      const x = {
        id: takeId(i.id), date: i.date, type: i.type, amount: i.amount,
        note: cleanText(i.note, 120), toNext: i.toNext === true,
        createdAt: Number.isFinite(i.createdAt) ? i.createdAt : 0,
      };
      if (typeof i.debtId === 'string' && i.debtId && i.debtId.length <= 64) x.debtId = i.debtId;
      out.incomes.push(x);
    }
    for (const g of Array.isArray(raw.goals) ? raw.goals : []) {
      if (!g || typeof g !== 'object' || !okAmount(g.target)) continue;
      const name = cleanText(g.name, 40);
      if (!name) continue;
      out.goals.push({
        id: takeId(g.id), name, target: g.target, targetDate: isYmd(g.targetDate) ? g.targetDate : null,
        unit: GOAL_UNITS.includes(g.unit) ? g.unit : 'TRY',
        archived: g.archived === true, createdAt: Number.isFinite(g.createdAt) ? g.createdAt : 0,
      });
    }
    const goalUnit = Object.fromEntries(out.goals.map(g => [g.id, g.unit]));
    for (const m of Array.isArray(raw.goalMoves) ? raw.goalMoves : []) {
      if (!m || typeof m !== 'object' || !goalUnit[m.goalId] || !isYmd(m.date)) continue;
      if (!Number.isInteger(m.amount) || m.amount === 0 || Math.abs(m.amount) > 100000000000) continue;
      const x = { id: takeId(m.id), goalId: m.goalId, date: m.date, amount: m.amount, createdAt: Number.isFinite(m.createdAt) ? m.createdAt : 0 };
      if (goalUnit[m.goalId] !== 'TRY') {
        if (!Number.isInteger(m.units) || m.units === 0 || Math.abs(m.units) > 100000000000 || Math.sign(m.units) !== Math.sign(m.amount)) continue;
        x.units = m.units;
      }
      out.goalMoves.push(x);
    }
    return out;
  }

  /* ---------- Dönemler (her ayın başlangıç gününden bir sonraki ayın bir önceki gününe) ---------- */
  function periodStartFor(dateStr, startDay) {
    const { y, m, d } = parseYmd(dateStr);
    const sameMonth = ymd(y, m, startDay);
    return d >= startDay ? sameMonth : addMonths(sameMonth, -1);
  }
  const nextPeriod = s => addMonths(s, 1);
  const prevPeriod = s => addMonths(s, -1);
  const periodEnd = s => addDays(addMonths(s, 1), -1);
  function periodLabel(start, withYear) {
    const end = periodEnd(start);
    const a = parseYmd(start);
    const b = parseYmd(end);
    const left = `${a.d} ${MONTHS_SHORT[a.m - 1]}` + (a.y !== b.y ? ` ${a.y}` : '');
    return `${left} – ${b.d} ${MONTHS_SHORT[b.m - 1]}` + (withYear === false ? '' : ` ${b.y}`);
  }
  function incomePeriod(inc, startDay) {
    const p = periodStartFor(inc.date, startDay);
    return inc.toNext ? nextPeriod(p) : p;
  }
  function canCountNext(dateStr, startDay) {
    const p = periodStartFor(dateStr, startDay);
    return daysBetween(dateStr, periodEnd(p)) < EARLY_SALARY_DAYS;
  }

  const byDateDesc = (a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0);

  function compute(data, today) {
    const sd = data.settings.startDay;
    const cur = periodStartFor(today, sd);
    const moves = data.goalMoves || [];
    const expP = data.expenses.map(e => periodStartFor(e.date, sd));
    const incP = data.incomes.map(i => incomePeriod(i, sd));
    const movP = moves.map(m => periodStartFor(m.date, sd));
    let first = cur;
    let last = cur;
    for (const p of expP.concat(incP, movP)) {
      if (p < first) first = p;
      if (p > last) last = p;
    }
    const list = [];
    const map = {};
    for (let p = first, n = 0; p <= last && n < 1300; p = nextPeriod(p), n++) {
      const per = {
        start: p, end: periodEnd(p), expenses: [], incomes: [], moves: [], byCat: {}, byType: {},
        spent: 0, income: 0, saved: 0, carryIn: 0, balance: 0,
        isCurrent: p === cur, isPast: p < cur, isFuture: p > cur,
      };
      for (const c of EXPENSE_CATS) per.byCat[c.id] = 0;
      for (const t of INCOME_TYPES) per.byType[t.id] = 0;
      list.push(per);
      map[p] = per;
    }
    data.expenses.forEach((e, i) => {
      const per = map[expP[i]];
      if (!per) return;
      per.expenses.push(e);
      per.byCat[e.cat] = (per.byCat[e.cat] || 0) + e.amount;
      per.spent += e.amount;
    });
    data.incomes.forEach((inc, i) => {
      const per = map[incP[i]];
      if (!per) return;
      per.incomes.push(inc);
      per.byType[inc.type] += inc.amount;
      per.income += inc.amount;
    });
    moves.forEach((m, i) => {
      const per = map[movP[i]];
      if (!per) return;
      per.moves.push(m);
      per.saved += m.amount;
    });
    let carry = 0;
    for (const per of list) {
      per.carryIn = carry;
      per.balance = carry + per.income - per.spent - per.saved;
      carry = data.settings.carryNegative ? per.balance : Math.max(0, per.balance);
      per.expenses.sort(byDateDesc);
      per.incomes.sort(byDateDesc);
      per.moves.sort(byDateDesc);
    }
    const pendingIncomes = list.filter(p => p.isFuture).flatMap(p => p.incomes);
    return { list, map, current: map[cur], today, startDay: sd, pendingIncomes, goals: data.goals || [] };
  }

  /* Geçen dönemle karşılaştırma. Süren dönemde, geçen dönemin aynı sayıda gününe bakılır. */
  function compareWithPrev(res, start) {
    const per = res.map[start];
    const prev = per && res.map[prevPeriod(start)];
    if (!per || !prev) return null;
    const limitDate = per.isCurrent ? addDays(prev.start, daysBetween(per.start, res.today)) : null;
    const prevByCat = {};
    for (const c of EXPENSE_CATS) prevByCat[c.id] = 0;
    for (const e of prev.expenses) if (!limitDate || e.date <= limitDate) prevByCat[e.cat] = (prevByCat[e.cat] || 0) + e.amount;
    const byCat = {};
    for (const c of EXPENSE_CATS) {
      const a = per.byCat[c.id];
      const b = prevByCat[c.id];
      byCat[c.id] = { cur: a, prev: b, pct: b > 0 ? Math.round((a - b) / b * 100) : null, isNew: b === 0 && a > 0 };
    }
    return { byCat, partial: !!limitDate };
  }

  function dailyAllowance(per, today) {
    if (!per || !per.isCurrent) return null;
    const daysLeft = daysBetween(today, per.end) + 1;
    if (daysLeft <= 0) return null;
    return { daysLeft, perDay: Math.floor(per.balance / daysLeft / 100) * 100 }; // tam lira
  }

  function limitInfo(spent, limit) {
    if (!limit) return null;
    const ratio = spent / limit;
    return { limit, ratio, pct: Math.round(ratio * 100), level: ratio >= 1 ? 'over' : ratio >= 0.8 ? 'warn' : 'ok' };
  }
  function limitCrossing(before, after, limit) {
    if (!limit) return null;
    if (before < limit && after >= limit) return 'over';
    if (before < 0.8 * limit && after >= 0.8 * limit) return 'warn';
    return null;
  }

  function defaultIncomeType(res, dateStr) {
    const p = periodStartFor(dateStr, res.startDay);
    const per = res.map[p];
    const hasMaas = per ? per.incomes.some(i => i.type === 'maas') : false;
    return !hasMaas && daysBetween(p, dateStr) < MAAS_DEFAULT_DAYS ? 'maas' : null;
  }

  /* ---------- Birikim hedefleri ---------- */
  function goalSaved(data, goalId) {
    return (data.goalMoves || []).filter(m => m.goalId === goalId).reduce((s, m) => s + m.amount, 0);
  }
  function monthsUntil(today, date) {
    const a = parseYmd(today);
    const b = parseYmd(date);
    let n = (b.y - a.y) * 12 + (b.m - a.m);
    if (b.d < a.d) n -= 1;
    return n;
  }
  function goalUnits(data, goalId) {
    return (data.goalMoves || []).filter(m => m.goalId === goalId).reduce((s, m) => s + (m.units || 0), 0);
  }
  function goalInfo(data, goal, today) {
    const unit = goal.unit || 'TRY';
    const invested = goalSaved(data, goal.id);
    const saved = unit === 'TRY' ? invested : goalUnits(data, goal.id);
    const remaining = Math.max(0, goal.target - saved);
    const pct = goal.target ? Math.min(100, Math.floor(saved / goal.target * 100)) : 0;
    let months = null;
    let perMonth = null;
    let late = false;
    if (goal.targetDate && remaining > 0) {
      if (goal.targetDate < today) late = true;
      else {
        months = Math.max(1, monthsUntil(today, goal.targetDate) + 1);
        perMonth = unit === 'TRY' ? Math.ceil(remaining / months / 100) * 100 : Math.ceil(remaining / months);
      }
    }
    return { saved, remaining, pct, done: saved >= goal.target, months, perMonth, late, unit, invested };
  }
  function goalMovesOf(data, goalId) {
    return (data.goalMoves || []).filter(m => m.goalId === goalId).slice().sort(byDateDesc);
  }

  /* ---------- Grafikler ---------- */
  function periodSeries(res, cat, n) {
    const list = res.list.filter(p => !p.isFuture).slice(-(n || 8));
    return list.map(p => ({ start: p.start, value: cat ? p.byCat[cat] : p.spent, income: p.income, isCurrent: p.isCurrent, label: MONTHS_SHORT[parseYmd(p.start).m - 1] }));
  }
  function years(res) {
    const set = new Set(res.list.filter(p => !p.isFuture && (p.spent || p.income || p.saved)).map(p => parseYmd(p.start).y));
    set.add(parseYmd(res.current.start).y);
    return Array.from(set).sort((a, b) => a - b);
  }
  function yearSummary(res, year) {
    const pers = res.list.filter(p => !p.isFuture && parseYmd(p.start).y === year);
    const byCat = {};
    for (const c of EXPENSE_CATS) byCat[c.id] = 0;
    let spent = 0;
    let income = 0;
    let saved = 0;
    for (const p of pers) {
      spent += p.spent;
      income += p.income;
      saved += p.saved;
      for (const c of EXPENSE_CATS) byCat[c.id] += p.byCat[c.id] || 0;
    }
    let top = null;
    for (const c of EXPENSE_CATS) if (byCat[c.id] > 0 && (!top || byCat[c.id] > byCat[top.id])) top = c;
    const months = [];
    for (let m = 1; m <= 12; m++) {
      const start = ymd(year, m, res.startDay);
      const p = res.map[start];
      months.push({ m, label: MONTHS_SHORT[m - 1], start, spent: p && !p.isFuture ? p.spent : 0, income: p && !p.isFuture ? p.income : 0, has: !!(p && !p.isFuture), isCurrent: !!(p && p.isCurrent) });
    }
    const active = pers.filter(p => p.spent > 0).length;
    return { year, spent, income, saved, net: income - spent, byCat, top, months, periods: pers.length, avg: active ? Math.round(spent / active) : 0 };
  }

  /* ---------- Excel sayfaları ---------- */
  const B = v => ({ v, s: 1 });            // kalın başlık
  const N = kurus => ({ v: kurus / 100, s: 2 }); // para biçimli sayı

  function periodSheets(res, start) {
    const per = res.map[start];
    const summary = [
      [B('Dönem'), periodLabel(start)],
      [],
      [B('Devreden'), N(per.carryIn)],
      [B('Gelen'), N(per.income)],
      [B('Harcanan'), N(per.spent)],
      ...(per.saved ? [[B('Birikime ayrılan (net)'), N(per.saved)]] : []),
      [B('Kalan'), N(per.balance)],
      [],
      [B('Harcama kalemi'), B('Tutar'), B('Oran (%)')],
      ...reportCats(id => per.byCat[id] > 0).map(c => [c.name, N(per.byCat[c.id]), per.spent ? Math.round(per.byCat[c.id] / per.spent * 1000) / 10 : 0]),
      [],
      [B('Gelir türü'), B('Tutar')],
      ...INCOME_TYPES.filter(t => !t.system || per.byType[t.id]).map(t => [t.name, N(per.byType[t.id])]),
    ];
    const exp = [[B('Tarih'), B('Kalem'), B('Not'), B('Tutar')]]
      .concat(per.expenses.slice().reverse().map(e => [fmtDots(e.date), CAT[e.cat].name, e.note || '', N(e.amount)]));
    const inc = [[B('Tarih'), B('Tür'), B('Not'), B('Tutar')]]
      .concat(per.incomes.slice().reverse().map(i => [fmtDots(i.date), TYPE[i.type].name + (i.toNext ? ' (yeni döneme sayıldı)' : ''), i.note || '', N(i.amount)]));
    const sheets = [
      { name: 'Özet', cols: [22, 18, 12], rows: summary },
      { name: 'Harcamalar', cols: [12, 18, 32, 14], rows: exp },
      { name: 'Gelirler', cols: [12, 34, 32, 14], rows: inc },
    ];
    if (per.moves.length) {
      const goals = Object.fromEntries((res.goals || []).map(g => [g.id, g.name]));
      sheets.push({ name: 'Birikim', cols: [12, 24, 22, 14], rows: [[B('Tarih'), B('Hedef'), B('Hareket'), B('Tutar')]]
        .concat(per.moves.slice().reverse().map(m => [fmtDots(m.date), goals[m.goalId] || '', m.amount > 0 ? 'Kasadan ayrıldı' : 'Kasaya geri alındı', N(Math.abs(m.amount))])) });
    }
    return sheets;
  }

  function allSheets(res) {
    const periods = res.list.filter(p => !p.isFuture);
    const cats = reportCats(id => periods.some(p => p.byCat[id] > 0));
    const sumHead = [B('Dönem'), B('Devreden'), B('Gelen'), B('Harcanan'), B('Birikime ayrılan'), B('Kalan')].concat(cats.map(c => B(c.name)));
    const sumRows = periods.map(p => [periodLabel(p.start), N(p.carryIn), N(p.income), N(p.spent), N(p.saved), N(p.balance)].concat(cats.map(c => N(p.byCat[c.id]))));
    const exp = [[B('Dönem'), B('Tarih'), B('Kalem'), B('Not'), B('Tutar')]];
    const inc = [[B('Dönem'), B('Tarih'), B('Tür'), B('Not'), B('Tutar')]];
    for (const p of res.list) {
      const label = periodLabel(p.start);
      for (const e of p.expenses.slice().reverse()) exp.push([label, fmtDots(e.date), CAT[e.cat].name, e.note || '', N(e.amount)]);
      for (const i of p.incomes.slice().reverse()) inc.push([label, fmtDots(i.date), TYPE[i.type].name + (i.toNext ? ' (yeni döneme sayıldı)' : ''), i.note || '', N(i.amount)]);
    }
    return [
      { name: 'Dönemler', cols: [24, 12, 12, 12, 16, 12].concat(cats.map(() => 14)), rows: [sumHead].concat(sumRows) },
      { name: 'Harcamalar', cols: [24, 12, 18, 32, 14], rows: exp },
      { name: 'Gelirler', cols: [24, 12, 34, 32, 14], rows: inc },
    ];
  }

  const Core = {
    EXPENSE_CATS, ACTIVE_CATS, BASE_CATS, CAT_ICONS, CAT_COLORS, setCats, useCats, reportCats,
    INCOME_TYPES, CAT, TYPE, EARLY_SALARY_DAYS, THEMES, GOAL_UNITS, MONTHS, MONTHS_SHORT, DAYS, SYSTEM_CATS, FX_LIST, FX,
    todayStr, addDays, addMonths, daysBetween, isYmd, fmtDay, fmtDayLong, fmtDots, fmtDayHead, relativeDays,
    parseAmount, fmtMoney, amountToInput, newId, emptyData, sanitize,
    periodStartFor, nextPeriod, prevPeriod, periodEnd, periodLabel, incomePeriod, canCountNext,
    compute, compareWithPrev, dailyAllowance, limitInfo, limitCrossing, defaultIncomeType,
    goalSaved, goalUnits, goalInfo, goalMovesOf, monthsUntil, periodSeries, years, yearSummary,
    periodSheets, allSheets,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = Core;
  else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
