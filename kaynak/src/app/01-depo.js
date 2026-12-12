  /* ================= KAYIT DEPOSU =================
     Asıl depo IndexedDB'dir (lc-veri): 5 MB sınırı olmayan büyük alan. Veri her kayıtta ayrıca
     localStorage'a da yazılır (sığdığı sürece): bu yazma anında biter, uygulama hemen kapansa bile
     son değişiklik kaybolmaz. Açılışta iki kopyadan damgası yeni olan okunur; eşitlikte localStorage.
     IndexedDB açılmazsa localStorage ile sürer; ikisi de yazılamazsa ekranda uyarı kalır.
     Eşitlemenin ortak geçmişi (base) de IndexedDB'de durur ve veriyle aynı işlemde yazılır. */
  const DEPO_DB = 'lc-veri';
  const DEPO_ST = 'kv';
  const DEPO_AT = 'lc.data.at';     // localStorage kopyasının damgası
  const DEPO_MARK = 'lc.depo';      // 'idb': veri en az bir kez IndexedDB'ye yazıldı
  const depo = {
    conn: null,        // açık bağlantı (söz)
    idb: false,        // IndexedDB kullanılıyor mu
    gone: false,       // bu tarayıcıda IndexedDB hiç yok ya da yasak
    ls: true,          // localStorage kopyası tutuluyor mu
    at: 0,             // son kaydın damgası (hep artar)
    pend: {},          // IndexedDB'ye yazılmayı bekleyenler: data, base
    writing: null,     // süren yazma
    bc: null,          // diğer pencerelere haber kanalı
    base: undefined,   // eşitleme ortak geçmişi (JSON metni, önbellek)
    marked: false,
    refreshing: null, refreshAgain: false,
  };
  const depoGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const depoDel = k => { try { localStorage.removeItem(k); } catch (e) { /* yok */ } };
  const depoParse = s => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
  const depoWait = ms => new Promise(r => setTimeout(r, ms));

  function depoOpen() {
    if (depo.conn) return depo.conn;
    const p = new Promise((resolve, reject) => {
      let idb = null;
      try { idb = window.indexedDB || null; } catch (e) { idb = null; }   // korumalı pencerelerde erişim bile hata verir
      if (!idb) { depo.gone = true; reject(new Error('IndexedDB yok')); return; }
      let req;
      try { req = idb.open(DEPO_DB, 1); } catch (e) { depo.gone = true; reject(e); return; }
      let settled = false;
      /* Safari 14'te ilk açılış bazen takılı kalır; veritabanı listesini istemek uyandırır */
      let tries = 0;
      const nudge = setInterval(() => {
        try { if (idb.databases) idb.databases().catch(() => {}); } catch (e) { /* yok */ }
        if (++tries > 20) clearInterval(nudge);
      }, 100);
      const timer = setTimeout(() => { if (settled) return; settled = true; clearInterval(nudge); reject(new Error('IndexedDB yanıt vermedi')); }, 4000);
      const finish = () => { clearInterval(nudge); clearTimeout(timer); };
      req.onupgradeneeded = () => { const db = req.result; if (!db.objectStoreNames.contains(DEPO_ST)) db.createObjectStore(DEPO_ST); };
      req.onsuccess = () => {
        finish();
        const db = req.result;
        if (settled) { try { db.close(); } catch (e) { /* kapalı */ } return; }
        settled = true;
        db.onversionchange = () => { try { db.close(); } catch (e) { /* kapalı */ } if (depo.conn === p) depo.conn = null; };
        db.onclose = () => { if (depo.conn === p) depo.conn = null; };   // Safari bağlantıyı koparırsa yeniden açılır
        resolve(db);
      };
      req.onerror = () => {
        finish();
        const err = req.error || new Error('IndexedDB açılamadı');
        if (err.name === 'InvalidStateError' || err.name === 'SecurityError') depo.gone = true;   // gizli pencere ya da yasak
        if (settled) return;
        settled = true;
        reject(err);
      };
    });
    depo.conn = p;
    p.catch(() => { if (depo.conn === p) depo.conn = null; });
    return p;
  }
  /* Tek işlem; bağlantı koparsa bir kez yeniden bağlanıp dener. fn bir istek döndürürse sonucu gelir. */
  async function depoTx(mode, fn) {
    let lastErr = null;
    for (let i = 0; i < 2; i++) {
      let db;
      try { db = await depoOpen(); } catch (e) { lastErr = e; if (depo.gone) break; await depoWait(200); continue; }
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(DEPO_ST, mode);
          let req = null;
          tx.oncomplete = () => resolve(req ? req.result : undefined);
          tx.onerror = () => reject(tx.error || new Error('IndexedDB hatası'));
          tx.onabort = () => reject(tx.error || new Error('IndexedDB yazması yarıda kaldı'));
          try { req = fn(tx.objectStore(DEPO_ST)) || null; }
          catch (e) { try { tx.abort(); } catch (x) { /* bitti */ } reject(e); }
        });
      } catch (e) {
        lastErr = e;
        if (e && e.name === 'QuotaExceededError') break;   // yer yok: yeniden denemek boşuna
        const c = depo.conn;
        depo.conn = null;
        if (c) c.then(d => { try { d.close(); } catch (x) { /* kapalı */ } }).catch(() => {});
      }
    }
    throw lastErr || new Error('IndexedDB kullanılamıyor');
  }

  function depoFresh(raw) { const d = fromRaw(raw); C.useCats(d); return d; }
  /* İki kopyayı okur; yenisini (bozuk olanı atlayarak) verir */
  async function depoRead() {
    let lsJson = null, lsAt = 0, lsOk = true;
    try { lsJson = localStorage.getItem(STORE_KEY); lsAt = Number(localStorage.getItem(DEPO_AT)) || 0; }
    catch (e) { lsOk = false; }
    let row = null, idbOk = false;
    try { row = await depoTx('readonly', st => st.get('data')); idbOk = true; } catch (e) { idbOk = false; }
    const fromIdb = row && typeof row.json === 'string' ? { raw: depoParse(row.json), at: Number(row.at) || 0, from: 'idb' } : null;
    const fromLs = lsJson ? { raw: depoParse(lsJson), at: lsAt, from: 'ls' } : null;
    const cands = [fromLs, fromIdb].filter(c => c && c.raw && typeof c.raw === 'object');
    cands.sort((a, b) => (b.at - a.at) || (a.from === 'ls' ? -1 : 1));
    return { best: cands[0] || null, idbOk, lsOk, idbAt: fromIdb ? fromIdb.at : -1, lsAt: fromLs ? lsAt : -1, hadAny: !!(lsJson || row) };
  }

  /* Açılış: veriyi yükler, eski sürümden kalanı büyük depoya taşır */
  async function loadData() {
    const r = await depoRead();
    depo.idb = r.idbOk;
    depo.ls = r.lsOk;
    if (!r.lsOk && !r.idbOk) { state.memoryOnly = true; state.data = depoFresh(null); return state.data; }   // önizleme: yazılacak yer yok
    const ranBefore = !!(depoGet(DEPO_MARK) || depoGet('lc.seen.v1') || depoGet(UI_KEY));
    let d = null;
    if (r.best) { try { d = depoFresh(r.best.raw); } catch (e) { d = null; } }
    if (!d && (r.hadAny || (!r.idbOk && !depo.gone && ranBefore))) {
      // Kayıt var ama şu an okunamıyor: boş veriyle başlayıp üstüne yazmamak için kaydetme durur
      state.memoryOnly = true;
      state.loadError = true;
      state.data = depoFresh(null);
      return state.data;
    }
    state.data = d || depoFresh(null);
    depo.at = d ? r.best.at : 0;
    depo.marked = depoGet(DEPO_MARK) === 'idb';
    if (d) {
      const behind = r.best.from === 'ls'
        ? !r.best.at || (r.idbOk && r.idbAt < r.best.at)   // eski sürümden gelen ya da IndexedDB geride
        : r.lsOk && r.lsAt >= 0 && r.lsAt < r.best.at;      // localStorage kopyası geride
      if (behind) storeData();
    }
    if (depo.idb) {
      const oldBase = depoGet(SYNC_BASE_KEY);   // 5.3'ten kalan eşitleme geçmişi
      if (oldBase) {
        try {
          const row = await depoTx('readonly', st => st.get('base'));
          if (!row) depoQueue('base', { json: oldBase, at: Date.now() });
          else depoDel(SYNC_BASE_KEY);
        } catch (e) { /* sonra yine denenir */ }
      }
    }
    depoListen();
    return state.data;
  }

  /* Kayıt: localStorage hemen, IndexedDB sırayla. Başarılıysa true. */
  function storeData() {
    if (state.memoryOnly || !state.data) return false;
    let json;
    try { json = JSON.stringify(state.data); } catch (e) { return false; }
    const at = depo.at = Math.max(Date.now(), depo.at + 1);
    let lsOk = false;
    if (depo.ls) {
      try {
        localStorage.setItem(STORE_KEY, json);
        lsOk = true;
        try { localStorage.setItem(DEPO_AT, String(at)); } catch (e) { /* veri yazıldı; damga eski kalırsa açılışta aynı kayıt IndexedDB'den gelir */ }
      } catch (e) {
        // localStorage doldu: eski kopya yanıltmasın diye silinir, büyük depoyla devam
        depoDel(STORE_KEY);
        depoDel(DEPO_AT);
        depo.ls = false;
      }
    }
    if (depo.idb) depoQueue('data', { json, at });
    else if (lsOk) { depoSaved(); depoAnnounce(at); }
    else { depoFailed(); return false; }
    return true;
  }
  function depoQueue(key, val) {
    depo.pend[key] = val;          // aynı anahtarın eski bekleyeni artık gereksiz
    if (!depo.writing) depo.writing = depoWrite();
    return depo.writing;
  }
  async function depoWrite() {
    await null;   // aynı anda gelenler (veri ve eşitleme geçmişi) tek işlemde yazılsın
    try {
      while (Object.keys(depo.pend).length) {
        const batch = depo.pend;
        depo.pend = {};
        try {
          await depoTx('readwrite', st => {
            if (batch.data) {
              const g = st.get('data');   // başka pencere daha yenisini yazdıysa üstüne yazma
              g.onsuccess = () => {
                const cur = g.result;
                if (cur && Number(cur.at) > batch.data.at) return;
                try { st.put(batch.data, 'data'); } catch (e) { try { st.transaction.abort(); } catch (x) { /* bitti */ } }
              };
            }
            if ('base' in batch) { if (batch.base) st.put(batch.base, 'base'); else st.delete('base'); }
          });
          if ('base' in batch) depoDel(SYNC_BASE_KEY);
          if (batch.data) {
            if (!depo.marked) { try { localStorage.setItem(DEPO_MARK, 'idb'); depo.marked = true; } catch (e) { /* yer yok */ } }
            depoSaved();
            depoAnnounce(batch.data.at);
          }
        } catch (e) {
          depoLost(batch);
        }
      }
    } finally {
      depo.writing = null;
    }
  }
  /* IndexedDB yazamadı: localStorage'a düş */
  function depoLost(batch) {
    if (batch.data) {
      const lsAt = Number(depoGet(DEPO_AT)) || 0;
      if (!(depo.ls && lsAt >= batch.data.at)) {
        try {
          localStorage.setItem(STORE_KEY, batch.data.json);
          try { localStorage.setItem(DEPO_AT, String(batch.data.at)); } catch (e) { /* damga eski */ }
          depoSaved();
          depoAnnounce(batch.data.at);
        } catch (e) {
          depoFailed();
        }
      }
    }
    if ('base' in batch) {
      try { if (batch.base) localStorage.setItem(SYNC_BASE_KEY, batch.base.json); else depoDel(SYNC_BASE_KEY); } catch (e) { /* eşitleme bir sonraki seferde eski geçmişle birleştirir */ }
    }
  }
  function depoSaved() {
    if (!state.saveError) return;
    state.saveError = false;
    if (state.data && !state.sheet && !state.quick) render();
  }
  function depoFailed() {
    if (state.saveError) return;
    state.saveError = true;
    toast('Son değişiklik kaydedilemedi. Cihazda yer açıp tekrar dene; şimdilik yedek al.', 'bad');
    if (state.data && !state.sheet && !state.quick) render();
  }
  /* Bekleyen yazmalar bitince çözülür (hızlı pencere kapanmadan önce bekler) */
  function flushData() {
    const w = depo.writing;
    return w ? w.then(() => flushData()) : Promise.resolve();
  }

  /* ---------- Başka pencereler (bilgisayardaki hızlı ekleme) ---------- */
  function depoAnnounce(at) {
    try { if (depo.bc) depo.bc.postMessage({ at }); } catch (e) { /* kanal kapalı */ }
  }
  function depoListen() {
    if (depo.bc) return;
    try {
      if (typeof window.BroadcastChannel === 'function') {
        depo.bc = new BroadcastChannel('lc-veri');
        depo.bc.onmessage = e => depoRefresh(e.data && Number(e.data.at));
        return;
      }
    } catch (e) { depo.bc = null; }
    window.addEventListener('storage', e => { if (e.key === DEPO_AT || e.key === STORE_KEY) depoRefresh(0); });
  }
  function depoRefresh(at) {
    if (!state.data || state.quick) return;
    if (at && at <= depo.at) return;
    if (depo.refreshing) { depo.refreshAgain = true; return; }
    depo.refreshing = (async () => {
      const r = await depoRead();
      if (r.best && r.best.at > depo.at) {
        state.data = depoFresh(r.best.raw);
        depo.at = r.best.at;
        applyTheme();
        scheduleReminders();
        if (!state.sheet) render();
      }
    })().catch(() => {}).finally(() => {
      depo.refreshing = null;
      if (depo.refreshAgain) { depo.refreshAgain = false; depoRefresh(0); }
    });
  }
  /* En güncel kayıt (hızlı pencere kaydetmeden önce alır); okunamazsa null */
  async function freshData() {
    const r = await depoRead();
    if (!r.best) return r.hadAny || (!r.idbOk && depo.marked) ? null : depoFresh(null);
    if (r.best.at > depo.at) depo.at = r.best.at;
    return depoFresh(r.best.raw);
  }

  /* ---------- Ayarlar'daki depolama satırı ---------- */
  function fmtBytes(n) {
    if (!(n >= 0)) return '?';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
    if (n < 1024 * 1024 * 1024) return `${(n / 1048576).toFixed(1).replace('.', ',')} MB`;
    return `${(n / 1073741824).toFixed(1).replace('.', ',')} GB`;
  }
  function depoLine() {
    if (state.memoryOnly) return '';
    const where = depo.idb ? 'Büyük depo (IndexedDB)' + (depo.ls ? ' ve anında kopya' : '') : 'Tarayıcı deposu (localStorage)';
    let size = 0;
    try { size = JSON.stringify(state.data).length; } catch (e) { size = 0; }
    const rc = state.data.expenses.filter(e => e.receipt).length;
    return `<div class="depo-line" id="depo-line"><span>${where}</span><span class="muted">Kayıtlar ${fmtBytes(size)}${rc ? ` · ${rc} fiş fotoğrafı` : ''}<span id="depo-est"></span></span></div>`;
  }
  async function depoEstimate() {
    const box = document.getElementById('depo-est');
    if (!box || !navigator.storage) return;
    try {
      const parts = [];
      if (navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        if (est && est.usage >= 0) parts.push(`cihazda toplam ${fmtBytes(est.usage)}`);
      }
      if (navigator.storage.persisted) parts.push((await navigator.storage.persisted()) ? 'kalıcı' : 'tarayıcı yer açarken silebilir, yedek al');
      const el = document.getElementById('depo-est');
      if (el && parts.length) el.textContent = ' · ' + parts.join(' · ');
    } catch (e) { /* bilgi yok */ }
  }

  /* Testler ve hata ayıklama için */
  window.LCApp = {
    data: () => (state.data ? JSON.parse(JSON.stringify(state.data)) : null),
    flush: () => flushData(),
    depo: () => ({ idb: depo.idb, ls: depo.ls, at: depo.at, gone: depo.gone, saveError: !!state.saveError, loadError: !!state.loadError }),
  };
