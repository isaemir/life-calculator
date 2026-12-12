  /* ================= CİHAZLAR ARASI EŞİTLEME ================= */
  const SYNC_KEY = 'lc.sync.v1';
  const SYNC_BASE_KEY = 'lc.sync.base.v1';
  function syncCfg() { try { return JSON.parse(localStorage.getItem(SYNC_KEY) || 'null'); } catch (e) { return null; } }
  function setSyncCfg(c) { try { if (c) localStorage.setItem(SYNC_KEY, JSON.stringify(c)); else localStorage.removeItem(SYNC_KEY); } catch (e) { /* yok */ } }
  /* Ortak geçmiş (son eşitlenen hal) büyük depoda, veriyle aynı işlemde yazılır */
  /* Önbellekte metin olarak durur: her seferinde yeni bir kopya verilir (uygulama verisiyle aynı nesne olmasın) */
  async function syncBaseGet() {
    if (depo.base === undefined) {
      let json = null;
      if (depo.idb) {
        const row = await depoTx('readonly', st => st.get('base'));   // okunamazsa eşitleme bu sefer durur, yanlış birleştirmez
        json = row && typeof row.json === 'string' ? row.json : null;
      }
      if (!json) json = depoGet(SYNC_BASE_KEY);   // 5.3'ten kalan
      depo.base = json || null;
    }
    return depoParse(depo.base);
  }
  function setSyncBase(d) {
    const val = d ? { json: JSON.stringify(d), at: Date.now() } : null;
    depo.base = val ? val.json : null;
    if (depo.idb) { depoQueue('base', val); return; }
    try { if (val) localStorage.setItem(SYNC_BASE_KEY, val.json); else localStorage.removeItem(SYNC_BASE_KEY); } catch (e) { /* yer yok */ }
  }
  let syncing = null;
  let syncAgain = false;
  let syncTimer = null;

  /* Veri değişince: hatırlatmaları yenile, eşitlemeyi biraz sonra yap */
  function dataChanged() {
    if (state.quick) { scheduleSync(1500); return; }
    scheduleReminders();
    scheduleSync(6000);
  }
  function scheduleSync(ms) {
    if (!syncCfg()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => syncNow(false), ms);
  }
  function relTime(ms) {
    const s = Math.round((Date.now() - ms) / 1000);
    if (s < 60) return 'az önce';
    if (s < 3600) return `${Math.floor(s / 60)} dk önce`;
    const d = new Date(ms);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return C.todayStr(d) === state.today ? `bugün ${hm}` : `${C.fmtDots(C.todayStr(d))} ${hm}`;
  }
  async function syncNow(manual) {
    const cfg = syncCfg();
    if (!cfg || !cfg.key || !state.data) return null;
    if (!manual && navigator.onLine === false) return null;
    if (syncing) { syncAgain = true; return syncing; }
    clearTimeout(syncTimer);
    syncing = (async () => {
      document.body.classList.add('syncing');
      try {
        const local = JSON.parse(JSON.stringify(state.data));
        const base = await syncBaseGet();
        const r = await SY.syncOnce({ cfg, base, local, fetch: (u, i) => window.fetch(u, i), normalize: fromRaw });
        const meanwhile = JSON.stringify(state.data) !== JSON.stringify(local);
        if (meanwhile) {
          syncAgain = true;            // bu arada değişiklik oldu: ortak geçmişi değiştirmeden yeniden dene
        } else {
          setSyncBase(r.merged);
          if (r.changed) {
            state.data = r.merged;
            C.useCats(state.data);
            storeData();               // geçmişle aynı işlemde büyük depoya gider; eşitlemeyi yeniden tetiklemez
            scheduleReminders();
            if (!state.sheet) render();
          }
        }
        const c = syncCfg();
        if (c) { c.lastAt = Date.now(); c.lastError = null; delete c.firstErrorAt; setSyncCfg(c); }
        if (manual) toast(r.changed ? 'Eşitlendi · diğer cihazlardaki değişiklikler geldi' : 'Eşitlendi');
        return r;
      } catch (e) {
        const c = syncCfg();
        if (c) { c.lastError = e.message || 'Eşitlenemedi'; c.lastErrorAt = Date.now(); if (!c.firstErrorAt) c.firstErrorAt = c.lastErrorAt; setSyncCfg(c); }
        if (manual) toast(e.message || 'Eşitlenemedi', 'warn');
        return null;
      } finally {
        syncing = null;
        document.body.classList.remove('syncing');
        if (syncAgain) { syncAgain = false; scheduleSync(3000); }
        if (state.tab === 'ayarlar' && !state.sheet) render();
      }
    })();
    return syncing;
  }

  function syncCard() {
    const cfg = syncCfg();
    if (!cfg) {
      return `<section class="card" id="sync-card"><h2>Cihazlar arası eşitleme</h2>
        <p class="hint">iPhone, Android ve bilgisayardaki Life Calculator aynı kayıtları görsün. Veriler senin belirlediğin parolayla şifrelenip GitHub hesabındaki gizli bir depoda durur; parolayı bilmeyen kimse, GitHub da dahil, okuyamaz.</p>
        <button class="btn primary block" data-action="sync-setup">${icon('sync', 18)} Eşitlemeyi kur</button></section>`;
    }
    return `<section class="card" id="sync-card"><div class="section-head"><h2>Cihazlar arası eşitleme</h2><span class="muted">${esc(cfg.repo)}</span></div>
      <div class="food-line"><span>Son eşitleme</span><span>${cfg.lastAt ? esc(relTime(cfg.lastAt)) : 'henüz yok'}</span></div>
      ${cfg.lastError ? `<p class="err sync-err">${esc(cfg.lastError)}</p>` : ''}
      <p class="hint">Değişiklikler birkaç saniye içinde, uygulama açılınca ve her 5 dakikada bir eşitlenir. Bütün cihazlarda aynı parolayı kullan.</p>
      <div class="btn-row"><button class="btn primary" data-action="sync-now">${icon('sync', 18)} Şimdi eşitle</button><button class="btn" data-action="sync-off">Bağlantıyı kaldır</button></div></section>`;
  }
  function openSyncSetup() {
    const host = location.hostname || '';
    const owner = host.endsWith('.github.io') ? host.split('.')[0] : '';
    state.sheet = { kind: 'sync' };
    openSheet(sheetHead('Eşitlemeyi kur')
      + `<ol class="steps">
          <li><b>Gizli bir depo aç.</b> <a href="https://github.com/new" target="_blank" rel="noopener">github.com/new</a> sayfasında adı <code>life-calculator-veri</code> yap, <b>Private</b>'ı seç, <b>Create repository</b>'ye bas.</li>
          <li><b>Erişim anahtarı oluştur.</b> <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Yeni anahtar sayfasında</a> <b>Repository access</b> bölümünde <b>Only select repositories</b> ile bu depoyu seç; <b>Permissions</b> bölümünde <b>Contents</b>'i <b>Read and write</b> yap; <b>Generate token</b>'a basıp anahtarı kopyala.</li>
          <li><b>Aşağıyı doldur.</b> Diğer cihazlarda da aynı bilgileri ve aynı parolayı girersin.</li>
        </ol>
        <label class="field"><span class="field-label">GitHub kullanıcı adı</span><input id="sy-owner" class="text-input" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(owner)}" placeholder="ör. isaemir"></label>
        <label class="field"><span class="field-label">Depo adı</span><input id="sy-repo" class="text-input" autocomplete="off" autocapitalize="off" spellcheck="false" value="life-calculator-veri"></label>
        <label class="field"><span class="field-label">Erişim anahtarı</span><input id="sy-token" class="text-input" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label>
        <label class="field"><span class="field-label">Eşitleme parolası</span><input id="sy-pass" class="text-input" type="password" autocomplete="new-password" placeholder="En az 8 karakter; unutma"></label>
        <p class="hint">Parolayı kaybedersen depodaki veriyi kimse açamaz; cihazlarındaki kayıtlar yine durur.</p>
        <p class="err" id="err-sync"></p>
        <button class="btn primary block" data-action="sync-connect" id="sy-btn">${icon('sync', 18)} Bağlan ve eşitle</button>`,
    sheet => { const f = sheet.querySelector(owner ? '#sy-token' : '#sy-owner'); if (f) f.focus(); });
  }
  async function connectSync() {
    const owner = $('#sy-owner').value.trim();
    const repo = $('#sy-repo').value.trim();
    const token = $('#sy-token').value.trim();
    const pass = $('#sy-pass').value;
    if (!/^[A-Za-z0-9-]{1,39}$/.test(owner)) { setErr('err-sync', 'GitHub kullanıcı adını yaz'); return; }
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo)) { setErr('err-sync', 'Depo adını yaz'); return; }
    if (token.length < 20) { setErr('err-sync', 'Erişim anahtarını yapıştır'); return; }
    if (pass.length < 8) { setErr('err-sync', 'Parola en az 8 karakter olmalı'); return; }
    const btn = $('#sy-btn');
    btn.disabled = true;
    btn.innerHTML = 'Bağlanıyor…';
    try {
      const cfg = await SY.connect({ owner, repo, token, pass, fetch: (u, i) => window.fetch(u, i) });
      delete cfg.hasRemote;
      setSyncCfg(Object.assign(cfg, { lastAt: null, lastError: null }));
      setSyncBase(null);
      closeSheet();
      await syncNow(true);
      render();
    } catch (e) {
      setErr('err-sync', e.message || 'Bağlanılamadı');
      btn.disabled = false;
      btn.innerHTML = `${icon('sync', 18)} Bağlan ve eşitle`;
    }
  }
  async function stopSync() {
    const ok = await askConfirm({ title: 'Eşitleme kapatılsın mı?', text: 'Bu cihazdaki kayıtlar yerinde kalır; depodaki dosyaya dokunulmaz.', ok: 'Kapat' });
    if (!ok) return;
    setSyncCfg(null);
    setSyncBase(null);
    render();
    toast('Eşitleme kapatıldı');
  }

  Object.assign(ACT, {
    'sync-fix': () => go('ayarlar', { after: () => { const c = document.getElementById('sync-card'); if (c) c.scrollIntoView({ block: 'start' }); } }),
  });
  Object.assign(ACT, {
    'sync-setup': () => openSyncSetup(),
    'sync-connect': () => connectSync(),
    'sync-now': () => syncNow(true),
    'sync-off': () => stopSync(),
  });
  Object.assign(ENTER, { 'sy-pass': () => connectSync() });
  window.addEventListener('online', () => scheduleSync(2000));
