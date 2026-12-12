  /* ================= FOTOĞRAF: Gemini'ye fotoğraf, yemekten kalori, fişten harcama =================
     Fotoğraflar telefonda küçültülür; sohbettekiler IndexedDB'de (lc-asistan) durur, uygulama verisine
     ve eşitlemeye girmez. Kalori ve fiş okuma yapılandırılmış (JSON) cevapla yapılır. */
  function idbStore(dbName, store) {
    const open = () => new Promise((resolve, reject) => {
      if (!window.indexedDB) { reject(new Error('yok')); return; }
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const op = async (mode, fn) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = fn(tx.objectStore(store));
        tx.oncomplete = () => { db.close(); resolve(req && req.result); };
        tx.onerror = () => { db.close(); reject(tx.error); };
        tx.onabort = () => { db.close(); reject(tx.error); };
      });
    };
    return {
      put: (k, v) => op('readwrite', st => st.put(v, k)),
      get: k => op('readonly', st => st.get(k)).catch(() => null),
      del: k => op('readwrite', st => st.delete(k)).catch(() => null),
      keys: () => op('readonly', st => st.getAllKeys()).catch(() => []),
      clear: () => op('readwrite', st => st.clear()).catch(() => null),
    };
  }
  const AI_IMGS = idbStore('lc-asistan', 'img');
  const imgUrls = new Map();   // fotoğraf kimliği → ekranda gösterilen adres
  const imgB64 = new Map();    // fotoğraf kimliği → Gemini'ye giden base64 (tekrar tekrar çevirmemek için)
  const AI_MAX_IMGS = 4;

  const blobToB64 = blob => new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] || '');
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
  async function blobPart(blob, id) {
    let data = id ? imgB64.get(id) : null;
    if (!data) { data = await blobToB64(blob); if (id) imgB64.set(id, data); }
    return { inlineData: { mimeType: blob.type || 'image/jpeg', data } };
  }
  async function imgPart(id) {
    if (imgB64.has(id)) return { inlineData: { mimeType: 'image/jpeg', data: imgB64.get(id) } };
    const blob = await AI_IMGS.get(id);
    return blob ? blobPart(blob, id) : null;
  }
  /* Sohbetteki <img data-img> yer tutucularına IndexedDB'deki fotoğrafı yerleştirir */
  async function hydrateImgs(root) {
    const els = (root || document).querySelectorAll('img[data-img]:not([src])');
    for (const el of els) {
      const id = el.dataset.img;
      let url = imgUrls.get(id);
      if (!url) {
        const blob = await AI_IMGS.get(id);
        if (!blob) { el.closest('.ai-img') && el.closest('.ai-img').classList.add('gone'); continue; }
        url = URL.createObjectURL(blob);
        imgUrls.set(id, url);
      }
      el.src = url;
    }
  }
  function forgetImgs() {
    imgUrls.forEach(u => URL.revokeObjectURL(u));
    imgUrls.clear();
    imgB64.clear();
  }
  /* Sohbetten düşen mesajların fotoğraflarını siler */
  async function imgGc(msgs) {
    const used = new Set();
    msgs.forEach(m => (m.imgs || []).forEach(id => used.add(id)));
    const keys = await AI_IMGS.keys();
    for (const k of keys) if (!used.has(k)) { await AI_IMGS.del(k); imgB64.delete(k); }
  }

  /* ---------- Yapılandırılmış cevap (JSON) ---------- */
  function parseJsonLoose(text) {
    let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '');
    const a = s.indexOf('{');
    const b = s.lastIndexOf('}');
    if (a < 0 || b <= a) return null;
    s = s.slice(a, b + 1);
    try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : null; } catch (e) { return null; }
  }
  /* Önce şemalı JSON, olmazsa şemasız JSON, o da olmazsa düz cevaptan JSON okumayı dener; hak dolunca sıradaki modele geçer */
  async function gemJson(cfg, parts, schema, system, signal) {
    const configs = [
      { responseFormat: { text: { mimeType: 'application/json', schema } }, thinkingConfig: { thinkingLevel: 'low' } },
      { responseMimeType: 'application/json' },
      null,
    ];
    let lastErr = null;
    for (const model of aiModels(cfg, 'flash')) {
      for (const gc of configs) {
        const body = { systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts }] };
        if (gc) body.generationConfig = gc;
        try {
          const res = await fetch(`${GEM}/models/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key }, body: JSON.stringify(body), signal,
          });
          const txt = await res.text();
          if (!res.ok) throw gemError(res.status, txt);
          let j = {};
          try { j = JSON.parse(txt); } catch (e) { /* boş */ }
          const c = (j.candidates || [])[0];
          const text = ((c && c.content && c.content.parts) || []).filter(p => typeof p.text === 'string' && !p.thought).map(p => p.text).join('');
          if (!text) {
            if ((j.promptFeedback && j.promptFeedback.blockReason) || (c && /SAFETY|PROHIBITED|BLOCKLIST/.test(c.finishReason || ''))) throw { kind: 'blocked', msg: 'Gemini bu fotoğrafa güvenlik nedeniyle cevap vermedi.' };
            throw { kind: 'empty', msg: 'Gemini boş cevap verdi; tekrar dene.' };
          }
          const data = parseJsonLoose(text);
          if (data) return { data, model };
          lastErr = { kind: 'parse', msg: 'Gemini\'nin cevabı okunamadı; tekrar dene.' };
        } catch (e) {
          lastErr = e;
          if (e && e.name === 'AbortError') throw e;
          if (e && (e.kind === 'config' || e.kind === 'empty')) continue;                   // aynı modelde daha basit ayarla dene
          if (e && (e.kind === 'quota' || e.kind === 'model' || e.kind === 'busy')) break;   // sıradaki model
          throw e;
        }
      }
    }
    throw lastErr || { msg: 'Gemini cevap vermedi.' };
  }

  /* ---------- Yemekten kalori, fişten harcama ---------- */
  const catHint = () => C.ACTIVE_CATS.map(c => `${c.id} = ${c.name}`).join('; ');
  const VISION = {
    kcal: {
      label: 'Kaloriyi hesapla',
      system: 'Sen bir beslenme uzmanısın. Fotoğraftaki yemekleri tanıyıp porsiyonu ve besin değerlerini tahmin edersin. Türk mutfağını iyi bilirsin. Yalnız istenen JSON\'u döndür; yazılar Türkçe olsun.',
      prompt: extra => 'Fotoğraftaki her yemeği ve içeceği ayrı ayrı yaz: adı, tahmini porsiyon (ör. "1 kase", "200 g"), kalori (kcal) ve protein, karbonhidrat, yağ (gram). '
        + 'Emin olmadığın yerde makul ortalama kullan. total_kcal kalemlerin toplamı olsun. confidence: tahmine güvenin (high, medium, low). '
        + 'note: tek cümlelik kısa bir not (ör. yağ miktarı belirsiz). Fotoğrafta yemek yoksa is_food=false yap ve items boş kalsın.'
        + (extra ? `\nKullanıcının notu: ${extra}` : '')
        + '\nŞu biçimde JSON döndür: {"is_food":true,"items":[{"name":"","portion":"","kcal":0,"protein":0,"carb":0,"fat":0}],"total_kcal":0,"confidence":"medium","note":""}',
      schema: () => ({
        type: 'object',
        properties: {
          is_food: { type: 'boolean' },
          items: { type: 'array', maxItems: 12, items: { type: 'object', properties: {
            name: { type: 'string' }, portion: { type: 'string' }, kcal: { type: 'integer' },
            protein: { type: 'number' }, carb: { type: 'number' }, fat: { type: 'number' },
          }, required: ['name', 'kcal'] } },
          total_kcal: { type: 'integer' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
          note: { type: 'string' },
        },
        required: ['is_food', 'items', 'total_kcal'],
      }),
    },
    fis: {
      label: 'Fişi oku',
      system: 'Sen Türkiye\'deki market, akaryakıt, restoran ve fatura fişlerini okuyan bir yardımcısın. Yalnız istenen JSON\'u döndür; yazılar Türkçe olsun.',
      prompt: extra => `Fotoğraftaki fişten şunları oku: mağaza ya da firma adı (store), tarih (date, YYYY-AA-GG; okunmuyorsa boş bırak), ödenen genel toplam TL olarak (total, sayı; "1.234,56" → 1234.56). `
        + `category için şu kalemlerden en uygun kimliği seç: ${catHint()}. items: en fazla 8 kalem adı ve tutarı. note: okunmayan bir şey varsa kısa not. `
        + 'Fotoğraf bir fiş ya da fatura değilse is_receipt=false yap.'
        + (extra ? `\nKullanıcının notu: ${extra}` : '')
        + '\nŞu biçimde JSON döndür: {"is_receipt":true,"store":"","date":"","total":0,"category":"","items":[{"name":"","amount":0}],"note":""}',
      schema: () => ({
        type: 'object',
        properties: {
          is_receipt: { type: 'boolean' },
          store: { type: 'string' },
          date: { type: 'string' },
          total: { type: 'number' },
          category: { type: 'string', enum: C.ACTIVE_CATS.map(c => c.id) },
          items: { type: 'array', maxItems: 8, items: { type: 'object', properties: { name: { type: 'string' }, amount: { type: 'number' } }, required: ['name'] } },
          note: { type: 'string' },
        },
        required: ['is_receipt', 'total'],
      }),
    },
  };
  const clip = (s, n) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, n);
  const num1 = v => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1000 ? Math.round(n * 10) / 10 : null; };
  function normKcal(d) {
    const items = (Array.isArray(d.items) ? d.items : []).map(x => ({
      name: clip(x && x.name, 40), portion: clip(x && x.portion, 30),
      kcal: Number.isFinite(Number(x && x.kcal)) ? Math.max(0, Math.min(5000, Math.round(Number(x.kcal)))) : null,
      protein: num1(x && x.protein), carb: num1(x && x.carb), fat: num1(x && x.fat),
    })).filter(x => x.name && x.kcal !== null).slice(0, 12);
    const sum = items.reduce((s, x) => s + x.kcal, 0);
    const t = Math.round(Number(d.total_kcal));
    const total = items.length ? sum : (Number.isFinite(t) ? Math.max(0, Math.min(10000, t)) : 0);
    const mac = k => (items.some(x => x[k] !== null) ? Math.round(items.reduce((s, x) => s + (x[k] || 0), 0) * 10) / 10 : null);
    return {
      isFood: d.is_food !== false && total > 0, items, total,
      protein: mac('protein'), carb: mac('carb'), fat: mac('fat'),
      confidence: ['high', 'medium', 'low'].includes(d.confidence) ? d.confidence : 'medium',
      note: clip(d.note, 200),
    };
  }
  function normFis(d) {
    const tl = Number(d.total);
    const amount = Number.isFinite(tl) && tl > 0 && tl < 10000000 ? Math.round(tl * 100) : null;
    let date = typeof d.date === 'string' ? d.date.trim() : '';
    const dt = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T12:00:00`) : null;
    const yearAgo = new Date(Date.now() - 400 * 86400000);
    if (!dt || Number.isNaN(dt.getTime()) || date > state.today || dt < yearAgo) date = '';
    const store = clip(d.store, 60);
    const open = id => id && C.CAT[id] && !C.CAT[id].deleted;
    const cat = open(d.category) ? d.category : (open(PL.guessCat(store)) ? PL.guessCat(store) : null);
    const items = (Array.isArray(d.items) ? d.items : []).map(x => {
      const a = Number(x && x.amount);
      return { name: clip(x && x.name, 40), amount: Number.isFinite(a) && a > 0 && a < 10000000 ? Math.round(a * 100) : null };
    }).filter(x => x.name).slice(0, 8);
    return { isReceipt: d.is_receipt !== false && amount !== null, store, date, amount, cat, items, note: clip(d.note, 200) };
  }
  const CONF = { high: 'Güvenli tahmin', medium: 'Ortalama tahmin', low: 'Kaba tahmin' };
  const fmtG = v => (v === null ? '—' : `${String(v).replace('.', ',')} g`);
  function kcalSummary(d) {
    if (!d.isFood) return `Fotoğrafta yemek görmedim.${d.note ? ` ${d.note}` : ''}`;
    return `Tahmini kalori (${CONF[d.confidence].toLowerCase()}): ${d.items.map(x => `${x.name}${x.portion ? ` (${x.portion})` : ''} ${x.kcal} kcal`).join(', ')}. `
      + `Toplam ${K.fmtNum(d.total)} kcal; protein ${fmtG(d.protein)}, karbonhidrat ${fmtG(d.carb)}, yağ ${fmtG(d.fat)}.${d.note ? ` ${d.note}` : ''}`;
  }
  function fisSummary(d) {
    if (!d.isReceipt) return `Fotoğrafta okunabilir bir fiş görmedim.${d.note ? ` ${d.note}` : ''}`;
    return `Fiş: ${d.store || 'mağaza okunamadı'}, ${d.date ? K.fmtDayFull(d.date) : 'tarih okunamadı'}, toplam ${C.fmtMoney(d.amount)}${d.cat ? `, kalem: ${C.CAT[d.cat].name}` : ''}.${d.note ? ` ${d.note}` : ''}`;
  }
  function kcalCardHtml(d, btns) {
    if (!d.isFood) return `<div class="ai-card-head">${icon('flame', 18)}<b>Yemek görünmüyor</b></div><p class="hint">Bu fotoğrafta yemek göremedim.${d.note ? ` ${esc(d.note)}` : ''}</p>`;
    return `<div class="ai-card-head">${icon('flame', 18)}<b>Tahmini kalori</b><span class="ai-conf c-${d.confidence}">${CONF[d.confidence]}</span></div>
      <div class="ai-total"><b>${K.fmtNum(d.total)}</b><span>kcal</span></div>
      <div class="ai-rows">${d.items.map(x => `<div class="ai-row"><span>${esc(x.name)}${x.portion ? `<small>${esc(x.portion)}</small>` : ''}</span><b>${K.fmtNum(x.kcal)} kcal</b></div>`).join('')}</div>
      <div class="ai-macros"><span>Protein<b>${fmtG(d.protein)}</b></span><span>Karb.<b>${fmtG(d.carb)}</b></span><span>Yağ<b>${fmtG(d.fat)}</b></span></div>
      ${d.note ? `<p class="hint">${esc(d.note)}</p>` : ''}${btns || ''}`;
  }
  function fisCardHtml(d, btns) {
    if (!d.isReceipt) return `<div class="ai-card-head">${icon('receipt', 18)}<b>Fiş okunamadı</b></div><p class="hint">Bu fotoğrafta okunabilir bir fiş göremedim.${d.note ? ` ${esc(d.note)}` : ''}</p>`;
    const cat = d.cat ? C.CAT[d.cat] : null;
    return `<div class="ai-card-head">${icon('receipt', 18)}<b>Fiş</b></div>
      <div class="ai-total"><b>${C.fmtMoney(d.amount)}</b></div>
      <div class="ai-rows">
        <div class="ai-row"><span>Mağaza</span><b>${esc(d.store || '—')}</b></div>
        <div class="ai-row"><span>Tarih</span><b>${d.date ? esc(K.fmtDayFull(d.date)) : 'Okunamadı, bugün yazılır'}</b></div>
        <div class="ai-row"><span>Kalem</span><b>${cat ? esc(cat.name) : 'Sen seçeceksin'}</b></div>
      </div>
      ${d.items.length ? `<div class="ai-items">${d.items.map(x => `<span>${esc(x.name)}${x.amount ? ` · ${C.fmtMoney(x.amount)}` : ''}</span>`).join('')}</div>` : ''}
      ${d.note ? `<p class="hint">${esc(d.note)}</p>` : ''}${btns || ''}`;
  }
  const VISION_NORM = { kcal: normKcal, fis: normFis };
  const VISION_SUM = { kcal: kcalSummary, fis: fisSummary };
  async function runVision(cfg, kind, blobsOrIds, extra, signal) {
    const parts = [];
    for (const x of blobsOrIds) {
      const p = typeof x === 'string' ? await imgPart(x) : await blobPart(x);
      if (p) parts.push(p);
    }
    if (!parts.length) throw { msg: 'Fotoğraf bulunamadı; yeniden ekle.' };
    parts.push({ text: VISION[kind].prompt(clip(extra, 300)) });
    const r = await gemJson(cfg, parts, VISION[kind].schema(), VISION[kind].system, signal);
    return VISION_NORM[kind](r.data);
  }
  /* Kartlardaki "ekle" düğmeleri: pencereler dolu açılır, kaydetmeyi kullanıcı onaylar */
  function addFoodFrom(d) {
    if (!d || !d.isFood) return;
    let desc = d.items.map(x => x.name).join(', ');
    if (desc.length > 80) desc = `${desc.slice(0, 78).replace(/[,\s]+\S*$/, '')}…`;
    openFoodSheet(null, { desc, kcal: d.total, protein: d.protein, carb: d.carb, fat: d.fat });
  }
  async function addExpenseFrom(d, imgId) {
    if (!d || !d.isReceipt) return;
    const photo = imgId ? await AI_IMGS.get(imgId) : null;
    openExpenseSheet(null, d.cat, { amount: d.amount, note: d.store, date: d.date || state.today, photo });
  }

  /* ---------- Kalori sekmesi: fotoğraftan kalori ---------- */
  async function kalPhotoRun(file) {
    const cfg = aiCfg();
    if (!cfg || !file) return;
    const blob = await shrinkPhoto(file);
    const sh = { kind: 'kal-photo', blob, photoUrl: URL.createObjectURL(blob), result: null };
    state.sheet = sh;
    openSheet(sheetHead('Fotoğraftan kalori')
      + `<div class="kp-photo"><img src="${sh.photoUrl}" alt="Yemek fotoğrafı"></div><div id="kp-out" aria-live="polite"></div>`);
    kalPhotoAsk(sh, cfg);
  }
  async function kalPhotoAsk(sh, cfg) {
    const out = $('#kp-out');
    if (!out) return;
    out.innerHTML = '<div class="kp-wait"><span class="ai-typing"><i></i><i></i><i></i></span>Gemini tabağa bakıyor…</div>';
    try {
      const d = await runVision(cfg, 'kcal', [sh.blob], '');
      bumpCount();
      if (state.sheet !== sh) return;
      sh.result = d;
      $('#kp-out').innerHTML = `<div class="ai-card">${kcalCardHtml(d)}</div>`
        + (d.isFood ? `<button class="btn primary block" data-action="kp-add">${icon('plus', 18)} Kaloriye ekle</button>` : '')
        + `<button class="btn block" data-action="kp-again">${icon('camera', 18)} Başka fotoğraf</button>`;
    } catch (e) {
      if (state.sheet !== sh) return;
      $('#kp-out').innerHTML = `<p class="err">${esc((e && e.msg) || 'Bağlantı kurulamadı; internetini kontrol edip tekrar dene.')}</p>
        <button class="btn block" data-action="kp-retry">Tekrar dene</button>`;
    }
  }

  /* ---------- Ders ve başka yerlerden Asistan'a soru ---------- */
  function askAssistant(prompt) {
    if (!aiCfg()) { openChatGPT(prompt); return; }   // Gemini bağlı değilse eski yol: ChatGPT
    closeSheet();
    go('asistan', { after: () => {
      if (aiCtl) { const i = $('#ai-in'); if (i) { i.value = prompt; aiGrow(i); } toast('Asistan cevap yazıyor; bitince gönder'); return; }
      aiSend(prompt);
    } });
  }

  function copyText(text) {
    const done = () => toast('Kopyalandı');
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:-1000px;opacity:0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { toast('Kopyalanamadı', 'warn'); }
      ta.remove();
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback);
      else fallback();
    } catch (e) { fallback(); }
  }

  Object.assign(ACT, {
    'kal-photo': () => { const i = $('#kal-photo'); if (i) { i.value = ''; i.click(); } },
    'kp-add': () => { const sh = state.sheet; if (!sh || !sh.result) return; if (sh.photoUrl) URL.revokeObjectURL(sh.photoUrl); sh.photoUrl = null; addFoodFrom(sh.result); },
    'kp-again': () => { closeSheet(); const i = $('#kal-photo'); if (i) { i.value = ''; i.click(); } },
    'kp-retry': () => { const sh = state.sheet; const cfg = aiCfg(); if (sh && sh.kind === 'kal-photo' && cfg) kalPhotoAsk(sh, cfg); },
  });
  Object.assign(CHANGE, {
    'kal-photo': el => { const f = el.files && el.files[0]; if (f) kalPhotoRun(f); },
  });
