  const C = window.Core;
  const K = window.Cal;
  const X = window.Xlsx;
  const S = window.Study;
  const L = window.Life;
  const PL = window.Plus;
  const SY = window.Sync;
  const PA = window.Para;
  const STORE_KEY = 'duzenim.data.v1';
  const UI_KEY = 'duzenim.ui.v1';
  const APP_VERSION = '5.4.1';
  const LOCK_AFTER_MS = 60 * 1000;
  const LIST_SHORT = 8;
  const LIST_LONG = 60;
  /* bg: telefonun üst çubuğu ve Android sistem çubukları için; dark: koyu tema mı */
  const THEMES = [
    { id: 'onyx', name: 'Siyah ve altın', note: 'Lüks saat ve otomobil markalarından', bg: '#0A0A0B', dark: true },
    { id: 'ivory', name: 'Fildişi ve lacivert', note: 'Moda evlerinin sessiz lüksünden', bg: '#F5F0E8', dark: false },
    { id: 'mono', name: 'Monokrom', note: 'Teknoloji markalarının sadeliğinden', bg: '#F5F5F7', dark: false },
    { id: 'gece', name: 'Gece mavisi', note: 'Kış gecelerinin buz mavisinden', bg: '#0B1220', dark: true },
    { id: 'zumrut', name: 'Zümrüt', note: 'Eski kütüphanelerin yeşil derisinden', bg: '#07140F', dark: true },
    { id: 'bordo', name: 'Bordo', note: 'Şarap mahzenleri ve gül altınından', bg: '#16090D', dark: true },
    { id: 'kum', name: 'Kum ve kahve', note: 'Çöl kumu ve Türk kahvesinden', bg: '#F1E9DD', dark: false },
    { id: 'lavanta', name: 'Lavanta', note: 'Provence tarlalarının morundan', bg: '#F3F0FA', dark: false },
    { id: 'deniz', name: 'Ege', note: 'Ada evlerinin beyazı ve denizinden', bg: '#EEF5F7', dark: false },
  ];

  const TABS = [
    { id: 'bugun', name: 'Bugün', icon: 'sun' },
    { id: 'ajanda', name: 'Ajanda', icon: 'calendar' },
    { id: 'kasa', name: 'Kasa', icon: 'wallet' },
    { id: 'doviz', name: 'Döviz', icon: 'coins' },
    { id: 'kalori', name: 'Kalori', icon: 'flame' },
    { id: 'asistan', name: 'Asistan', icon: 'sparkle' },
    { id: 'ders', name: 'Ders', icon: 'book' },
    { id: 'spor', name: 'Spor', icon: 'dumbbell' },
    { id: 'arac', name: 'Araç', icon: 'car' },
    { id: 'aliskanlik', name: 'Alışkanlıklar', icon: 'habit' },
    { id: 'yapilacak', name: 'Yapılacaklar', icon: 'todo' },
    { id: 'alisveris', name: 'Alışveriş', icon: 'cart' },
  ];
  const TAB_INDEX = Object.fromEntries(TABS.map((t, i) => [t.id, i]));
  const TAB_NAME = Object.assign(Object.fromEntries(TABS.map(t => [t.id, t.name])), { ayarlar: 'Ayarlar' });

  const state = {
    data: null, tab: 'bugun', prevTab: 'bugun', detail: null, filter: null, sheet: null, showAll: false,
    memoryOnly: false, locked: false, hiddenAt: 0, kasaScroll: 0, today: C.todayStr(),
    calView: 'hafta', calAnchor: null, aiFile: null, aiUrl: null,
    courseId: null, showDoneTasks: false, tmMode: 'focus', tmCourse: '', dersScroll: 0,
    chartView: 'donem', chartCat: '', chartYear: null,
    sporMonth: null, sporView: 'hafta', sporAnchor: null,
    habitSel: null, habitMonth: null, showDoneTodos: false,
    shownKasa: null, flashId: null,
    agMonth: null, agSel: null, quick: false, rates: null,
  };

  /* Bölümlerin eklediği olay işleyicileri */
  const ACT = {};        // data-action -> işlev
  const CHANGE = {};     // data-change -> işlev
  const ENTER = {};      // input id -> Enter'a basınca
  const CLEAR_ERR = {};  // input id -> yazınca silinecek hata kutusu
  const INPUT = {};      // input id -> her yazışta

  /* ---------- Yardımcılar ---------- */
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const P = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    back: '<path d="M15 6l-6 6 6 6"/>',
    left: '<path d="M14.5 6l-6 6 6 6"/>',
    right: '<path d="M9.5 6l6 6-6 6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    backspace: '<path d="M20 6H9l-5 6 5 6h11a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1z"/><path d="M12 10l4 4M16 10l-4 4"/>',
    share: '<path d="M12 3v12M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>',
    cloud: '<path d="M7 18a5 5 0 1 1 .9-9.9A6 6 0 0 1 19 10a4 4 0 0 1-1 8z"/><path d="M12 12v6M9.5 14.5L12 12l2.5 2.5"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    table: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 4v16"/>',
    wallet: '<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3"/><rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M16.5 14h1.5"/>',
    flame: '<path d="M12 3.5c.8 2.6 4.5 4.6 4.5 9a4.5 4.5 0 0 1-9 0c0-1.8.8-3.2 1.8-4.2.4 1.3 1.2 2.2 2.2 2.4-.4-2.7-.3-5 .5-7.2z"/>',
    sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    camera: '<path d="M4 8.5h3l1.6-2.5h6.8L17 8.5h3V19H4z"/><circle cx="12" cy="13.5" r="3.3"/>',
    sparkle: '<path d="M12 4l1.6 4.4L18 10l-4.4 1.6L12 16l-1.6-4.4L6 10l4.4-1.6z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    chat: '<path d="M5 5h14a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-9l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
    scale: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8.5 10.5a3.5 3.5 0 0 1 7 0"/><path d="M12 10.5l1.6-1.8"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>',
    book: '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z"/><path d="M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8 3v4M16 3v4"/>',
    cards: '<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-3"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z"/>',
    pause: '<path d="M9 5.5v13M15 5.5v13"/>',
    minus: '<path d="M5 12h14"/>',
    circle: '<circle cx="12" cy="12" r="8"/>',
    checkCircle: '<circle cx="12" cy="12" r="8"/><path d="M8.5 12.2l2.4 2.4 4.6-4.8"/>',
    refresh: '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19 4.5v4h-4"/>',
    pencil: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
    screen: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M12 16v4M8 20h8"/>',
    exam: '<path d="M7 3.5h10a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1z"/><path d="M9 12.5l2 2 4-4"/>',
    dot: '<circle cx="12" cy="12" r="3"/>',
    yakit: '<path d="M5 20V5.5A1.5 1.5 0 0 1 6.5 4h6A1.5 1.5 0 0 1 14 5.5V20"/><path d="M3.5 20h12"/><path d="M7 8h5"/><path d="M14 10h1.5a1.5 1.5 0 0 1 1.5 1.5v4a1.25 1.25 0 0 0 2.5 0V8.5L17 6"/>',
    evyemek: '<path d="M4 10.5h16v4a5.5 5.5 0 0 1-5.5 5.5h-5A5.5 5.5 0 0 1 4 14.5z"/><path d="M2 10.5h2M20 10.5h2"/><path d="M9.5 7c0-1.2 1-1.2 1-2.4M13.5 7c0-1.2 1-1.2 1-2.4"/>',
    disyemek: '<path d="M7 3.5v5.5a2 2 0 0 0 4 0V3.5M9 11v9.5"/><path d="M17 20.5V3.5c-2 1.4-3 3.8-3 6.8v3.2h3"/>',
    sigara: '<rect x="2.5" y="13" width="17" height="4" rx="1"/><path d="M15 13v4"/><path d="M21.5 13v4"/><path d="M18.5 9.5c0-1.6 2.5-1.6 2.5-3.5"/>',
    fatura: '<path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
    keyfi: '<path d="M5 4.5h14l-7 8z"/><path d="M12 12.5v7M8.5 19.5h7"/><path d="M15.5 4.5l2-2"/>',
    ekstra: '<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5v8h14v-8"/><path d="M12 8.5v12"/><path d="M12 8.5C10.5 5 7 5 7 7c0 1.5 2.5 1.5 5 1.5zM12 8.5C13.5 5 17 5 17 7c0 1.5-2.5 1.5-5 1.5z"/>',
    /* kullanıcının ekleyebileceği kalemler için */
    etiket: '<path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l7.9 7.9a1.4 1.4 0 0 1 0 2l-7.1 7.1a1.4 1.4 0 0 1-2 0z"/><circle cx="8" cy="8" r="1.4"/>',
    ev: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
    kahve: '<path d="M4.5 9.5h11v4.5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M15.5 11h1.25a2.25 2.25 0 0 1 0 4.5H15"/><path d="M8 3.5c-.8.9-.8 1.6 0 2.5M11.5 3.5c-.8.9-.8 1.6 0 2.5"/>',
    otobus: '<rect x="4.5" y="3.5" width="15" height="14" rx="2.5"/><path d="M4.5 10.5h15"/><path d="M7.5 17.5v2.5M16.5 17.5v2.5"/><path d="M8 14h.01M16 14h.01"/>',
    ucak: '<path d="M12 3c.8 0 1.4.9 1.4 2v5.2l6.6 3.8v1.8l-6.6-2v4l2 1.6V21L12 20l-3.4 1v-1.6l2-1.6v-4L4 15.8V14l6.6-3.8V5c0-1.1.6-2 1.4-2z"/>',
    ilac: '<rect x="2.8" y="8.6" width="18.4" height="6.8" rx="3.4" transform="rotate(-45 12 12)"/><path d="m9.6 9.6 4.8 4.8"/>',
    giysi: '<path d="M9 3.5 4 6l1.8 4.2 2.7-1.1v11.4h7V9.1l2.7 1.1L20 6l-5-2.5a3 3 0 0 1-6 0z"/>',
    pati: '<circle cx="6.5" cy="10" r="1.7"/><circle cx="10" cy="6" r="1.7"/><circle cx="14" cy="6" r="1.7"/><circle cx="17.5" cy="10" r="1.7"/><path d="M12 11.5c-2.4 0-4.5 3.2-4.5 5.4 0 1.7 1.3 2.6 2.6 2.6.8 0 1.2-.4 1.9-.4s1.1.4 1.9.4c1.3 0 2.6-.9 2.6-2.6 0-2.2-2.1-5.4-4.5-5.4z"/>',
    telefon: '<rect x="7" y="2.5" width="10" height="19" rx="2.4"/><path d="M10.8 18.5h2.4"/>',
    maas: '<rect x="3.5" y="7" width="17" height="13" rx="2.5"/><path d="M9 7V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V7"/><path d="M3.5 12.5h17"/>',
    alinan: '<path d="M12 3.5v10M8 9.5l4 4 4-4"/><path d="M4 14.5v3A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5v-3"/>',
    kazanilan: '<path d="M3.5 16.5l5.5-5.5 4 4 7-7"/><path d="M14 8h6v6"/>',
    devreden: '<path d="M9 14.5l-4-4 4-4"/><path d="M5 10.5h9.5a4.5 4.5 0 0 1 0 9H13"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8v2.2M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6"/>',
    dumbbell: '<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
    car: '<path d="M5.5 17H4.5a1 1 0 0 1-1-1v-3.2l2.1-4.5A2 2 0 0 1 7.4 7.2h9.2a2 2 0 0 1 1.8 1.1l2.1 4.5V16a1 1 0 0 1-1 1h-1"/><path d="M3.8 12.6h16.4"/><circle cx="8" cy="17" r="1.9"/><circle cx="16" cy="17" r="1.9"/><path d="M10 17h4"/>',
    habit: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.6 4.5v3.9h-3.9"/><path d="M8.6 12.2l2.3 2.3 4.4-4.6"/>',
    todo: '<path d="M10 6.5h10M10 12h10M10 17.5h10"/><path d="M3.8 6.4l1.4 1.4 2.4-2.6M3.8 11.9l1.4 1.4 2.4-2.6"/><circle cx="5.6" cy="17.5" r="1.3"/>',
    cart: '<path d="M3 4.5h2.3l2.1 10a1.6 1.6 0 0 0 1.6 1.3h8.1a1.6 1.6 0 0 0 1.6-1.2L20.5 8H6"/><circle cx="9.6" cy="19.4" r="1.3"/><circle cx="16.9" cy="19.4" r="1.3"/>',
    coins: '<ellipse cx="12" cy="6.5" rx="6.5" ry="2.6"/><path d="M5.5 6.5v5.2c0 1.4 2.9 2.6 6.5 2.6s6.5-1.2 6.5-2.6V6.5"/><path d="M5.5 11.7v5.2c0 1.4 2.9 2.6 6.5 2.6s6.5-1.2 6.5-2.6v-5.2"/>',
    chart: '<path d="M4 20h16"/><path d="M7.5 16.5v-5M12 16.5V7M16.5 16.5v-7.5"/>',
    drop: '<path d="M12 3.5c-3 3.8-5.5 6.9-5.5 10.1a5.5 5.5 0 0 0 11 0C17.5 10.4 15 7.3 12 3.5z"/>',
    glass: '<path d="M6.2 4h11.6l-1.7 15.1a1.6 1.6 0 0 1-1.6 1.4H9.5a1.6 1.6 0 0 1-1.6-1.4z"/><path d="M7 9.5h10"/>',
    note: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14 3.5V8h5"/><path d="M9 12.5h7M9 16h5"/>',
    shield: '<path d="M12 3.5l7 2.6v5.4c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6.1z"/>',
    shieldCheck: '<path d="M12 3.5l7 2.6v5.4c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6.1z"/><path d="M9 12l2.1 2.1L15.2 10"/>',
    wrench: '<path d="M14.7 4.2a4.6 4.6 0 0 0-4.4 6.2l-5.8 5.8a1.9 1.9 0 1 0 2.7 2.7l5.8-5.8a4.6 4.6 0 0 0 6.2-4.4l-2.7 2.7-2.6-.6-.6-2.6z"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="0.9"/>',
    timer: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 1.5M9.5 2.8h5"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5v-2A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5v2M3.5 12.5h17"/>',
    gift: '<rect x="4" y="9.5" width="16" height="10.5" rx="1.5"/><path d="M3 9.5h18M12 9.5V20M12 9.5C10.5 6 7 5.5 7 7.5s3 2 5 2zm0 0c1.5-3.5 5-4 5-2s-3 2-5 2z"/>',
    heart: '<path d="M12 19.5s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.1c0 5.1-7 9.4-7 9.4z"/>',
    star: '<path d="M12 4l2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z"/>',
    repeat: '<path d="M17 3.5l3 3-3 3"/><path d="M4 11.5v-1a4 4 0 0 1 4-4h12"/><path d="M7 20.5l-3-3 3-3"/><path d="M20 12.5v1a4 4 0 0 1-4 4H4"/>',
    sync: '<path d="M19.5 12a7.5 7.5 0 0 1-13 5.1M4.5 12a7.5 7.5 0 0 1 13-5.1"/><path d="M17.5 3.5v3.4h-3.4M6.5 20.5v-3.4h3.4"/>',
    keyboard: '<rect x="3" y="6.5" width="18" height="11" rx="2"/><path d="M7 10.5h.01M10.3 10.5h.01M13.7 10.5h.01M17 10.5h.01M8 14h8"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14"/>',
    receipt: '<path d="M6 3.5h12v17l-2-1.4-2 1.4-2-1.4-2 1.4-2-1.4-2 1.4z"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/>',
    monitor: '<rect x="3" y="4.5" width="18" height="12" rx="1.8"/><path d="M9 20h6M12 16.5V20"/>',
    external: '<path d="M14 4.5h5.5V10M19.5 4.5L11 13"/><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10"/>',
    up: '<path d="M12 19V5.5M6 11.5l6-6 6 6"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
    stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor"/>',
    key: '<circle cx="8" cy="15" r="3.5"/><path d="M10.5 12.5L19 4M16 7l2.5 2.5M14 9l2 2"/>',
    alert: '<path d="M12 4l9 15.5H3z"/><path d="M12 10v4.5M12 17.2v.1"/>',
    swap: '<path d="M7 4.5v15M3.5 8L7 4.5 10.5 8M17 19.5v-15M13.5 16l3.5 3.5 3.5-3.5"/>',
    tahsilat: '<path d="M4 13.5l3.2-3a2.4 2.4 0 0 1 1.7-.7H14a1.6 1.6 0 0 1 0 3.2h-3"/><path d="M4 19l3-2.5h6.2a3 3 0 0 0 2-.8l4.3-4.2a1.5 1.5 0 0 0-2.1-2.1L14 12.7"/><path d="M17 3.5v5M14.8 6.3L17 8.5l2.2-2.2"/>',
    borcal: '<path d="M4 13.5l3.2-3a2.4 2.4 0 0 1 1.7-.7H14a1.6 1.6 0 0 1 0 3.2h-3"/><path d="M4 19l3-2.5h6.2a3 3 0 0 0 2-.8l4.3-4.2a1.5 1.5 0 0 0-2.1-2.1L14 12.7"/><circle cx="17.5" cy="5.5" r="2.5"/>',
    hand: '<path d="M4 13.5l3.2-3a2.4 2.4 0 0 1 1.7-.7H14a1.6 1.6 0 0 1 0 3.2h-3"/><path d="M4 19l3-2.5h6.2a3 3 0 0 0 2-.8l4.3-4.2a1.5 1.5 0 0 0-2.1-2.1L14 12.7"/>',
    whatsapp: '<path d="M4.5 19.5l1.1-3.9A7.8 7.8 0 1 1 8.6 18.6z"/><path d="M9.3 8.6c.3 2.7 2.4 4.9 5.1 5.4l1-1.2-1.8-.9-.8.8c-1-.4-1.9-1.2-2.3-2.3l.8-.8-.9-1.8z"/>',
    expand: '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>',
    shrink: '<path d="M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    history: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9M12 8v4.5l3 2"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.3-1.1-1.6-1.1-2.8 0-1 .8-1.7 1.8-1.7h2.2c2.1 0 3.8-1.6 3.8-3.8 0-4-3.8-7-8.5-7z"/><circle cx="7.8" cy="11" r="1"/><circle cx="10.5" cy="7.5" r="1"/><circle cx="15" cy="8" r="1"/>',
  };
  const icon = (name, size) => `<svg viewBox="0 0 24 24" width="${size || 20}" height="${size || 20}" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || (C.CAT[name] && P[C.CAT[name].icon]) || ''}</svg>`;
  const ico = (name, sm) => `<span class="ico${sm ? ' sm' : ''}">${icon(name)}</span>`;
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  /* Android uygulaması (APK) içinde çalışırken yerel köprü hazır gelir */
  const NATIVE = !!(window.LCAndroid && typeof window.LCAndroid.saveFile === 'function');
  /* Platforma göre değişen kısa metinler */
  const CAL_TO = NATIVE ? 'telefonunun takvimine' : "iPhone Takvimi'ne";
  const ICS_HINT = NATIVE
    ? '"Takvimde aç" çalışmazsa dosyayı paylaş ve takvim uygulamanla aç.'
    : '"Takvimde aç" çalışmazsa dosyayı paylaşıp Dosyalar\'a kaydet; dosyaya dokununca Takvim\'e eklersin.';
  const isStandalone = () => NATIVE || window.navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  const canShareFiles = () => {
    if (NATIVE) return true;
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File(['x'], 'a.jpg', { type: 'image/jpeg' })] })); } catch (e) { return false; }
  };

  /* ---------- Kayıt ---------- */
  const fromRaw = raw => PA.attach(raw, PL.attach(raw, L.attach(raw, S.attach(raw, K.attach(raw, C.sanitize(raw))))));
  /* Okuma ve yazma 01-depo.js'te: büyük depo (IndexedDB) ve anında kopya (localStorage) */
  function persist() {
    if (state.memoryOnly) return;
    storeData();
    dataChanged();   // yazılamasa da eşitleme veriyi buluta taşıyabilir
  }
  function uiPrefs() { try { return JSON.parse(localStorage.getItem(UI_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function setUiPref(k, v) { try { const p = uiPrefs(); p[k] = v; localStorage.setItem(UI_KEY, JSON.stringify(p)); } catch (e) { /* önizleme */ } }

  /* ---------- Tema ---------- */
  function applyTheme() {
    const t = state.data.settings.theme;
    document.documentElement.dataset.theme = t;
    const th = THEMES.find(x => x.id === t) || THEMES[0];
    const monoDark = t === 'mono' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const dark = th.dark || monoDark;
    const color = monoDark ? '#000000' : th.bg;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
    meta.content = color;
    if (NATIVE) { try { window.LCAndroid.setBars(color, !dark); } catch (e) { /* eski sürüm */ } }
  }

  /* ---------- Ana çizim ---------- */
  const RENDER = {
    bugun: () => renderToday(),
    doviz: () => renderDoviz(),
    ajanda: () => renderAjanda(),
    kalori: () => renderKalori(),
    ders: () => renderDers(),
    spor: () => renderSpor(),
    arac: () => renderArac(),
    aliskanlik: () => renderHabits(),
    yapilacak: () => renderTodos(),
    asistan: () => renderAssistant(),
    alisveris: () => renderShop(),
    ayarlar: () => renderSettings(C.compute(state.data, state.today)),
    kasa: () => {
      if (state.debtView) return renderDebtPage();
      const res = C.compute(state.data, state.today);
      if (state.detail && res.map[state.detail] && res.map[state.detail].isPast) return renderPeriodPage(res, state.detail);
      state.detail = null;
      return renderKasa(res);
    },
  };
  function render(opts) {
    const o = opts || {};
    state.today = C.todayStr();
    C.useCats(state.data);
    if (!RENDER[state.tab]) state.tab = 'bugun';
    const v = $('#view');
    v.dataset.tab = state.tab;
    v.innerHTML = RENDER[state.tab]();
    state.flashId = null;
    markTabs();
    setTopTitle(pageTitle());
    kasaChange();
    if (o.anim) animateView(o.anim);
    if (state.tab === 'ayarlar') setTimeout(depoEstimate, 0);
    aiLayout();
  }
  function pageTitle() {
    if (state.tab === 'kasa' && state.detail) return C.periodLabel(state.detail);
    if (state.tab === 'ders' && state.courseId) { const c = state.data.courses.find(x => x.id === state.courseId); if (c) return c.name; }
    return TAB_NAME[state.tab] || '';
  }

  function topbar(title, sub) {
    return `<header class="topbar"><h1>${esc(title)}</h1>${sub ? `<p class="sub">${esc(sub)}</p>` : ''}</header>`;
  }
