  /* ================= BİLGİSAYAR UYGULAMASI (Windows programı) ve HIZLI EKLEME ================= */
  const PC = window.LCDesktop || null;
  async function pcApi(method, path, body) {
    if (!PC) throw new Error('pc yok');
    const res = await fetch(path, {
      method,
      headers: { 'X-LC-Token': PC.token, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`pc ${res.status}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  /* Takvim dosyası gibi dosyaları bilgisayarın kendi uygulamasıyla açar (Outlook, Takvim…) */
  async function openOnPc(blob, name) {
    try {
      const b64 = await blobToBase64(blob);
      await pcApi('POST', '/api/open-file', { name, b64 });
      return true;
    } catch (e) {
      toast('Dosya açılamadı', 'warn');
      return false;
    }
  }
  function pcCard() {
    if (!PC) {
      if (!window.matchMedia || !window.matchMedia('(pointer: fine)').matches) return '';
      return `<section class="card"><h2>Klavye kısayolları</h2>${shortcutRows()}</section>`;
    }
    return `<section class="card" id="pc-card"><h2>Bilgisayar uygulaması</h2>
      <label class="set-row"><span class="set-label">${ico('monitor', true)}Windows açılınca başlasın<small>Saatin yanında simgesiyle bekler; bildirimler ve hızlı ekleme hep hazır olur</small></span><input type="checkbox" class="switch" data-change="pc-autostart"${PC.autostart ? ' checked' : ''}></label>
      <div class="food-line"><span>Hızlı harcama</span><span><kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>H</kbd> her yerden</span></div>
      ${shortcutRows()}
      <div class="food-line"><span>Program sürümü</span><span>${esc(PC.version || '')}</span></div>
      <p class="hint">Yeni sürümü GitHub'a yükleyince program internet varken kendini günceller.</p>
      <div class="btn-row"><button class="btn" data-action="pc-shortcuts">${icon('monitor', 18)} Masaüstü simgesini yenile</button></div>
    </section>`;
  }
  function shortcutRows() {
    const k = (...keys) => keys.map(x => `<kbd>${x}</kbd>`).join('+');
    return [[k('Ctrl', 'K'), 'Her şeyde ara'], [k('Ctrl', 'H'), 'Harcama ekle'], [k('Ctrl', 'G'), 'Para yükle'], [k('+'), 'Hızlı ekle'], [k('Alt', '1…0'), 'Sekmeler arası geç'], [k('Esc'), 'Pencereyi kapat']]
      .map(([keys, what]) => `<div class="food-line"><span>${what}</span><span>${keys}</span></div>`).join('');
  }

  /* ----- Hızlı ekleme penceresi (?quick=1): "250 market" yaz, Enter ----- */
  function renderQuick() {
    const cats = catGridHtml(null, 'qa-cat', false);
    $('#view').innerHTML = `<section class="quick">
      <div class="quick-head"><span class="quick-logo">${logoHtml()}</span><span class="muted">Hızlı harcama</span></div>
      <input id="qa" class="text-input quick-input" autocomplete="off" placeholder="ör. 250 market" aria-label="Tutar ve açıklama">
      <div class="quick-preview" id="qa-preview">Tutarı ve ne olduğunu yaz, Enter'a bas.</div>
      <div class="cat-grid">${cats}</div><p class="err" id="err-qa"></p>
      <label class="toggle-row"><span>İş masrafı</span><input type="checkbox" class="switch" id="qa-work"></label>
      <button class="btn primary block" data-action="qa-save">Kaydet</button>
      <p class="hint center">Enter kaydeder · Esc kapatır</p>
    </section>`;
    $('#qa').focus();
  }
  function quickParse() {
    const p = PL.parseQuick($('#qa').value);
    const cat = state.qaCat || p.cat;
    document.querySelectorAll('.quick .cat-pick').forEach(b => { const on = b.dataset.cat === cat; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
    const parts = [Number.isNaN(p.amount) ? '' : C.fmtMoney(p.amount), cat ? C.CAT[cat].name : 'kalemi seç', p.note].filter(Boolean);
    $('#qa-preview').textContent = $('#qa').value.trim() ? parts.join(' · ') : "Tutarı ve ne olduğunu yaz, Enter'a bas.";
    return Object.assign(p, { cat });
  }
  async function quickSave() {
    const p = quickParse();
    if (Number.isNaN(p.amount)) { setErr('err-qa', 'Tutarı yaz, ör. 250 market'); return; }
    if (!p.cat) { setErr('err-qa', 'Bir kalem seç'); return; }
    if (state.qaBusy) return;
    state.qaBusy = true;
    try {
      const fresh = await freshData();   // ana pencerede yapılan son değişiklikleri al
      if (!fresh || state.memoryOnly) { setErr('err-qa', 'Kayıtlar şu an okunamadı; ana pencereden ekle'); return; }
      state.data = fresh;
      const e = { id: C.newId(), date: C.todayStr(), cat: p.cat, amount: p.amount, note: p.note, createdAt: Date.now() };
      if ($('#qa-work').checked) e.work = true;
      state.data.expenses.push(e);
      persist();
      await flushData();                 // pencere kapanmadan büyük depoya yazılsın
    } finally {
      state.qaBusy = false;
    }
    $('#qa-preview').textContent = `Kaydedildi · ${C.fmtMoney(p.amount)} ${C.CAT[p.cat].name}`;
    $('#qa-preview').classList.add('ok');
    setTimeout(() => {
      window.close();
      setTimeout(() => { $('#qa').value = ''; state.qaCat = null; $('#qa-preview').classList.remove('ok'); quickParse(); $('#qa').focus(); }, 300);
    }, 650);
  }
  function startQuick() {
    state.quick = true;
    document.body.classList.add('quick-mode');
    document.title = 'Hızlı harcama · Life Calculator' + (PC ? '\u200b' : '');   // program pencereyi bu başlıktan tanır
    renderQuick();
    document.addEventListener('input', e => { if (e.target && e.target.id === 'qa') { setErr('err-qa', ''); quickParse(); } });
    window.addEventListener('focus', () => { const q = $('#qa'); if (q) q.focus(); });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape') { e.preventDefault(); window.close(); }
      else if (e.key === 'Enter' && e.target && e.target.id === 'qa') { e.preventDefault(); quickSave(); }
    });
  }

  /* Program: GitHub'dan yeni sürüm inince yenilemeyi önerir; pencereyi öne getirince istenen sekmeye geçer */
  let pcUpdateShown = false;
  let pcPolling = false;
  async function pcCheckUpdate() {
    if (!PC || state.quick || pcPolling) return;
    pcPolling = true;
    try {
      const info = await pcApi('GET', '/api/info');
      if (info && info.goto && RENDER[info.goto]) go(info.goto);
      if (!pcUpdateShown && info && info.stamp && PC.stamp && info.stamp !== PC.stamp) {
        pcUpdateShown = true;
        toast(`Yeni sürüm hazır (${info.web})`, '', { label: 'Yenile', run: () => location.reload() });
      }
    } catch (e) { /* program kapandı */ } finally { pcPolling = false; }
  }
  function pcWatchUpdates() {
    setInterval(pcCheckUpdate, 10 * 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pcCheckUpdate(); });
    window.addEventListener('focus', pcCheckUpdate);
  }

  /* Bilgisayarda bağlantılar varsayılan tarayıcıda açılsın */
  if (PC) {
    document.addEventListener('click', e => {
      const a = e.target.closest && e.target.closest('a[href^="http"]');
      if (!a) return;
      e.preventDefault();
      pcApi('POST', '/api/open-url', { url: a.href }).catch(() => window.open(a.href, '_blank'));
    }, true);
  }

  Object.assign(ACT, {
    'qa-cat': el => { state.qaCat = el.dataset.cat; setErr('err-qa', ''); quickParse(); $('#qa').focus(); },
    'qa-save': () => quickSave(),
    'pc-shortcuts': async () => { try { await pcApi('POST', '/api/shortcuts'); toast('Masaüstü ve Başlat menüsü simgeleri yenilendi'); } catch (e) { toast('Simgeler yenilenemedi', 'warn'); } },
  });
  Object.assign(CHANGE, {
    'pc-autostart': async el => {
      try {
        const r = await pcApi('POST', '/api/autostart', { on: el.checked });
        PC.autostart = !!(r && r.on);
        toast(PC.autostart ? 'Windows açılınca başlayacak' : 'Windows açılınca başlamayacak');
      } catch (e) {
        el.checked = !el.checked;
        toast('Ayar değiştirilemedi', 'warn');
      }
    },
  });
