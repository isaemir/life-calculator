  /* ================= ASİSTAN: Gemini ile uygulamanın içinde sohbet (ücretsiz anahtar) =================
     Anahtar ve model ayarı yalnız bu cihazda (localStorage); sohbetler bu cihazın büyük deposunda (IndexedDB),
     eşitlemeye girmez. Her mesajda sistem talimatıyla birlikte verilerin güncel özeti gönderilir (kapatılabilir).
     Telefonda sohbet tam ekran açılır; bilgisayarda "Tam ekran" kenar çubuğunu gizler.
     Asistan bir kayıt önerebilir (kayit_oner aracı); kayıt kullanıcı "Kaydet" deyince eklenir. */
  const AI_CFG = 'lc.ai.v1';
  const AI_CHAT = 'lc.ai.chat.v1';       // 5.3'teki tek sohbet (taşınır)
  const AI_COUNT = 'lc.ai.count.v1';
  const AI_INDEX = 'ai.chats';           // büyük depoda sohbet listesi
  const aiChatKey = id => `ai.chat.${id}`;
  const GEM = 'https://generativelanguage.googleapis.com/v1beta';
  const GEM_PREFER = ['gemini-3.8-flash', 'gemini-3.7-flash', 'gemini-3.5-flash', 'gemini-3-flash', 'gemini-2.5-flash'];
  const AI_KEEP = 60;      // bir sohbette saklanan en fazla mesaj
  const AI_HISTORY = 16;   // her istekte gönderilen son mesajlar
  const AI_MAX_CHATS = 30; // geçmişte tutulan en fazla sohbet
  let aiCtl = null;        // yanıt gelirken durdurma denetimi
  let aiPartial = '';      // gelmekte olan yanıtın şimdiye kadarki metni
  let aiGen = 0;           // sohbet değişince artar; yarıda kalan yanıt başka sohbete yazılmaz
  let aiAttach = [];       // gönderilmeyi bekleyen fotoğraflar: { id, blob, url }
  const ai = { list: [], cur: null, chat: { msgs: [] }, loaded: false, loading: null, saving: Promise.resolve() };

  const lsGet = (k, def) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? def : v; } catch (e) { return def; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* önizleme */ } };
  function aiCfg() { const c = lsGet(AI_CFG, null); return c && typeof c.key === 'string' && c.key && Array.isArray(c.models) && c.models.length ? c : null; }
  function aiCountToday() { const c = lsGet(AI_COUNT, null); return c && c.day === state.today ? c.n : 0; }
  function bumpCount() { lsSet(AI_COUNT, { day: state.today, n: aiCountToday() + 1 }); }
  const countText = () => { const n = aiCountToday(); return n ? `Bugün ${n} mesaj` : 'Bugün henüz mesaj yok'; };

  /* ---------- Sohbetler: büyük depoda liste ve her sohbet ayrı; ekranda yalnız açık olan ---------- */
  const aiUseIdb = () => depo.idb && !state.memoryOnly;
  function aiTitleOf(msgs) {
    const m = msgs.find(x => x.r === 'u' && (x.t || (x.imgs && x.imgs.length)));
    if (!m) return 'Yeni sohbet';
    const t = String(m.t || '').replace(/\s+/g, ' ').trim();
    return t ? (t.length > 48 ? `${t.slice(0, 46).replace(/\s+\S*$/, '')}…` : t) : 'Fotoğraf';
  }
  async function aiLoad() {
    if (ai.loaded) return;
    if (ai.loading) return ai.loading;
    ai.loading = (async () => {
      let list = [];
      let cur = null;
      let chat = null;
      const old = lsGet(AI_CHAT, null);
      if (aiUseIdb()) {
        try {
          const idx = await depoTx('readonly', st => st.get(AI_INDEX));
          list = idx && Array.isArray(idx.list) ? idx.list.filter(x => x && typeof x.id === 'string') : [];
          cur = idx && typeof idx.cur === 'string' ? idx.cur : null;
          if (cur) {
            const c = await depoTx('readonly', st => st.get(aiChatKey(cur)));
            chat = c && Array.isArray(c.msgs) ? { msgs: c.msgs } : null;
          }
          if (old && Array.isArray(old.msgs) && old.msgs.length) {   // 5.3'ten kalan sohbet geçmişe girer
            const id = `c${C.newId()}`;
            const at = (old.msgs[old.msgs.length - 1] && old.msgs[old.msgs.length - 1].at) || Date.now();
            list = [{ id, title: aiTitleOf(old.msgs), at, n: old.msgs.length }].concat(list);
            await depoTx('readwrite', st => { st.put({ msgs: old.msgs }, aiChatKey(id)); st.put({ list, cur: id }, AI_INDEX); });
            try { localStorage.removeItem(AI_CHAT); } catch (e) { /* yok */ }
            cur = id;
            chat = { msgs: old.msgs };
          }
        } catch (e) {
          chat = old && Array.isArray(old.msgs) ? { msgs: old.msgs } : null;   // depo okunamadı: eski yer
        }
      } else {
        chat = old && Array.isArray(old.msgs) ? { msgs: old.msgs } : null;
      }
      ai.list = list;
      ai.cur = chat ? cur : null;
      ai.chat = chat || { msgs: [] };
      ai.loaded = true;
      if (state.tab === 'asistan' && !state.sheet) aiRefresh();
    })();
    return ai.loading;
  }
  function aiChat() { return ai.chat; }
  /* Açık sohbeti kaydeder; çok uzarsa eski mesajları (ve fotoğraflarını) bırakır */
  function saveChat(c) {
    if (c.msgs.length > AI_KEEP) {
      const drop = c.msgs.slice(0, c.msgs.length - AI_KEEP);
      c.msgs = c.msgs.slice(-AI_KEEP);
      aiDropImgs(drop);
    }
    ai.chat = c;
    if (!c.msgs.length) return;
    if (!aiUseIdb()) { lsSet(AI_CHAT, { msgs: c.msgs }); return; }
    if (!ai.cur) ai.cur = `c${C.newId()}`;
    const id = ai.cur;
    const last = c.msgs[c.msgs.length - 1];
    const entry = { id, title: aiTitleOf(c.msgs), at: (last && last.at) || Date.now(), n: c.msgs.length };
    ai.list = [entry].concat(ai.list.filter(x => x.id !== id));
    const gone = ai.list.slice(AI_MAX_CHATS);
    ai.list = ai.list.slice(0, AI_MAX_CHATS);
    const msgs = c.msgs.slice();
    const list = ai.list.slice();
    ai.saving = ai.saving.then(() => depoTx('readwrite', st => {
      st.put({ msgs }, aiChatKey(id));
      st.put({ list, cur: id }, AI_INDEX);
      for (const g of gone) st.delete(aiChatKey(g.id));
    })).catch(() => lsSet(AI_CHAT, { msgs }));
    if (gone.length) gone.forEach(g => aiForgetChat(g.id));
  }
  function aiDropImgs(msgs) {
    for (const m of msgs) for (const id of m.imgs || []) { AI_IMGS.del(id); imgB64.delete(id); const u = imgUrls.get(id); if (u) { URL.revokeObjectURL(u); imgUrls.delete(id); } }
  }
  /* Silinen sohbetin fotoğrafları da gider (mesajlar depodan okunur) */
  async function aiForgetChat(id) {
    try {
      const c = await depoTx('readonly', st => st.get(aiChatKey(id)));
      if (c && Array.isArray(c.msgs)) aiDropImgs(c.msgs);
    } catch (e) { /* okunamadı */ }
  }
  function aiIndexSave() {
    if (!aiUseIdb()) return;
    const list = ai.list.slice();
    const cur = ai.cur;
    ai.saving = ai.saving.then(() => depoTx('readwrite', st => st.put({ list, cur }, AI_INDEX))).catch(() => {});
  }
  async function aiOpenChat(id) {
    if (id === ai.cur) return;
    aiStop();
    let c = null;
    try { c = await depoTx('readonly', st => st.get(aiChatKey(id))); } catch (e) { c = null; }
    if (!c || !Array.isArray(c.msgs)) { toast('Sohbet açılamadı', 'warn'); return; }
    ai.cur = id;
    ai.chat = { msgs: c.msgs };
    aiIndexSave();
  }
  function aiStop() {
    aiGen += 1;
    if (aiCtl) aiCtl.abort();
    aiCtl = null;
    aiPartial = '';
  }

  /* ---------- Gemini ---------- */
  /* Ücretsiz günlük hak ABD Pasifik saatiyle gece yarısı yenilenir; bunu cihazın saatine çevirir */
  function quotaResetAt() {
    try {
      const now = Date.now();
      const p = {};
      new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })
        .formatToParts(new Date(now)).forEach(x => { p[x.type] = x.value; });
      const mins = 24 * 60 - ((+p.hour % 24) * 60 + (+p.minute));
      return now + mins * 60000;
    } catch (e) { return Date.now() + 12 * 3600000; }
  }
  function quotaReset() {
    const t = new Date(quotaResetAt());
    return `${String(t.getHours()).padStart(2, '0')}.${String(t.getMinutes()).padStart(2, '0')}`;
  }
  function gemError(status, text) {
    let msg = '';
    let st = '';
    try {
      const j = JSON.parse(text);
      const e = Array.isArray(j) ? j[0] && j[0].error : j.error;
      msg = (e && e.message) || '';
      st = (e && e.status) || '';
    } catch (x) { msg = String(text || '').slice(0, 200); }
    const m = `${msg} ${text || ''}`.toLowerCase();
    if (status === 429 || st === 'RESOURCE_EXHAUSTED') {
      const zero = /limit:\s*0\b/.test(m);   // bu modelin ücretsiz hakkı hiç yok (ör. Pro)
      const daily = zero || /per ?day|perday|per_day|daily/.test(m);
      const at = quotaReset();
      return { kind: 'quota', daily, zero, msg: zero ? 'Bu modelin bu anahtarda ücretsiz hakkı yok.' : daily ? `Bugünkü ücretsiz mesaj hakkın doldu. Yeni hak ${at ? `saat ${at} sularında` : 'yarın'} açılır.` : 'Çok hızlı mesaj gönderildi; bir dakika bekleyip tekrar dene.' };
    }
    if (m.includes('api key not valid') || m.includes('api_key_invalid') || m.includes('api key expired') || status === 401) return { kind: 'key', msg: 'Anahtar geçersiz görünüyor. Asistan ayarlarından anahtarı yeniden yapıştır.' };
    if (m.includes('location') && m.includes('not supported')) return { kind: 'region', msg: 'Gemini bulunduğun yerden kullanılamıyor görünüyor. VPN açıksa kapatıp tekrar dene.' };
    if (status === 403) return { kind: 'key', msg: 'Bu anahtarın Gemini kullanma izni yok. AI Studio\'dan yeni bir anahtar oluşturup yapıştır.' };
    if (status === 404) return { kind: 'model', msg: 'Gemini modeli bulunamadı.' };
    if (status === 400 && /(thinking|unknown name|response_?format|response_?mime|schema|invalid json payload|function_?declarations|tools?\b)/.test(m)) return { kind: 'config', msg };
    if (status >= 500) return { kind: 'busy', msg: 'Gemini şu an yoğun; biraz sonra tekrar dene.' };
    return { kind: 'other', msg: msg ? `Gemini cevap vermedi: ${msg.slice(0, 160)}` : `Gemini cevap vermedi (${status}).` };
  }
  /* Anahtarı dener; bu anahtarla kullanılabilen hızlı (Flash) ve güçlü (Pro) sohbet modellerini sırayla döndürür */
  async function gemModelList(key) {
    const res = await fetch(`${GEM}/models?pageSize=1000`, { headers: { 'x-goog-api-key': key } });
    const txt = await res.text();
    if (!res.ok) throw gemError(res.status, txt);
    let j = {};
    try { j = JSON.parse(txt); } catch (e) { /* boş */ }
    const names = (j.models || []).filter(x => (x.supportedGenerationMethods || []).includes('generateContent'))
      .map(x => String(x.name || '').replace(/^models\//, ''));
    const ver = n => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
    const byVer = (a, b) => ver(b) - ver(a) || a.length - b.length;
    const odd = /(lite|tts|image|live|audio|embed|thinking|nano|banana|computer|robotics|vision|deep-research)/;
    const flash = n => /flash/.test(n) && !odd.test(n);
    const list = GEM_PREFER.filter(n => names.includes(n));
    const rest = names.filter(n => flash(n) && !list.includes(n)).sort(byVer);
    const stable = rest.filter(n => !/(preview|exp)/.test(n));
    const lite = names.filter(n => /flash-lite(-latest)?$/.test(n)).sort(byVer);
    for (const n of [...stable, ...rest, ...lite]) if (!list.includes(n)) list.push(n);
    const pros = names.filter(n => /^gemini-[\d.]+-pro/.test(n) && !odd.test(n)).sort(byVer);
    const pro = pros.filter(n => !/(preview|exp)/.test(n)).concat(pros.filter(n => /(preview|exp)/.test(n)));
    return { flash: list.slice(0, 4), pro: pro.slice(0, 2) };
  }
  async function gemModels(key) { return (await gemModelList(key)).flash; }
  /* Denenecek modeller: tercihe göre sıralı, hakkı olmayanlar ya da dolanlar atlanır (hepsi atlanırsa yine denenir) */
  function aiModels(cfg, pref) {
    const p = pref || cfg.pref || 'auto';
    const pro = Array.isArray(cfg.pro) ? cfg.pro : [];
    const list = p === 'pro' ? pro.concat(cfg.models) : p === 'auto' ? cfg.models.concat(pro) : cfg.models.slice();
    const skip = cfg.skip || {};
    const ok = m => { const s = skip[m]; return !s || (!s.zero && !(s.until > Date.now())); };
    const avail = list.filter(ok);
    return avail.length ? avail : list;
  }
  function aiMarkModel(model, err) {
    const c = aiCfg();
    if (!c) return;
    c.skip = c.skip || {};
    if (!err) { if (!c.skip[model]) return; delete c.skip[model]; }
    else if (err.zero) c.skip[model] = { zero: true };
    else if (err.daily) c.skip[model] = { until: quotaResetAt() };
    else return;
    lsSet(AI_CFG, c);
  }
  const AI_TOOL = () => ({
    name: 'kayit_oner',
    description: 'Kullanıcı bir harcama, gelir, borç/alacak ya da yapılacak işi uygulamaya kaydetmek istediğinde kaydı hazırlar. Kayıt, kullanıcı ekranda onaylayınca eklenir. Bilgi sorularında kullanma.',
    parameters: {
      type: 'object',
      properties: {
        tur: { type: 'string', enum: ['harcama', 'gelir', 'alacak', 'borc', 'yapilacak'], description: 'alacak: kullanıcı birine borç verdi / ondan alacaklı. borc: kullanıcı birinden borç aldı / ona borçlu.' },
        tutar: { type: 'number', description: 'Tutar, birim cinsinden (TL için lira, ör. 250.5)' },
        birim: { type: 'string', description: 'TRY ya da döviz/altın kodu: USD, EUR, GBP, XAU (gram altın), CEYREKALTIN, YARIMALTIN, TAMALTIN, CUMHURIYETALTINI…' },
        kisi: { type: 'string', description: 'Borç/alacakta karşıdaki kişinin adı' },
        aciklama: { type: 'string', description: 'Kısa açıklama ya da iş başlığı' },
        kalem: { type: 'string', enum: C.ACTIVE_CATS.map(c => c.id), description: `Harcama kalemi: ${C.ACTIVE_CATS.map(c => `${c.id} = ${c.name}`).join(', ')}` },
        gelir_turu: { type: 'string', enum: C.INCOME_TYPES.filter(t => !t.system).map(t => t.id), description: 'maas = maaş, alinan = birinden alınan para, kazanilan = ek kazanç' },
        tarih: { type: 'string', description: 'YYYY-AA-GG; söylenmezse bugün' },
        vade: { type: 'string', description: 'Borç/alacakta geri ödeme tarihi YYYY-AA-GG' },
        saat: { type: 'string', description: 'Yapılacak iş için SS:DD' },
        taksit: { type: 'integer', description: 'Borç/alacak taksitliyse taksit sayısı (2-120)' },
      },
      required: ['tur'],
    },
  });
  async function gemStream(key, model, body, onDelta, signal) {
    const res = await fetch(`${GEM}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal,
    });
    if (!res.ok) throw gemError(res.status, await res.text().catch(() => ''));
    let full = '';
    let blocked = '';
    const calls = [];
    const handle = raw => {
      const line = raw.trim();
      if (!line.startsWith('data:')) return;
      const js = line.slice(5).trim();
      if (!js || js === '[DONE]') return;
      let o;
      try { o = JSON.parse(js); } catch (e) { return; }
      if (o.error) throw gemError(o.error.code || 500, js);
      if (o.promptFeedback && o.promptFeedback.blockReason) blocked = o.promptFeedback.blockReason;
      const c = (o.candidates || [])[0];
      if (!c) return;
      for (const p of (c.content && c.content.parts) || []) {
        if (p.functionCall && p.functionCall.name) calls.push({ name: p.functionCall.name, args: p.functionCall.args || {} });
        else if (typeof p.text === 'string' && p.text && !p.thought) { full += p.text; onDelta(full); }
      }
      if (c.finishReason === 'SAFETY' || c.finishReason === 'PROHIBITED_CONTENT' || c.finishReason === 'BLOCKLIST') blocked = c.finishReason;
    };
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n')) >= 0) { handle(buf.slice(0, i)); buf = buf.slice(i + 1); }
      }
      buf += dec.decode();
      buf.split('\n').forEach(handle);
    } else {
      (await res.text()).split('\n').forEach(handle);
    }
    if (!full && !calls.length && blocked) throw { kind: 'blocked', msg: 'Gemini bu mesaja güvenlik nedeniyle cevap vermedi. Soruyu farklı yazmayı dene.' };
    if (!full && !calls.length) throw { kind: 'empty', msg: 'Gemini boş cevap verdi; tekrar dene.' };
    return { text: full, calls };
  }
  /* Ardışık aynı rolleri birleştirir (Gemini sırayla kullanıcı/model ister). Fotoğraflar yalnız son iki
     fotoğraflı mesajda gider; daha eskileri yer tutucu yazıyla anılır, böylece istek büyümez.
     Kayıt önerileri metin olarak anılır. */
  async function gemContents(msgs) {
    const withImg = [];
    for (let i = msgs.length - 1; i >= 0 && withImg.length < 2; i--) if (msgs[i].r === 'u' && msgs[i].imgs && msgs[i].imgs.length) withImg.push(i);
    const out = [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (m.r !== 'u' && m.r !== 'm') continue;
      const role = m.r === 'u' ? 'user' : 'model';
      const parts = [];
      if (m.r === 'u' && m.imgs && m.imgs.length) {
        if (withImg.includes(i)) for (const id of m.imgs) { const p = await imgPart(id); if (p) parts.push(p); }
        if (!parts.length) parts.push({ text: m.imgs.length > 1 ? `(Burada ${m.imgs.length} fotoğraf göndermiştim.)` : '(Burada bir fotoğraf göndermiştim.)' });
        if (!m.t) parts.push({ text: 'Bu fotoğrafa bakar mısın?' });
      }
      if (m.kind === 'kayit') parts.push({ text: `${m.t ? `${m.t}\n` : ''}[Kayıt önerisi hazırladım: ${kayitSummary(m.data || {})}${m.data && m.data.done ? ' (kullanıcı kaydetti)' : ''}]` });
      else if (m.t) parts.push({ text: m.t });
      if (!parts.length) continue;
      const last = out[out.length - 1];
      if (last && last.role === role) last.parts.push(...parts);
      else out.push({ role, parts });
    }
    while (out.length && out[0].role !== 'user') out.shift();
    return out;
  }
  async function gemSend(cfg, system, msgs, onDelta, signal) {
    const contents = await gemContents(msgs);
    let delivered = false;
    const delta = t => { delivered = true; onDelta(t); };
    let lastErr = null;
    const variants = [{ thinking: true, tools: true }, { thinking: false, tools: true }, { thinking: false, tools: false }];
    for (const model of aiModels(cfg)) {
      for (const v of variants) {
        const body = { systemInstruction: { parts: [{ text: system }] }, contents };
        if (v.thinking) body.generationConfig = { thinkingConfig: { thinkingLevel: 'low' } };
        if (v.tools) body.tools = [{ functionDeclarations: [AI_TOOL()] }];
        try {
          const r = await gemStream(cfg.key, model, body, delta, signal);
          aiMarkModel(model, null);
          return Object.assign(r, { model });
        } catch (e) {
          lastErr = e;
          if (delivered || (e && e.name === 'AbortError')) throw e;
          if (e && e.kind === 'config') continue;                          // bu modelde bu ayar yok: daha sade dene
          if (e && e.kind === 'quota') { aiMarkModel(model, e); break; }   // sıradaki model
          if (e && (e.kind === 'model' || e.kind === 'busy')) break;
          throw e;                                                         // anahtar, bağlantı, konum: diğer modeller de çözmez
        }
      }
    }
    if (lastErr && lastErr.kind === 'quota' && lastErr.zero) {
      const any = aiCfg();
      lastErr = { kind: 'quota', msg: any && any.pref === 'pro' ? 'Bu anahtarla modellerin hiçbirinin ücretsiz hakkı kalmadı.' : lastErr.msg };
    }
    throw lastErr;
  }

  /* ---------- Biçim: kısa markdown (kalın, italik, liste, başlık, tablo, bağlantı, kod) ---------- */
  function mdInline(raw) {
    const links = [];
    const src = String(raw).replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)]{1,500})\)/g, (all, t, u) => { links.push([t, u]); return `\u0000${links.length - 1}\u0000`; });
    return esc(src)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/__(.+?)__/g, '<b>$1</b>')
      .replace(/(^|[^*\w])\*(?!\s)([^*\n]+?)\*(?!\w)/g, '$1<i>$2</i>').replace(/(^|[^_\w])_(?!\s)([^_\n]+?)_(?!\w)/g, '$1<i>$2</i>')
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\u0000(\d+)\u0000/g, (all, n) => { const [t, u] = links[+n]; return `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`; });
  }
  function mdTable(rows) {
    const cells = r => r.replace(/^\s*\|/, '').replace(/\|\s*$/, '').split('|').map(c => c.trim());
    const head = cells(rows[0]);
    const body = rows.slice(/^\s*\|?\s*:?-{2,}/.test(rows[1] || '') ? 2 : 1).map(cells);
    return `<div class="md-table"><table><thead><tr>${head.map(c => `<th>${mdInline(c)}</th>`).join('')}</tr></thead>`
      + `<tbody>${body.map(r => `<tr>${head.map((h, i) => `<td>${mdInline(r[i] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function mdLite(text) {
    let out = '';
    let list = null;
    let inCode = false;
    let code = [];
    let table = [];
    const close = () => { if (list) { out += `</${list}>`; list = null; } };
    const flushTable = () => { if (table.length) { out += table.length > 1 ? mdTable(table) : `<p>${mdInline(table[0])}</p>`; table = []; } };
    for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
      if (raw.trim().startsWith('```')) {
        flushTable();
        if (inCode) { out += `<pre>${esc(code.join('\n'))}</pre>`; code = []; inCode = false; } else { close(); inCode = true; }
        continue;
      }
      if (inCode) { code.push(raw); continue; }
      const l = raw.trim();
      if (l.startsWith('|') && l.indexOf('|', 1) > 0) { close(); table.push(l); continue; }
      flushTable();
      let m;
      if ((m = l.match(/^[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out += '<ul>'; list = 'ul'; } out += `<li>${mdInline(m[1])}</li>`; continue; }
      if ((m = l.match(/^(\d+)[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out += '<ol>'; list = 'ol'; } out += `<li>${mdInline(m[2])}</li>`; continue; }
      close();
      if (!l) continue;
      if ((m = l.match(/^#{1,6}\s+(.*)/))) { out += `<p class="md-h">${mdInline(m[1])}</p>`; continue; }
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(l)) { out += '<hr>'; continue; }
      out += `<p>${mdInline(l)}</p>`;
    }
    flushTable();
    if (inCode) out += `<pre>${esc(code.join('\n'))}</pre>`;
    close();
    return out;
  }

  /* ---------- Ekran ---------- */
  /* Telefonda sohbet tam ekran; bilgisayarda isteğe bağlı "Tam ekran" (kenar çubuğu gizlenir) */
  const aiFullPhone = () => state.tab === 'asistan' && !!aiCfg() && !isWide();
  const aiWideOn = () => state.tab === 'asistan' && !!aiCfg() && isWide() && !!uiPrefs().aiWide;
  function aiLayout() {
    const full = aiFullPhone();
    document.body.classList.toggle('chat-full', full);
    document.body.classList.toggle('chat-wide', aiWideOn());
    if (full) aiViewport();
    else { document.documentElement.style.removeProperty('--vvh'); document.documentElement.style.removeProperty('--vvtop'); }
  }
  /* Klavye açılınca görünen alan küçülür: sohbet ona sığdırılır, yazı kutusu klavyenin üstünde kalır */
  function aiViewport() {
    const vv = window.visualViewport;
    if (!vv || !document.body.classList.contains('chat-full')) return;
    const box = $('#ai-msgs');
    const atEnd = box && box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
    document.documentElement.style.setProperty('--vvtop', `${Math.round(vv.offsetTop)}px`);
    if (atEnd) aiScroll(true);
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', aiViewport);
    window.visualViewport.addEventListener('scroll', aiViewport);
  }
  window.addEventListener('resize', () => { if (state.ready && state.tab === 'asistan') aiLayout(); });

  function renderAssistant() {
    const cfg = aiCfg();
    setTimeout(aiAfterRender, 0);
    if (!ai.loaded) aiLoad();
    return topbar('Asistan', cfg ? 'Gemini ile sohbet' : 'Gemini ile ücretsiz sohbet')
      + (cfg ? aiChatCard(cfg) : aiSetupCard());
  }
  function aiSetupCard(change) {
    const head = change ? '<p class="sub-head">Yeni anahtar</p>'
      : `<div class="ai-hero"><span class="ai-hero-ico">${icon('sparkle', 26)}</span><div><h2>Gemini'yi bağla</h2><p class="hint">Ücretsiz bir Google anahtarıyla Asistan bu sekmenin içinde sohbet eder. Bir kez yapman yeter.</p></div></div>`;
    return `<${change ? 'div' : 'section class="card ai-setup"'}>
      ${head}
      <ol class="ai-steps">
        <li><a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> adresini aç, Google hesabınla gir.</li>
        <li><b>Create API key</b> düğmesine bas (Türkçe görünüyorsa <b>API anahtarı oluştur</b>).</li>
        <li>Çıkan anahtarı (<b>AQ.</b> ya da <b>AIza</b> ile başlar) kopyalayıp aşağıya yapıştır.</li>
      </ol>
      <input id="ai-key" class="text-input" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="AQ. ya da AIza ile başlayan anahtar" aria-label="Gemini anahtarı">
      <p class="err" id="err-aikey"></p>
      <button class="btn primary block" id="ai-key-btn" data-action="ai-key-save">Bağlan</button>
      ${change ? '' : '<p class="hint ai-small">Ücretsizdir; günlük mesaj sınırı vardır. Anahtar yalnız bu cihazda saklanır, eşitlemeyle başka yere gitmez. Ücretsiz sürümde yazdıkların Google\'ın ürünlerini geliştirmek için kullanılabilir; çok özel bilgileri yazma.</p>'}
    </${change ? 'div' : 'section'}>`;
  }
  const imgsHtml = ids => `<div class="ai-imgs n${Math.min(ids.length, 4)}">${ids.map(id => `<button class="ai-img" data-action="ai-img" data-id="${esc(id)}" aria-label="Fotoğrafı büyüt"><img data-img="${esc(id)}" alt="Gönderilen fotoğraf"></button>`).join('')}</div>`;
  const copyBtn = i => `<div class="msg-tools"><button class="link-btn" data-action="ai-copy" data-i="${i}">${icon('copy', 14)} Kopyala</button></div>`;
  const MODEL_NAME = m => (/pro/.test(m) ? 'Pro' : /lite/.test(m) ? 'Flash-Lite' : 'Flash');
  function aiMsgHtml(m, i, last) {
    if (m.r === 'u') {
      const label = m.act ? `<span class="ai-act">${icon(m.act === 'kcal' ? 'flame' : 'receipt', 14)}${esc(VISION[m.act].label)}</span>` : '';
      const text = m.act ? String(m.t || '').replace(new RegExp(`^${VISION[m.act].label}:?\\s*`), '') : m.t;
      return `<div class="msg me"><div class="bubble">${m.imgs && m.imgs.length ? imgsHtml(m.imgs) : ''}${label}${text ? `<span class="ai-text">${esc(text).replace(/\n/g, '<br>')}</span>` : ''}</div></div>`;
    }
    if (m.r === 'e') return `<div class="msg err"><div class="bubble">${esc(m.t)}${last ? '<button class="link-btn" data-action="ai-retry">Tekrar dene</button>' : ''}</div></div>`;
    if (m.kind === 'kcal' || m.kind === 'fis') {
      const btn = m.kind === 'kcal'
        ? (m.data && m.data.isFood ? `<div class="ai-card-btns"><button class="btn primary small" data-action="ai-add-food" data-i="${i}">${icon('plus', 16)} Kaloriye ekle</button></div>` : '')
        : (m.data && m.data.isReceipt ? `<div class="ai-card-btns"><button class="btn primary small" data-action="ai-add-expense" data-i="${i}">${icon('plus', 16)} Harcama olarak ekle</button></div>` : '');
      return `<div class="msg bot"><div class="bubble ai-card">${m.kind === 'kcal' ? kcalCardHtml(m.data || {}, btn) : fisCardHtml(m.data || {}, btn)}</div></div>${copyBtn(i)}`;
    }
    if (m.kind === 'kayit') {
      return `<div class="msg bot">${m.t ? `<div class="bubble md">${mdLite(m.t)}</div>` : ''}</div><div class="msg bot"><div class="bubble ai-card ai-kayit">${kayitCardHtml(m.data || {}, i)}</div></div>`;
    }
    const cfg = aiCfg();
    const fell = m.model && cfg && cfg.pref === 'pro' && !/pro/.test(m.model) ? `<div class="msg-note">${esc(MODEL_NAME(m.model))} ile cevaplandı (Pro'nun hakkı yok ya da doldu)</div>` : '';
    return `<div class="msg bot"><div class="bubble md">${mdLite(m.t)}</div></div>${fell}${copyBtn(i)}`;
  }
  const aiPendingHtml = () => `<div class="msg bot" id="ai-pending"><div class="bubble md">${aiPartial ? mdLite(aiPartial) : '<span class="ai-typing" aria-label="Yazıyor"><i></i><i></i><i></i></span>'}</div></div>`;
  function aiDayLabel(at) {
    const day = C.todayStr(new Date(at));
    const diff = C.daysBetween(day, state.today);
    if (diff === 0) return 'Bugün';
    if (diff === 1) return 'Dün';
    return `${C.fmtDayLong(day)}${day.slice(0, 4) !== state.today.slice(0, 4) ? ` ${day.slice(0, 4)}` : ''}`;
  }
  function aiMsgsHtml() {
    const msgs = aiChat().msgs;
    if (!ai.loaded) return '<p class="hint center ai-wait">Sohbet açılıyor…</p>';
    if (!msgs.length && !aiCtl) {
      const chips = PL.AI_QUICK.map(x => `<button class="ai-starter" data-action="ai-starter" data-id="${x.id}">${esc(x.title)}</button>`).join('');
      return `<div class="msg bot"><div class="bubble">Merhaba! Harcamalarını, kalorini, derslerini ve planlarını biliyorum. Ne sormak istersin? Bir şey kaydettirmek istersen yazman yeter: “Ahmet'e 500 TL borç verdim”.</div></div>
        <div class="ai-starters">${chips}</div>`;
    }
    let out = '';
    let lastDay = null;
    msgs.forEach((m, i) => {
      if (m.at) {
        const d = C.todayStr(new Date(m.at));
        if (d !== lastDay) { out += `<div class="ai-day"><span>${esc(aiDayLabel(m.at))}</span></div>`; lastDay = d; }
      }
      out += aiMsgHtml(m, i, !aiCtl && i === msgs.length - 1);
    });
    return out + (aiCtl ? aiPendingHtml() : '');
  }
  function aiSubText(cfg) {
    const p = cfg.pref === 'pro' ? 'Pro' : cfg.pref === 'flash' ? 'Flash' : 'Otomatik';
    return `${p} · ${countText()}`;
  }
  function aiChatCard(cfg) {
    const ctx = cfg.ctx !== false;
    const wide = !!uiPrefs().aiWide;
    const title = ai.loaded && ai.chat.msgs.length ? aiTitleOf(ai.chat.msgs) : 'Gemini';
    return `<section class="card ai-chat" data-noswipe>
      <div class="ai-bar">
        <button class="icon-btn ai-back" data-action="ai-back" aria-label="Geri">${icon('back', 20)}</button>
        <span class="ai-dot" aria-hidden="true"></span><span class="grow"><b id="ai-title">${esc(title)}</b><small id="ai-count">${esc(aiSubText(cfg))}</small></span>
        <button class="icon-btn" data-action="ai-history" aria-label="Sohbet geçmişi" title="Sohbet geçmişi">${icon('history', 18)}</button>
        <button class="icon-btn" data-action="ai-new" aria-label="Yeni sohbet" title="Yeni sohbet">${icon('pencil', 17)}</button>
        <button class="icon-btn ai-wide-btn" data-action="ai-wide" aria-label="${wide ? 'Tam ekrandan çık' : 'Tam ekran'}" title="${wide ? 'Tam ekrandan çık (Esc)' : 'Tam ekran'}">${icon(wide ? 'shrink' : 'expand', 17)}</button>
        <button class="icon-btn" data-action="ai-settings" aria-label="Asistan ayarları" title="Asistan ayarları">${icon('sliders', 18)}</button></div>
      <div class="ai-msgs" id="ai-msgs" aria-live="polite">${aiMsgsHtml()}</div>
      <button class="ai-down" id="ai-down" data-action="ai-down" aria-label="En alta in" hidden>${icon('down', 20)}</button>
      <div class="ai-compose">
        <div class="ai-attach" id="ai-attach">${aiAttachHtml()}</div>
        <div class="ai-inrow">
          <button class="ai-cam" data-action="ai-pick" aria-label="Fotoğraf ekle" title="Fotoğraf ekle">${icon('camera', 21)}</button>
          <textarea id="ai-in" rows="1" maxlength="2000" placeholder="${aiAttach.length ? 'Fotoğrafla ilgili sor…' : 'Bir şey sor ya da kaydettir…'}" aria-label="Mesajın"></textarea>
          <button class="ai-send${aiCtl ? ' stop' : ''}" id="ai-send" data-action="ai-send" aria-label="${aiCtl ? 'Durdur' : 'Gönder'}">${icon(aiCtl ? 'stop' : 'up', 20)}</button>
        </div>
        <input type="file" id="ai-file" data-change="ai-file" accept="image/*" multiple hidden>
      </div>
      <p class="ai-note">${ctx ? 'Verilerinin özeti mesajla birlikte Gemini\'ye gider.' : 'Verilerin gönderilmiyor, yalnız mesajın gider.'} Sohbetler bu cihazda kalır.</p>
    </section>`;
  }
  function aiAttachHtml() {
    if (!aiAttach.length) return '';
    const thumbs = aiAttach.map(a => `<span class="ai-thumb"><img src="${a.url}" alt="Eklenecek fotoğraf"><button data-action="ai-unattach" data-id="${esc(a.id)}" aria-label="Fotoğrafı çıkar">${icon('x', 14)}</button></span>`).join('');
    return `<div class="ai-thumbs">${thumbs}${aiAttach.length < AI_MAX_IMGS ? `<button class="ai-thumb add" data-action="ai-pick" aria-label="Bir fotoğraf daha ekle">${icon('plus', 20)}</button>` : ''}</div>
      <div class="ai-chips"><button class="ai-chip" data-action="ai-vision" data-kind="kcal">${icon('flame', 16)} Kaloriyi hesapla</button><button class="ai-chip" data-action="ai-vision" data-kind="fis">${icon('receipt', 16)} Fişi oku</button><span class="ai-or">ya da soru yaz</span></div>`;
  }
  function aiAttachRefresh() {
    const box = $('#ai-attach');
    if (box) box.innerHTML = aiAttachHtml();
    const inp = $('#ai-in');
    if (inp) inp.placeholder = aiAttach.length ? 'Fotoğrafla ilgili sor…' : 'Bir şey sor ya da kaydettir…';
  }
  async function aiAddFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    const room = AI_MAX_IMGS - aiAttach.length;
    if (list.length > room) toast(`Bir mesajda en fazla ${AI_MAX_IMGS} fotoğraf gönderebilirsin`, 'warn');
    for (const f of list.slice(0, Math.max(0, room))) {
      const blob = await shrinkPhoto(f);
      aiAttach.push({ id: `img-${C.newId()}`, blob, url: URL.createObjectURL(blob) });
    }
    aiAttachRefresh();
    aiScroll(true);
  }
  function dropAttach() {
    aiAttach.forEach(a => URL.revokeObjectURL(a.url));
    aiAttach = [];
  }
  /* Bekleyen fotoğrafları kalıcı depoya yazar, kimliklerini döndürür */
  async function commitAttach() {
    const ids = [];
    for (const a of aiAttach) {
      try { await AI_IMGS.put(a.id, a.blob); } catch (e) { imgB64.set(a.id, await blobToB64(a.blob)); }   // depo yoksa yalnız bu oturumda
      imgUrls.set(a.id, a.url);
      ids.push(a.id);
    }
    aiAttach = [];
    return ids;
  }
  function aiAfterRender() {
    aiLayout();
    if (state.tab !== 'asistan') return;
    const box = $('#ai-msgs');
    if (!box) return;
    hydrateImgs(box);
    if (!box.dataset.watch) {
      box.dataset.watch = '1';
      box.addEventListener('scroll', aiDownBtn, { passive: true });
    }
    aiScroll(true);
  }
  function aiDownBtn() {
    const box = $('#ai-msgs');
    const b = $('#ai-down');
    if (!box || !b) return;
    b.hidden = box.scrollHeight - box.scrollTop - box.clientHeight < 240;
  }
  /* Mesajlar kendi kutusunda kayar; en alttaysa (ya da zorlanırsa) yeni mesajla birlikte iner */
  function aiScroll(force, smooth) {
    const box = $('#ai-msgs');
    if (!box) return;
    const near = box.scrollHeight - box.scrollTop - box.clientHeight < 260;
    if (force || near) {
      if (smooth && !reduceMotion()) box.scrollTo({ top: box.scrollHeight, behavior: 'smooth' });
      else box.scrollTop = box.scrollHeight;
    }
    aiDownBtn();
  }
  function aiRefresh() {
    const box = $('#ai-msgs');
    if (box) {
      const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 260;   // alttaysa altta kalsın
      box.innerHTML = aiMsgsHtml();
      hydrateImgs(box);
      if (stick) box.scrollTop = box.scrollHeight;
    }
    const cfg = aiCfg();
    const c = $('#ai-count');
    if (c && cfg) c.textContent = aiSubText(cfg);
    const t = $('#ai-title');
    if (t) t.textContent = ai.chat.msgs.length ? aiTitleOf(ai.chat.msgs) : 'Gemini';
    aiDownBtn();
  }
  function aiGrow(el) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }
  function aiSetBusy(on) {
    const b = $('#ai-send');
    if (!b) return;
    b.classList.toggle('stop', on);
    b.setAttribute('aria-label', on ? 'Durdur' : 'Gönder');
    b.innerHTML = icon(on ? 'stop' : 'up', 20);
  }

  /* ---------- Asistan'ın hazırladığı kayıt ---------- */
  const KAYIT = {
    harcama: { name: 'Harcama', icon: 'wallet' }, gelir: { name: 'Gelir', icon: 'coins' },
    alacak: { name: 'Alacak', icon: 'hand' }, borc: { name: 'Borç', icon: 'hand' }, yapilacak: { name: 'Yapılacak iş', icon: 'todo' },
  };
  const UNIT_ALIAS = { TL: 'TRY', LIRA: 'TRY', '₺': 'TRY', DOLAR: 'USD', $: 'USD', AVRO: 'EUR', EURO: 'EUR', '€': 'EUR', STERLIN: 'GBP', GRAM: 'XAU', ALTIN: 'XAU', GRA: 'XAU', CEYREK: 'CEYREKALTIN', 'ÇEYREK': 'CEYREKALTIN' };
  function aiProposal(a) {
    const x = a && typeof a === 'object' ? a : {};
    const kind = KAYIT[x.tur] ? x.tur : 'harcama';
    let unit = String(x.birim || 'TRY').trim().toLocaleUpperCase('tr').replace(/\s+/g, '');
    unit = UNIT_ALIAS[unit] || unit;
    if (unit !== 'TRY' && !C.FX[unit]) unit = 'TRY';
    if ((kind === 'harcama' || kind === 'gelir') && unit !== 'TRY' && C.FX[unit].kind !== 'cur') unit = 'TRY';
    const v = Number(x.tutar);
    const amount = Number.isFinite(v) && v > 0 && v < 1e9 ? Math.round(v * 100) : null;
    const note = L.clean(x.aciklama, kind === 'yapilacak' ? 100 : 120);
    const who = L.clean(x.kisi, 40);
    let cat = C.ACTIVE_CATS.some(c => c.id === x.kalem) ? x.kalem : null;
    if (!cat && kind === 'harcama') cat = PL.guessCat(note) || null;
    const itype = C.INCOME_TYPES.some(t => t.id === x.gelir_turu && !t.system) ? x.gelir_turu : null;
    const date = C.isYmd(x.tarih) ? x.tarih : state.today;
    const due = C.isYmd(x.vade) ? x.vade : null;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(x.saat || '')) ? x.saat : null;
    const n = Number.isInteger(x.taksit) && x.taksit >= 2 && x.taksit <= 120 ? x.taksit : null;
    return { kind, unit, amount, note, who, cat, itype, date, due, time, n };
  }
  function kayitSummary(d) {
    const k = KAYIT[d.kind] || KAYIT.harcama;
    const amt = d.amount ? PA.fmtAmount(d.amount, d.unit || 'TRY') : '';
    return [k.name, d.who, amt, d.kind === 'harcama' && d.cat && C.CAT[d.cat] ? C.CAT[d.cat].name : '', d.note, C.isYmd(d.date) && d.date !== state.today ? C.fmtDay(d.date) : ''].filter(Boolean).join(' · ');
  }
  /* Eksik bilgi: kaydetmeden önce düzenleme penceresi açılır */
  function kayitMissing(d) {
    if ((d.kind === 'harcama' || d.kind === 'gelir' || d.kind === 'alacak' || d.kind === 'borc') && !d.amount) return 'tutar';
    if ((d.kind === 'alacak' || d.kind === 'borc') && !d.who) return 'kişi';
    if (d.kind === 'harcama' && !d.cat) return 'kalem';
    if (d.kind === 'yapilacak' && !d.note) return 'iş';
    return '';
  }
  function kayitCardHtml(d, i) {
    const k = KAYIT[d.kind] || KAYIT.harcama;
    const rows = [];
    if (d.amount) rows.push(['Tutar', `${PA.fmtAmount(d.amount, d.unit || 'TRY')}${d.unit && d.unit !== 'TRY' && (d.kind === 'harcama' || d.kind === 'gelir') ? ` (≈ ${C.fmtMoney(PA.toKurus(d.amount, d.unit, currentRates(), 's') || 0)})` : ''}`]);
    if (d.who) rows.push(['Kişi', d.who]);
    if (d.kind === 'harcama') rows.push(['Kalem', d.cat && C.CAT[d.cat] ? C.CAT[d.cat].name : 'seçeceksin']);
    if (d.kind === 'gelir') rows.push(['Tür', C.TYPE[d.itype] ? C.TYPE[d.itype].name : C.TYPE[C.defaultIncomeType(C.compute(state.data, state.today), d.date)].name]);
    if (d.note) rows.push([d.kind === 'yapilacak' ? 'İş' : 'Not', d.note]);
    rows.push(['Tarih', `${C.fmtDayHead(d.date, state.today)}${d.time ? ` ${d.time}` : ''}`]);
    if (d.n) rows.push(['Taksit', `${d.n} taksit, aylık`]);
    else if (d.due) rows.push(['Vade', C.fmtDay(d.due, true)]);
    if (d.kind === 'alacak' || d.kind === 'borc') rows.push(['Kasa', d.kind === 'alacak' ? 'Verilen borç olarak kasadan düşer' : 'Alınan borç olarak kasaya girer']);
    const miss = kayitMissing(d);
    const btns = d.done
      ? `<div class="ai-card-btns"><span class="ai-done">${icon('check', 16)} Kaydedildi</span><button class="link-btn" data-action="ai-kayit-undo" data-i="${i}">Geri al</button></div>`
      : `<div class="ai-card-btns">${miss ? '' : `<button class="btn primary small" data-action="ai-kayit-save" data-i="${i}">${icon('check', 16)} Kaydet</button>`}<button class="btn small" data-action="ai-kayit-edit" data-i="${i}">${icon('pencil', 15)} ${miss ? `Düzenle (${miss} eksik)` : 'Düzenle'}</button></div>`;
    return `<div class="ai-card-head">${icon(k.icon, 18)}<b>${esc(k.name)} kaydı</b></div>
      <div class="ai-rows">${rows.map(([a, b]) => `<div class="ai-row"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join('')}</div>${btns}`;
  }
  /* Kaydet: kaydı ekler, kartta "Kaydedildi" ve geri al görünür */
  function kayitSave(i) {
    const chat = aiChat();
    const m = chat.msgs[i];
    if (!m || m.kind !== 'kayit' || !m.data || m.data.done) return;
    const d = m.data;
    if (kayitMissing(d)) { kayitEdit(i); return; }
    const now = Date.now();
    let done = null;
    if (d.kind === 'harcama') {
      let amount = d.amount;
      let fx = null;
      if (d.unit !== 'TRY') {
        const r = PA.rateOf(currentRates(), d.unit, 's');
        if (!(r > 0)) { toast('Kur alınamadı; Düzenle ile TL olarak gir', 'warn'); return; }
        fx = { u: d.unit, a: d.amount, r: Math.round(r * 1e6) / 1e6 };
        amount = Math.round(d.amount * r);
      }
      const e = { id: C.newId(), date: d.date, cat: d.cat, amount, note: d.note, createdAt: now };
      if (fx) e.fx = fx;
      state.data.expenses.push(e);
      done = { kind: 'expense', id: e.id };
    } else if (d.kind === 'gelir') {
      const amount = d.unit === 'TRY' ? d.amount : PA.toKurus(d.amount, d.unit, currentRates(), 'b');
      if (!amount) { toast('Kur alınamadı; Düzenle ile TL olarak gir', 'warn'); return; }
      const type = d.itype || C.defaultIncomeType(C.compute(state.data, state.today), d.date);
      const inc = { id: C.newId(), date: d.date, type, amount, note: d.note || (d.unit !== 'TRY' ? PA.fmtAmount(d.amount, d.unit) : ''), toNext: false, createdAt: now };
      state.data.incomes.push(inc);
      done = { kind: 'income', id: inc.id };
    } else if (d.kind === 'alacak' || d.kind === 'borc') {
      const plan = d.n ? { n: d.n, first: d.due || C.addMonths(d.date, 1), step: 'ay' } : null;
      const dbt = addDebtRecord({ kind: d.kind, who: d.who, unit: d.unit, amount: d.amount, date: d.date, due: plan ? null : d.due, plan, note: d.note, post: true });
      done = { kind: 'debt', id: dbt.id };
    } else if (d.kind === 'yapilacak') {
      const t = { id: C.newId(), title: d.note, date: d.date === state.today && !d.time ? null : d.date, time: d.time, done: false, note: '', createdAt: now, doneAt: 0 };
      if (!t.date) t.time = null;
      state.data.todos.push(t);
      done = { kind: 'todo', id: t.id };
    }
    if (!done) return;
    d.done = done;
    persist();
    saveChat(chat);
    aiRefresh();
    toast(`${KAYIT[d.kind].name} kaydedildi`);
  }
  function kayitUndo(i) {
    const chat = aiChat();
    const m = chat.msgs[i];
    const dn = m && m.data && m.data.done;
    if (!dn) return;
    if (dn.kind === 'expense') state.data.expenses = state.data.expenses.filter(x => x.id !== dn.id);
    else if (dn.kind === 'income') state.data.incomes = state.data.incomes.filter(x => x.id !== dn.id);
    else if (dn.kind === 'todo') state.data.todos = state.data.todos.filter(x => x.id !== dn.id);
    else if (dn.kind === 'debt') {
      const dbt = state.data.debts.find(x => x.id === dn.id);
      if (dbt) {
        const ids = new Set([dbt.posted && dbt.posted.kasaId].concat(dbt.pays.map(p => p.kasaId)).filter(Boolean));
        state.data.expenses = state.data.expenses.filter(x => !ids.has(x.id));
        state.data.incomes = state.data.incomes.filter(x => !ids.has(x.id));
        state.data.debts = state.data.debts.filter(x => x !== dbt);
      }
    }
    m.data.done = null;
    persist();
    saveChat(chat);
    aiRefresh();
    toast('Geri alındı');
  }
  /* Düzenle: ilgili pencere dolu açılır, kaydetmeyi orada yaparsın */
  function kayitEdit(i) {
    const m = aiChat().msgs[i];
    if (!m || !m.data) return;
    const d = m.data;
    if (d.kind === 'harcama') {
      openExpenseSheet(null, d.cat, { amount: d.unit === 'TRY' ? d.amount : null, note: d.note, date: d.date });
      if (d.unit !== 'TRY') { const u = $('#f-unit'); const a = $('#f-amount'); if (u && a) { u.value = d.unit; a.value = C.amountToInput(d.amount); fitAmount(a); expFxUpdate(); } }
    } else if (d.kind === 'gelir') {
      openIncomeSheet(null);
      const a = $('#f-amount');
      if (a && d.amount && d.unit === 'TRY') { a.value = C.amountToInput(d.amount); fitAmount(a); }
      const n = $('#f-note');
      if (n) n.value = d.note || (d.unit !== 'TRY' && d.amount ? PA.fmtAmount(d.amount, d.unit) : '');
      const dt = $('#f-date');
      if (dt) dt.value = d.date;
    } else if (d.kind === 'alacak' || d.kind === 'borc') {
      openDebtForm(null, d.kind, { who: d.who, unit: d.unit, amount: d.amount, date: d.date, due: d.due, note: d.note });
      if (d.n) { const p = $('#df-plan'); if (p) { p.checked = true; p.dispatchEvent(new Event('change', { bubbles: true })); } const n = $('#df-n'); if (n) n.value = String(d.n); debtFormPreview(); }
    } else if (d.kind === 'yapilacak') {
      openTodoSheet(null, d.date === state.today && !d.time ? '' : d.date);
      const t = $('#td-title');
      if (t) t.value = d.note;
      const tm = $('#td-time');
      if (tm && d.time) tm.value = d.time;
    }
  }

  /* ---------- Gönderme ---------- */
  async function aiSend(textOverride, isRetry, act) {
    if (aiCtl) { aiCtl.abort(); return; }   // yanıt gelirken basılırsa durdurur
    const cfg = aiCfg();
    if (!cfg) return;
    if (!ai.loaded) await aiLoad();
    const inp = $('#ai-in');
    const chat = aiChat();
    if (isRetry) {
      while (chat.msgs.length && chat.msgs[chat.msgs.length - 1].r === 'e') chat.msgs.pop();
      if (!chat.msgs.length || chat.msgs[chat.msgs.length - 1].r !== 'u') return;
    } else {
      const text = String(textOverride || (inp && inp.value) || '').trim().slice(0, 2000);
      if (act && !aiAttach.length) { aiPickFor = act; pickPhotos(); return; }   // önce fotoğraf seçilsin, sonra kendiliğinden okunur
      if (!text && !aiAttach.length) { if (inp) inp.focus(); return; }
      const imgs = aiAttach.length ? await commitAttach() : null;
      const msg = { r: 'u', t: act ? (text ? `${VISION[act].label}: ${text}` : VISION[act].label) : text, at: Date.now() };
      if (imgs) msg.imgs = imgs;
      if (act) msg.act = act;
      chat.msgs.push(msg);
      if (inp) { inp.value = ''; aiGrow(inp); }
      aiAttachRefresh();
    }
    saveChat(chat);
    const last = chat.msgs[chat.msgs.length - 1];
    const gen = aiGen;
    const ctl = new AbortController();
    aiCtl = ctl;
    aiPartial = '';
    aiRefresh();
    aiSetBusy(true);
    aiScroll(true);
    let reply = null;
    let fail = null;
    try {
      if (last.act) {
        const data = await runVision(cfg, last.act, last.imgs || [], String(last.t || '').replace(VISION[last.act].label, '').replace(/^:\s*/, ''), ctl.signal);
        reply = { r: 'm', kind: last.act, data, t: VISION_SUM[last.act](data) };
      } else {
        const system = PL.aiSystem(state.data, state.today, cfg.ctx !== false, true);
        const r = await gemSend(cfg, system, chat.msgs.slice(-AI_HISTORY), full => {
          if (gen !== aiGen) return;
          aiPartial = full;
          const b = $('#ai-pending .bubble');
          if (b) { b.innerHTML = mdLite(full); aiScroll(false); }
        }, ctl.signal);
        const call = (r.calls || []).find(c => c.name === 'kayit_oner');
        reply = call ? { r: 'm', kind: 'kayit', data: aiProposal(call.args), t: r.text || '', model: r.model } : { r: 'm', t: r.text, model: r.model };
      }
    } catch (e) {
      fail = e || {};
    }
    const partial = aiPartial;
    aiCtl = null;
    aiPartial = '';
    if (gen !== aiGen) return;                 // bu arada sohbet değişti
    if (reply) {
      chat.msgs.push(Object.assign(reply, { at: Date.now() }));
      bumpCount();
    } else if (fail.name === 'AbortError') {
      if (partial) chat.msgs.push({ r: 'm', t: `${partial} …`, at: Date.now() });
    } else if (partial) {
      chat.msgs.push({ r: 'm', t: partial, at: Date.now() }, { r: 'e', t: 'Cevap yarıda kesildi.', at: Date.now() });
    } else {
      chat.msgs.push({ r: 'e', t: fail.msg || 'Bağlantı kurulamadı; internetini kontrol edip tekrar dene.', at: Date.now() });
    }
    saveChat(chat);
    if (state.tab === 'asistan') { aiRefresh(); aiSetBusy(false); aiScroll(false); }
  }
  let aiPickFor = null;   // fotoğraf seçilince kendiliğinden yapılacak okuma (kalori/fiş)
  function pickPhotos() { const i = $('#ai-file'); if (i) { i.value = ''; i.click(); } }
  function openImgView(id) {
    const url = imgUrls.get(id);
    if (!url) return;
    openSheet(sheetHead('Fotoğraf') + `<div class="ai-full"><img src="${url}" alt="Gönderilen fotoğraf"></div>`);
  }

  /* Yeni sohbet: eskisi geçmişte kalır */
  function aiNewChat() {
    aiStop();
    dropAttach();
    ai.cur = null;
    ai.chat = { msgs: [] };
    aiIndexSave();
  }
  /* Bütün sohbetleri ve fotoğraflarını siler */
  async function aiReset() {
    aiStop();
    dropAttach();
    const ids = ai.list.map(x => x.id);
    ai.list = [];
    ai.cur = null;
    ai.chat = { msgs: [] };
    try { localStorage.removeItem(AI_CHAT); } catch (e) { /* önizleme */ }
    if (aiUseIdb()) ai.saving = ai.saving.then(() => depoTx('readwrite', st => { st.delete(AI_INDEX); for (const id of ids) st.delete(aiChatKey(id)); })).catch(() => {});
    forgetImgs();
    return AI_IMGS.clear();
  }
  async function aiDeleteChat(id) {
    const wasCur = id === ai.cur;
    if (wasCur) { aiStop(); aiDropImgs(ai.chat.msgs); ai.cur = null; ai.chat = { msgs: [] }; } else aiForgetChat(id);
    ai.list = ai.list.filter(x => x.id !== id);
    if (aiUseIdb()) {
      const list = ai.list.slice();
      const cur = ai.cur;
      ai.saving = ai.saving.then(() => depoTx('readwrite', st => { st.delete(aiChatKey(id)); st.put({ list, cur }, AI_INDEX); })).catch(() => {});
    } else lsSet(AI_CHAT, { msgs: [] });
  }

  /* ---------- Sohbet geçmişi ---------- */
  function openAiHistory() {
    state.sheet = { kind: 'ai-history' };
    const rows = ai.list.map(x => {
      const on = x.id === ai.cur;
      const when = C.todayStr(new Date(x.at)) === state.today ? (() => { const t = new Date(x.at); return `bugün ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; })() : C.fmtDayHead(C.todayStr(new Date(x.at)), state.today);
      return `<div class="ai-hrow${on ? ' on' : ''}"><button class="grow" data-action="ai-open-chat" data-id="${esc(x.id)}"${on ? ' aria-current="true"' : ''}><b>${esc(x.title)}</b><small>${esc(when)} · ${x.n} mesaj${on ? ' · açık' : ''}</small></button>
        <button class="icon-btn sm" data-action="ai-del-chat" data-id="${esc(x.id)}" aria-label="${esc(x.title)} sohbetini sil">${icon('trash', 14)}</button></div>`;
    }).join('');
    openSheet(sheetHead('Sohbetler')
      + `<button class="btn primary block" data-action="ai-new">${icon('pencil', 17)} Yeni sohbet</button>
        <div class="ai-hlist">${rows || '<p class="empty">Henüz kaydedilmiş sohbet yok.</p>'}</div>
        ${aiUseIdb() ? `<p class="hint">Son ${AI_MAX_CHATS} sohbet bu cihazda saklanır; daha eskileri kendiliğinden silinir.</p>` : '<p class="hint">Bu tarayıcıda yalnız açık sohbet saklanabiliyor.</p>'}`);
  }

  /* ---------- Kurulum ve ayarlar ---------- */
  async function aiKeySave() {
    const inp = $('#ai-key');
    const key = String((inp && inp.value) || '').replace(/\s+/g, '');
    // Google 2026'dan beri yeni anahtarları "AQ." ile başlatıyor (eskiler "AIza"); ikisi de aynı başlıkla gönderilir.
    if (!/^[A-Za-z0-9._~+\/=-]{20,512}$/.test(key)) { setErr('err-aikey', 'Anahtar, AQ. ya da AIza ile başlayan uzun bir metin olmalı. Tamamını kopyaladığından emin ol.'); return; }
    const btn = $('#ai-key-btn');
    if (btn) { btn.disabled = true; btn.textContent = 'Bağlanıyor…'; }
    try {
      const ml = await gemModelList(key);
      if (!ml.flash.length) throw { msg: 'Bu anahtarla kullanılabilen bir Gemini sohbet modeli bulunamadı.' };
      const old = aiCfg();
      lsSet(AI_CFG, { key, models: ml.flash, pro: ml.pro, pref: old && old.pref ? old.pref : 'auto', ctx: old ? old.ctx !== false : true, at: Date.now() });
      if (state.sheet && state.sheet.kind === 'ai-settings') closeSheet();
      render();
      toast('Gemini bağlandı');
    } catch (e) {
      setErr('err-aikey', (e && e.msg) || 'Bağlanamadım; internet bağlantını kontrol edip tekrar dene.');
      if (btn) { btn.disabled = false; btn.textContent = 'Bağlan'; }
    }
  }
  function aiModelStatus(cfg, m) {
    const s = (cfg.skip || {})[m];
    if (!s) return 'kullanılabilir';
    if (s.zero) return 'bu anahtarda ücretsiz hakkı yok';
    if (s.until > Date.now()) { const t = new Date(s.until); return `bugünkü hakkı doldu, ${String(t.getHours()).padStart(2, '0')}.${String(t.getMinutes()).padStart(2, '0')}'de açılır`; }
    return 'kullanılabilir';
  }
  function openAiSettings() {
    const cfg = aiCfg();
    if (!cfg) return;
    state.sheet = { kind: 'ai-settings' };
    const pref = cfg.pref || 'auto';
    const seg = [['auto', 'Otomatik'], ['flash', 'Hızlı · Flash'], ['pro', 'Güçlü · Pro']].map(([v, n]) => `<button type="button" class="${pref === v ? 'sel' : ''}" data-action="ai-pref" data-v="${v}" role="radio" aria-checked="${pref === v}">${n}</button>`).join('');
    const models = pref === 'pro' ? (cfg.pro || []).concat(cfg.models) : pref === 'auto' ? cfg.models.concat(cfg.pro || []) : cfg.models.slice();
    const lines = models.map(m => `<div class="food-line"><span>${esc(m)}</span><span>${esc(aiModelStatus(cfg, m))}</span></div>`).join('');
    const proNote = !Array.isArray(cfg.pro) ? 'Pro modelleri anahtarına bakılarak bulunur.'
      : cfg.pro.length ? 'Pro daha dikkatli düşünür ama ücretsiz anahtarlarda hakkı az ya da hiç yoktur; hakkı yoksa ya da dolarsa Flash ile devam edilir.'
        : 'Bu anahtarla bir Pro modeli görünmüyor; Flash kullanılır.';
    openSheet(sheetHead('Asistan ayarları')
      + `<span class="field-label">Model</span>
         <div class="seg-inline wide" role="radiogroup" aria-label="Model">${seg}</div>
         <p class="hint">${esc(proNote)} Otomatik: önce Flash; Flash'ların hakkı dolunca, varsa Pro.</p>
         ${lines}
         <label class="toggle-row"><span>Verilerimi kullan<small>Açıkken her mesajla birlikte kasa, kalori, ders ve ajanda özetin gider; asistan bunlara göre cevap verir.</small></span><input type="checkbox" class="switch" data-change="ai-ctx"${cfg.ctx !== false ? ' checked' : ''}></label>
         <div class="food-line"><span>Bugün</span><span>${esc(countText())}</span></div>
         <p class="hint">Ücretsiz kullanımda Google günlük mesaj sınırı uygular. Gemini Pro aboneliği uygulama içindeki bu anahtara sınırsız hak vermez; abonelikle gelen Google Cloud kredisini AI Studio'da faturalandırmayı açarak kullanabilirsin.</p>
         <div class="btn-row"><button class="btn" data-action="ai-key-change">Anahtarı değiştir</button><button class="btn" data-action="ai-clear">Bütün sohbetleri sil</button></div>
         <button class="btn danger-text block" data-action="ai-disconnect">Gemini bağlantısını kaldır</button>
         <div id="ai-key-box"></div>`);
  }
  async function aiSetPref(v) {
    const cfg = aiCfg();
    if (!cfg || !['auto', 'flash', 'pro'].includes(v)) return;
    if (v === 'pro' && !Array.isArray(cfg.pro)) {
      try { const ml = await gemModelList(cfg.key); cfg.pro = ml.pro; if (ml.flash.length) cfg.models = ml.flash; } catch (e) { toast((e && e.msg) || 'Model listesi alınamadı', 'warn'); return; }
    }
    if (v === 'pro' && !cfg.pro.length) toast('Bu anahtarla Pro modeli yok; Flash kullanılacak', 'warn');
    cfg.pref = v;
    lsSet(AI_CFG, cfg);
    openAiSettings();
    const c = $('#ai-count');
    if (c) c.textContent = aiSubText(cfg);
  }
  async function aiDisconnect() {
    const ok = await askConfirm({ title: 'Gemini bağlantısı kaldırılsın mı?', text: 'Anahtar bu cihazdan silinir. Sohbet geçmişi de silinir.', ok: 'Kaldır', danger: true });
    if (!ok) return;
    await aiReset();
    try { localStorage.removeItem(AI_CFG); localStorage.removeItem(AI_CHAT); } catch (e) { /* önizleme */ }
    closeSheet();
    render();
    toast('Gemini bağlantısı kaldırıldı');
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && document.body.classList.contains('chat-wide') && !state.sheet && !$('#dialog-root').classList.contains('open')) { setUiPref('aiWide', false); render(); return; }
    // Bilgisayarda Enter gönderir, Shift+Enter yeni satır; telefonda Enter yeni satırdır
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing || !e.target || e.target.id !== 'ai-in') return;
    if (!(isWide() || PC)) return;
    e.preventDefault();
    aiSend();
  });

  Object.assign(ACT, {
    'ai-key-save': () => aiKeySave(),
    'ai-send': () => aiSend(),
    'ai-retry': () => aiSend(null, true),
    'ai-starter': el => { const x = PL.AI_QUICK.find(k => k.id === el.dataset.id); if (x) aiSend(x.q); },
    'ai-new': () => {
      const was = state.sheet && state.sheet.kind === 'ai-history';
      if (was) closeSheet();
      if (!aiChat().msgs.length && !aiCtl) { const i = $('#ai-in'); if (i) i.focus(); return; }
      aiNewChat();
      aiRefresh();
      aiAttachRefresh();
      aiSetBusy(false);
      toast('Yeni sohbet · eskisi Sohbetler’de');
    },
    'ai-history': () => openAiHistory(),
    'ai-open-chat': async el => { await aiOpenChat(el.dataset.id); closeSheet(); aiRefresh(); aiSetBusy(false); hydrateImgs($('#ai-msgs')); aiScroll(true); },
    'ai-del-chat': async el => {
      const x = ai.list.find(c => c.id === el.dataset.id);
      if (!x) return;
      const ok = await askConfirm({ title: 'Sohbet silinsin mi?', text: `“${x.title}” ve fotoğrafları silinir.`, ok: 'Sil', danger: true });
      if (!ok) return;
      await aiDeleteChat(x.id);
      openAiHistory();
      aiRefresh();
    },
    'ai-back': () => go(state.prevTab && state.prevTab !== 'asistan' ? state.prevTab : 'bugun'),
    'ai-wide': () => { setUiPref('aiWide', !uiPrefs().aiWide); render(); },
    'ai-down': () => aiScroll(true, true),
    'ai-settings': () => openAiSettings(),
    'ai-pref': el => aiSetPref(el.dataset.v),
    'ai-key-change': () => { const b = $('#ai-key-box'); if (b) { b.innerHTML = aiSetupCard(true); const i = $('#ai-key'); if (i) i.focus(); } },
    'ai-clear': async () => {
      const ok = await askConfirm({ title: 'Bütün sohbetler silinsin mi?', text: 'Sohbet geçmişi ve gönderdiğin fotoğraflar bu cihazdan silinir.', ok: 'Sil', danger: true });
      if (!ok) return;
      await aiReset();
      closeSheet();
      render();
      toast('Sohbetler silindi');
    },
    'ai-disconnect': () => aiDisconnect(),
    'ai-pick': () => { aiPickFor = null; pickPhotos(); },
    'ai-unattach': el => { const a = aiAttach.find(x => x.id === el.dataset.id); if (!a) return; URL.revokeObjectURL(a.url); aiAttach = aiAttach.filter(x => x !== a); aiAttachRefresh(); },
    'ai-vision': el => aiSend(null, false, el.dataset.kind),
    'ai-img': el => openImgView(el.dataset.id),
    'ai-copy': el => { const m = aiChat().msgs[+el.dataset.i]; if (m && m.t) copyText(m.t); },
    'ai-add-food': el => { const m = aiChat().msgs[+el.dataset.i]; if (m && m.kind === 'kcal') addFoodFrom(m.data); },
    'ai-add-expense': el => {
      const msgs = aiChat().msgs;
      const i = +el.dataset.i;
      const m = msgs[i];
      if (!m || m.kind !== 'fis') return;
      let src = null;
      for (let k = i - 1; k >= 0 && !src; k--) if (msgs[k].r === 'u' && msgs[k].imgs && msgs[k].imgs.length) src = msgs[k].imgs[0];
      addExpenseFrom(m.data, src);
    },
    'ai-kayit-save': el => kayitSave(+el.dataset.i),
    'ai-kayit-undo': el => kayitUndo(+el.dataset.i),
    'ai-kayit-edit': el => kayitEdit(+el.dataset.i),
  });
  Object.assign(CHANGE, {
    'ai-file': async el => {
      await aiAddFiles(el.files);
      const kind = aiPickFor;
      aiPickFor = null;
      if (kind && aiAttach.length) aiSend(null, false, kind);
    },
    'ai-ctx': el => { const c = aiCfg(); if (!c) return; c.ctx = !!el.checked; lsSet(AI_CFG, c); toast(c.ctx ? 'Veriler sohbete eklenecek' : 'Veriler sohbete eklenmeyecek'); render(); },
  });
  Object.assign(INPUT, { 'ai-in': el => aiGrow(el) });
  Object.assign(ENTER, { 'ai-key': () => aiKeySave() });
  Object.assign(CLEAR_ERR, { 'ai-key': 'err-aikey' });
