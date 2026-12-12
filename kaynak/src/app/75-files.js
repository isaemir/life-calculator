  /* ---------- Dosyalar: yedek ve Excel ---------- */
  /* Android uygulamasında dosyalar yerel kaydetme/paylaşma penceresiyle açılır */
  let nativeSeq = 0;
  const nativeWait = {};
  window.LCFileDone = (id, ok) => { const done = nativeWait[id]; if (done) { delete nativeWait[id]; done(!!ok); } };
  function blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }
  async function nativeFile(method, blob, name, extra) {
    try {
      const b64 = await blobToBase64(blob);
      const id = String(++nativeSeq);
      const wait = new Promise(resolve => { nativeWait[id] = resolve; });
      window.LCAndroid[method](id, name, blob.type || 'application/octet-stream', b64, extra || '');
      return await wait;
    } catch (e) {
      toast('Dosya oluşturulamadı', 'bad');
      return false;
    }
  }
  /* Bilgisayarda "Farklı kaydet" penceresi (Edge ve Chrome) */
  const usePicker = () => typeof window.showSaveFilePicker === 'function' && !!(PC || (window.matchMedia && window.matchMedia('(pointer: fine)').matches));
  async function saveWithPicker(blob, name) {
    const ext = (name.match(/\.[a-z0-9]+$/i) || ['.dat'])[0].toLowerCase();
    const handle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: name, accept: { [blob.type || 'application/octet-stream']: [ext] } }] });
    const w = await handle.createWritable();
    await w.write(blob);
    await w.close();
    return true;
  }
  async function shareOrDownload(blob, name, title) {
    if (NATIVE) return nativeFile('saveFile', blob, name, title);
    if (usePicker()) {
      try { return await saveWithPicker(blob, name); } catch (e) { if (e && e.name === 'AbortError') return false; }
    }
    try {
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title });
        return true;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return false;
    }
    try {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      return true;
    } catch (e) {
      toast('Dosya oluşturulamadı', 'bad');
      return false;
    }
  }

  /* Fiş fotoğrafları yedeğe base64 olarak girer: telefon değişince fişler de gelir */
  async function receiptsForBackup() {
    const map = {};
    let count = 0;
    for (const e of state.data.expenses) {
      if (!e.receipt) continue;
      const blob = await photoGet(e.id);
      if (!blob) continue;
      try { map[e.id] = { type: blob.type || 'image/jpeg', b64: await blobToBase64(blob) }; count++; } catch (x) { /* bu fiş atlanır */ }
    }
    return { map, count };
  }
  function b64ToBlob(b64, type) {
    const bin = atob(b64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: type || 'image/jpeg' });
  }
  async function restoreReceipts(map, data) {
    const ids = new Set(data.expenses.filter(e => e.receipt).map(e => e.id));
    let n = 0;
    try { await photoOp('readwrite', st => st.clear()); } catch (e) { /* depo yok */ }
    for (const id of Object.keys(map)) {
      const r = map[id];
      if (!ids.has(id) || !r || typeof r.b64 !== 'string') continue;
      try { await photoPut(id, b64ToBlob(r.b64, r.type)); n++; } catch (e) { /* bu fiş atlanır */ }
    }
    return n;
  }
  async function doBackup() {
    const snapshot = Object.assign({}, state.data, { exportedAt: new Date().toISOString() });
    const rc = await receiptsForBackup();
    if (rc.count) snapshot.receipts = rc.map;
    const blob = new Blob([JSON.stringify(snapshot, null, 1)], { type: 'application/json' });
    const ok = await shareOrDownload(blob, `LifeCalculator-yedek-${state.today}.json`, 'Life Calculator yedeği');
    if (!ok) return;
    state.data.settings.lastBackupAt = new Date().toISOString();
    persist();
    render();
    toast(rc.count ? `Yedek hazır · ${rc.count} fiş fotoğrafı dahil` : 'Yedek hazır');
  }
  function startRestore() { const input = $('#restore-file'); if (!input) return; input.value = ''; input.click(); }
  async function handleRestoreFile(file) {
    try {
      const raw = JSON.parse(await file.text());
      if (!raw || raw.app !== 'duzenim') throw new Error('not a backup');
      const clean = fromRaw(raw);
      const rmap = raw.receipts && typeof raw.receipts === 'object' ? raw.receipts : null;
      const rcount = rmap ? Object.keys(rmap).length : 0;
      const ok = await askConfirm({
        title: 'Yedek geri yüklensin mi?',
        text: `${rcount ? `${rcount} fiş fotoğrafı, ` : ''}${clean.expenses.length} harcama, ${clean.incomes.length} gelir, ${clean.foods.length} yemek, ${clean.courses.length} ders, ${clean.workouts.length} antrenman, ${clean.todos.length} iş ve diğer kayıtlar bulundu. Şu anki veriler bu yedekle değiştirilecek.`,
        ok: 'Geri yükle', danger: true,
      });
      if (!ok) return;
      state.data = clean;
      state.shownKasa = null;
      persist();
      const back = rmap ? await restoreReceipts(rmap, clean) : 0;
      applyTheme();
      render();
      toast(back ? `Yedek geri yüklendi · ${back} fiş fotoğrafı` : 'Yedek geri yüklendi');
    } catch (e) {
      toast('Bu dosya bir Life Calculator yedeği değil', 'bad');
    }
  }
  function exportPeriod(start) {
    const res = C.compute(state.data, state.today);
    if (!res.map[start]) return;
    shareOrDownload(new Blob([X.buildXlsx(C.periodSheets(res, start))], { type: X.MIME }), `LifeCalculator-kasa-${start}.xlsx`, `Life Calculator ${C.periodLabel(start)}`);
  }
  function exportAll() {
    const res = C.compute(state.data, state.today);
    const sheets = C.allSheets(res);
    if (state.data.debts.length) sheets.push(PA.debtSheet(state.data, currentRates(), state.today));
    shareOrDownload(new Blob([X.buildXlsx(sheets)], { type: X.MIME }), `LifeCalculator-tum-veriler-${state.today}.xlsx`, 'Life Calculator tüm veriler');
  }
  function exportCalories() {
    const rg = calRange();
    const sheets = K.calorieSheets(state.data, rg.start, rg.end, state.today, rg.label);
    shareOrDownload(new Blob([X.buildXlsx(sheets)], { type: X.MIME }), `LifeCalculator-kalori-${rg.start}.xlsx`, `Life Calculator kalori ${rg.label}`);
  }

  async function wipeAll() {
    const v = await askInput({ title: 'Tüm veriler silinsin mi?', text: 'Bütün sekmelerdeki kayıtların ve ayarların silinir; geri alınamaz. Onaylamak için SİL yaz.', placeholder: 'SİL', ok: 'Sil', danger: true });
    if (v == null) return;
    const typed = v.trim().toLocaleUpperCase('tr-TR');
    if (typed !== 'SİL' && typed !== 'SIL') { toast('Silinmedi', 'warn'); return; }
    state.data = fromRaw(null);
    state.shownKasa = null;
    state.courseId = null;
    photoOp('readwrite', st => st.clear()).catch(() => {});   // fiş fotoğrafları da gider
    keepAwake(false);
    persist();
    applyTheme();
    render();
    toast('Tüm veriler silindi');
  }
