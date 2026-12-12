  /* ---------- Kasa ekleri: düzenli ödemeler, iş masrafları, fiş fotoğrafları ---------- */
  const DAY_SUFFIX = { 1: "'i", 2: "'si", 3: "'ü", 4: "'ü", 5: "'i", 6: "'sı", 7: "'si", 8: "'i", 9: "'u", 10: "'u", 20: "'si", 30: "'u" };
  const dayOf = n => `${n}${DAY_SUFFIX[n] || DAY_SUFFIX[n % 10] || ''}`;
  const inDays = n => (n === 0 ? 'bugün' : n === 1 ? 'yarın' : `${n} gün sonra`);

  /* Günü gelen düzenli ödemeleri kasaya ekler; uygulama açılınca ve gün değişince çalışır */
  function applyRecurringNow(silent) {
    const before = JSON.stringify(state.data.recurring);
    const added = PL.applyRecurring(state.data, state.today);
    if (!added.length && before === JSON.stringify(state.data.recurring)) return 0;
    persist();
    if (added.length && !silent) {
      const total = added.reduce((s, e) => s + e.amount, 0);
      toast(added.length === 1 ? `${added[0].note} (${C.fmtMoney(added[0].amount)}) kasaya eklendi` : `${added.length} düzenli ödeme kasaya eklendi · ${C.fmtMoney(total)}`);
    }
    return added.length;
  }

  function recurringCard() {
    const list = state.data.recurring.slice().sort((a, b) => (b.active - a.active) || a.day - b.day);
    const rows = list.map(r => {
      const days = C.daysBetween(state.today, PL.nextDue(r, state.today));
      return `<button class="rec-row${r.active ? '' : ' off'}" data-action="rec-edit" data-id="${esc(r.id)}">${ico(r.cat, true)}
        <span class="grow"><b>${esc(r.name)}</b><small>Her ayın ${dayOf(r.day)}${r.active ? ` · ${inDays(days)}` : ' · durduruldu'}</small></span>
        <span class="num">${C.fmtMoney(r.amount)}</span></button>`;
    }).join('');
    const monthly = PL.recurringMonthly(state.data);
    return `<section class="card" id="recurring">
      <div class="section-head"><h2>Düzenli ödemeler</h2>${list.length ? `<span class="muted num">${C.fmtMoney(monthly)} / ay</span>` : ''}</div>
      ${rows || '<p class="empty">Kira, faturalar, abonelikler… Günü gelince kasaya kendiliğinden eklenir.</p>'}
      <button class="btn block" data-action="rec-add">${icon('repeat', 18)} Düzenli ödeme ekle</button>
    </section>`;
  }
  function openRecurringSheet(id) {
    const r = id ? state.data.recurring.find(x => x.id === id) : null;
    if (id && !r) return;
    state.sheet = { kind: 'rec', id: r ? r.id : null, cat: r ? r.cat : 'fatura' };
    const cats = catGridHtml(state.sheet.cat, 'rec-cat', true);
    const day = r ? r.day : Number(state.today.slice(8));
    const days = Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}"${day === i + 1 ? ' selected' : ''}>${dayOf(i + 1)}</option>`).join('');
    openSheet(sheetHead(r ? 'Düzenli ödemeyi düzenle' : 'Düzenli ödeme ekle')
      + `<label class="field"><span class="field-label">Adı</span><input id="r-name" class="text-input" maxlength="40" autocomplete="off" placeholder="Kira, internet, Netflix…" value="${r ? esc(r.name) : ''}"></label><p class="err" id="err-rname"></p>
         <span class="field-label field-gap">Aylık tutar</span>${amountField(r ? esc(C.amountToInput(r.amount)) : '')}
         <div class="cat-grid">${cats}</div>
         <label class="field-row"><span>Her ayın</span><select id="r-day" aria-label="Ödeme günü">${days}</select></label>
         <p class="hint">29, 30 ya da 31 seçersen kısa aylarda ayın son günü eklenir.</p>
         ${r ? `<label class="toggle-row"><span>Devam ediyor<small>Kapatırsan yeni aylarda eklenmez</small></span><input type="checkbox" class="switch" id="r-active"${r.active ? ' checked' : ''}></label>`
             : '<label class="toggle-row"><span>Bu ayınkini de şimdi ekle<small>Günü geçtiyse ve bu ay henüz kasaya girmediysen aç</small></span><input type="checkbox" class="switch" id="r-now"></label>'}
         <button class="btn primary block" data-action="rec-save">Kaydet</button>
         ${r ? '<button class="btn danger-text block" data-action="rec-del">Düzenli ödemeyi sil</button>' : ''}`,
    sheet => { if (!r) sheet.querySelector('#r-name').focus(); });
  }
  function saveRecurring() {
    const name = L.clean($('#r-name').value, 40);
    const amount = C.parseAmount($('#f-amount').value);
    const day = Number($('#r-day').value);
    let ok = true;
    if (!name) { setErr('err-rname', 'Adını yaz'); ok = false; }
    if (isNaN(amount)) { setErr('err-amount', 'Tutarı yaz (ör. 15.000)'); ok = false; }
    if (!ok) return;
    const sh = state.sheet;
    let r = sh.id ? state.data.recurring.find(x => x.id === sh.id) : null;
    if (r) {
      const was = r.active;
      Object.assign(r, { name, amount, day, cat: sh.cat });
      const act = $('#r-active');
      if (act) r.active = act.checked;
      if (!was && r.active) PL.startRecurring(r, state.today, false);
    } else {
      r = { id: C.newId(), name, amount, cat: sh.cat, day, active: true, lastMonth: null, createdAt: Date.now() };
      const now = $('#r-now');
      PL.startRecurring(r, state.today, !!(now && now.checked));
      state.data.recurring.push(r);
    }
    closeSheet();
    const added = PL.applyRecurring(state.data, state.today);
    persist();
    render();
    if (added.length) toast(`Kaydedildi · ${C.fmtMoney(added.reduce((s, e) => s + e.amount, 0))} kasaya eklendi`);
    else toast(r.active ? `Kaydedildi · sıradaki ödeme ${C.fmtDayLong(PL.nextDue(r, state.today))}` : 'Kaydedildi');
  }
  async function deleteRecurring() {
    const r = state.data.recurring.find(x => x.id === (state.sheet && state.sheet.id));
    if (!r) return;
    const ok = await askConfirm({ title: `${r.name} silinsin mi?`, text: 'Daha önce kasaya eklenen ödemeler yerinde kalır.', ok: 'Sil', danger: true });
    if (!ok) return;
    state.data.recurring = state.data.recurring.filter(x => x.id !== r.id);
    persist();
    closeSheet();
    render();
    toast('Düzenli ödeme silindi');
  }

  /* ---------- Fiş fotoğrafları (yalnız bu cihazda, IndexedDB) ---------- */
  function photoDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('yok')); return; }
      const req = indexedDB.open('lc-fisler', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('p');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function photoOp(mode, fn) {
    const db = await photoDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('p', mode);
      const req = fn(tx.objectStore('p'));
      tx.oncomplete = () => { db.close(); resolve(req && req.result); };
      tx.onerror = () => { db.close(); reject(tx.error); };
    });
  }
  const photoPut = (id, blob) => photoOp('readwrite', st => st.put(blob, id));
  const photoGet = id => photoOp('readonly', st => st.get(id)).catch(() => null);
  const photoDel = id => photoOp('readwrite', st => st.delete(id)).catch(() => null);
  async function shrinkPhoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = url; });
      const scale = Math.min(1, 1600 / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
      const cv = document.createElement('canvas');
      cv.width = Math.max(1, Math.round(img.naturalWidth * scale));
      cv.height = Math.max(1, Math.round(img.naturalHeight * scale));
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise(resolve => cv.toBlob(b => resolve(b || file), 'image/jpeg', 0.8));
    } catch (e) {
      return file;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  /* Harcama penceresindeki "İş masrafı" bölümü */
  function renderWorkExtra() {
    const box = $('#work-extra');
    const sh = state.sheet;
    if (!box || !sh) return;
    const on = $('#f-work') && $('#f-work').checked;
    if (!on) { box.innerHTML = ''; return; }
    if (sh.photoUrl) URL.revokeObjectURL(sh.photoUrl);
    sh.photoUrl = sh.photo ? URL.createObjectURL(sh.photo) : null;
    const thumb = sh.photoUrl
      ? `<div class="receipt"><img src="${sh.photoUrl}" alt="Fiş"><div class="receipt-btns"><button type="button" class="btn small" data-action="receipt-pick">Değiştir</button><button type="button" class="btn small danger-text" data-action="receipt-del">Kaldır</button></div></div>`
      : `<button type="button" class="btn block" data-action="receipt-pick">${icon('camera', 18)} Fiş fotoğrafı ekle</button>`;
    box.innerHTML = `${thumb}<input type="file" id="receipt-file" data-change="receipt-file" accept="image/*" hidden>
      ${sh.id ? `<label class="toggle-row"><span>Şirketten alındı<small>Masraf ödendiyse işaretle</small></span><input type="checkbox" class="switch" id="f-workpaid"${sh.workPaid ? ' checked' : ''}></label>` : ''}
      <p class="hint">Fiş fotoğrafı bu cihazda saklanır; yedeğe ve masraf formuna girer.</p>`;
  }
  async function loadReceiptInto(sheetId, expenseId) {
    const blob = await photoGet(expenseId);
    if (!blob || !state.sheet || state.sheet.kind !== 'expense' || state.sheet.id !== sheetId) return;
    state.sheet.photo = blob;
    state.sheet.hadPhoto = true;
    renderWorkExtra();
  }
  /* Kayıt sonrası fotoğrafı yazar ya da siler */
  async function storeReceipt(sh, target) {
    try {
      if (sh.photo && sh.photoChanged) { await photoPut(target.id, sh.photo); target.receipt = true; }
      else if (!sh.photo && sh.hadPhoto) { await photoDel(target.id); delete target.receipt; }
      if (!target.work && target.receipt) { await photoDel(target.id); delete target.receipt; }
      persist();
    } catch (e) {
      toast('Fiş fotoğrafı kaydedilemedi', 'warn');
    }
  }

  function workCard(res) {
    const per = res.current;
    const s = PL.workSummary(state.data, per.start, C.periodEnd(per.start));
    if (!s.count && !s.allUnpaid) return '';
    return `<section class="card" id="work">
      <div class="section-head"><h2>İş masrafları</h2><span class="muted num">${C.fmtMoney(s.total)}</span></div>
      <div class="food-line"><span>Bu dönem</span><span>${s.count} harcama · ${C.fmtMoney(s.total)}</span></div>
      <div class="food-line"><span>Şirketten alacağın</span><b class="${s.allUnpaid ? 'warn-text' : ''}">${C.fmtMoney(s.allUnpaid)}</b></div>
      <div class="btn-row card-actions"><button class="btn" data-action="work-report">${icon('table', 18)} Masraf formu</button></div>
    </section>`;
  }
  function workRange() {
    const cur = C.periodStartFor(state.today, state.data.settings.startDay);
    const r = state.sheet && state.sheet.range;
    if (r === 'prev') { const p = C.prevPeriod(cur); return { from: p, to: C.periodEnd(p), unpaid: false, label: C.periodLabel(p), file: p }; }
    if (r === 'unpaid') return { from: null, to: null, unpaid: true, label: 'Ödenmeyenler', file: 'odenmeyenler' };
    return { from: cur, to: C.periodEnd(cur), unpaid: false, label: C.periodLabel(cur), file: cur };
  }
  function openWorkReport(range) {
    state.sheet = { kind: 'work-report', range: range || (state.sheet && state.sheet.kind === 'work-report' ? state.sheet.range : 'cur') };
    const r = workRange();
    const list = PL.workList(state.data, r.from, r.to, r.unpaid);
    const total = list.reduce((s, e) => s + e.amount, 0);
    const unpaid = list.filter(e => !e.workPaid);
    const seg = [['cur', 'Bu dönem'], ['prev', 'Geçen dönem'], ['unpaid', 'Ödenmeyenler']]
      .map(([id, name]) => `<button type="button" class="${state.sheet.range === id ? 'sel' : ''}" data-action="work-range" data-range="${id}">${name}</button>`).join('');
    const rows = list.slice().reverse().map(e => `<button class="mv" data-action="edit" data-kind="expense" data-id="${esc(e.id)}">${ico(e.cat, true)}
      <span class="mv-main"><span class="mv-title">${esc(e.note || C.CAT[e.cat].name)}</span><span class="mv-sub">${esc(C.fmtDots(e.date))}${e.receipt ? ' · fiş var' : ''}${e.workPaid ? ' · ödendi' : ''}</span></span>
      <span class="mv-amt expense">${C.fmtMoney(e.amount)}</span></button>`).join('');
    const html = sheetHead('Masraf formu')
      + `<div class="seg-inline wide">${seg}</div>
         <div class="goal-hero"><div class="big">${C.fmtMoney(total)}</div><div class="muted">${esc(r.label)} · ${list.length} harcama${unpaid.length ? ` · ${C.fmtMoney(unpaid.reduce((s, e) => s + e.amount, 0))} bekliyor` : ''}</div></div>
         ${list.length ? `<div class="btn-row"><button class="btn primary" data-action="work-export">${icon('table', 18)} Excel olarak al</button>${unpaid.length ? `<button class="btn" data-action="work-paid">${icon('check', 18)} Ödendi işaretle</button>` : ''}</div>
         <div class="mv-list">${rows}</div>` : '<p class="empty">Bu aralıkta iş masrafı yok. Harcama eklerken "İş masrafı"nı açman yeterli.</p>'}`;
    if ($('#sheet-root').classList.contains('open')) sheetSet(html); else openSheet(html);
  }
  async function exportWork() {
    const r = workRange();
    const list = PL.workList(state.data, r.from, r.to, r.unpaid);
    if (!list.length) { toast('Bu aralıkta iş masrafı yok', 'warn'); return; }
    const title = `Masraf formu · ${r.label}`;
    const photos = [];
    for (const e of list) if (e.receipt) { const b = await photoGet(e.id); if (b) photos.push({ e, blob: b }); }
    const photoName = e => `fisler/${e.date}_${C.amountToInput(e.amount).replace(/[.,]/g, '-')}_${e.id.slice(0, 4)}.jpg`;
    const has = new Set(photos.map(p => p.e.id));
    const xlsx = X.buildXlsx(PL.masrafSheets(list, title, e => (has.has(e.id) ? photoName(e) : 'Var (başka cihazda)')));
    const base = `Masraf-formu-${r.file}`;
    if (!photos.length) { await shareOrDownload(new Blob([xlsx], { type: X.MIME }), `${base}.xlsx`, title); return; }
    const files = [{ name: 'Masraf formu.xlsx', data: new Uint8Array(await new Blob([xlsx]).arrayBuffer()) }];
    for (const p of photos) files.push({ name: photoName(p.e), data: new Uint8Array(await p.blob.arrayBuffer()) });
    await shareOrDownload(new Blob([X.zip(files)], { type: 'application/zip' }), `${base}.zip`, title);
  }
  async function markWorkPaid() {
    const r = workRange();
    const list = PL.workList(state.data, r.from, r.to, true);
    if (!list.length) return;
    const ok = await askConfirm({ title: 'Ödendi olarak işaretlensin mi?', text: `${list.length} harcama, toplam ${C.fmtMoney(list.reduce((s, e) => s + e.amount, 0))}.`, ok: 'İşaretle' });
    if (!ok) return;
    for (const e of list) e.workPaid = true;
    persist();
    render();
    openWorkReport();
    toast('Masraflar ödendi olarak işaretlendi');
  }

  Object.assign(ACT, {
    'rec-add': () => openRecurringSheet(null),
    'rec-edit': el => openRecurringSheet(el.dataset.id),
    'rec-cat': el => {
      if (!state.sheet) return;
      state.sheet.cat = el.dataset.cat;
      document.querySelectorAll('#sheet-root .cat-pick').forEach(b => { const on = b.dataset.cat === state.sheet.cat; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); });
    },
    'rec-save': () => saveRecurring(),
    'rec-del': () => deleteRecurring(),
    'receipt-pick': () => { const i = $('#receipt-file'); if (i) { i.value = ''; i.click(); } },
    'receipt-del': () => { if (!state.sheet) return; state.sheet.photo = null; state.sheet.photoChanged = true; renderWorkExtra(); },
    'work-report': () => openWorkReport('cur'),
    'work-range': el => openWorkReport(el.dataset.range),
    'work-export': () => exportWork(),
    'work-paid': () => markWorkPaid(),
  });
  Object.assign(CHANGE, {
    'work-toggle': () => renderWorkExtra(),
    'receipt-file': async el => {
      const f = el.files && el.files[0];
      if (!f || !state.sheet) return;
      const sh = state.sheet;
      const blob = await shrinkPhoto(f);
      if (state.sheet !== sh) return;
      sh.photo = blob;
      sh.photoChanged = true;
      renderWorkExtra();
    },
  });
  Object.assign(ENTER, { 'r-name': () => saveRecurring() });
  Object.assign(CLEAR_ERR, { 'r-name': 'err-rname' });
