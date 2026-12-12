/* Life Calculator - cihazlar arası eşitleme.
   Veriler parolayla şifrelenip (AES-GCM, PBKDF2) kullanıcının gizli GitHub deposunda tek dosya olarak durur.
   Her cihaz son eşitlemedeki hâli saklar; üç yönlü birleştirme ile iki taraftaki değişiklikler korunur. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const cryptoObj = root.crypto && root.crypto.subtle ? root.crypto : (node ? require('crypto').webcrypto : null);
  const subtle = cryptoObj && cryptoObj.subtle;
  const API = 'https://api.github.com';
  const FILE = 'life-calculator.veri';
  const ITER = 210000;

  /* ---------- Birleştirme ---------- */
  const KEYS = {
    water: x => x && x.date,
    habitLog: x => x && `${x.habitId}|${x.date}`,
    shopFreq: x => x && x.name,
    hiddenCats: x => (typeof x === 'string' ? x : null),
  };
  const keyOf = (name, x) => (KEYS[name] ? KEYS[name](x) : x && typeof x.id === 'string' ? x.id : null);
  function stable(v) {
    if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
    if (v && typeof v === 'object') return `{${Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
    return v === undefined ? 'undefined' : JSON.stringify(v);
  }
  const same = (a, b) => stable(a) === stable(b);
  /* Liste sırası önemli olmasın diye kayıt listelerini anahtara göre dizer (kayıtların içine dokunmaz) */
  function canon(v, name) {
    if (Array.isArray(v)) {
      if (!v.every(x => keyOf(name, x) != null)) return v;
      return v.slice().sort((a, b) => { const x = String(keyOf(name, a)); const y = String(keyOf(name, b)); return x < y ? -1 : x > y ? 1 : 0; });
    }
    if (v && typeof v === 'object') { const o = {}; for (const k of Object.keys(v)) o[k] = canon(v[k], k); return o; }
    return v;
  }
  const sameData = (a, b) => stable(canon(a)) === stable(canon(b));
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const LOCAL_ONLY = new Set(['pin']);   // her cihazın kendi kilidi
  const ATOMIC = new Set(['timer']);

  function pick(l, r, preferRemote) {
    const t = x => (x && typeof x === 'object' && Number.isFinite(x.updatedAt) ? x.updatedAt : 0);
    if (t(l) !== t(r)) return t(r) > t(l) ? r : l;
    return preferRemote ? r : l;
  }
  function mergeArray(name, base, local, remote, o) {
    const index = list => { const m = new Map(); for (const x of list) { const k = keyOf(name, x); if (k != null && !m.has(k)) m.set(k, x); } return m; };
    const B = index(base), Lm = index(local), R = index(remote);
    const decide = k => {
      const b = B.get(k), l = Lm.get(k), r = R.get(k);
      if (l !== undefined && r !== undefined) {
        if (same(l, r) || same(r, b)) return l;
        if (same(l, b)) return r;
        return pick(l, r, o.preferRemote);
      }
      if (l !== undefined) return b !== undefined && same(l, b) ? undefined : l;
      if (r !== undefined) return b !== undefined && same(r, b) ? undefined : r;
      return undefined;
    };
    const out = [];
    const seen = new Set();
    for (const list of [local, remote]) {
      for (const x of list) {
        const k = keyOf(name, x);
        if (k == null || seen.has(k)) continue;
        seen.add(k);
        const v = decide(k);
        if (v !== undefined) out.push(v);
      }
    }
    return out;
  }
  function mergeValue(b, l, r, o) {
    if (same(l, r)) return l;
    if (same(l, b)) return r;
    if (same(r, b)) return l;
    return o.preferRemote ? r : l;
  }
  function mergeObject(base, local, remote, o) {
    const out = {};
    const keys = new Set(Object.keys(local || {}).concat(Object.keys(remote || {})));
    for (const k of keys) {
      const b = base ? base[k] : undefined;
      const l = local ? local[k] : undefined;
      const r = remote ? remote[k] : undefined;
      let v;
      if (LOCAL_ONLY.has(k)) v = l;
      else if (Array.isArray(l) || Array.isArray(r)) v = mergeArray(k, Array.isArray(b) ? b : [], Array.isArray(l) ? l : [], Array.isArray(r) ? r : [], o);
      else if (isObj(l) && isObj(r) && !ATOMIC.has(k)) v = mergeObject(isObj(b) ? b : {}, l, r, o);
      else v = mergeValue(b, l, r, o);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  /* İlk eşitlemede (ortak geçmiş yokken) çakışmalarda depodaki hâl kazanır; sonra bu cihazdaki son değişiklik. */
  function merge(base, local, remote) {
    if (!remote) return local;
    if (!local) return remote;
    return mergeObject(base || {}, local, remote, { preferRemote: !base });
  }

  /* ---------- Şifreleme ---------- */
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  function b64(bytes) {
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function unb64(s) {
    const bin = atob(String(s || '').replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  async function pipe(bytes, stream) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
  }
  const canZip = () => typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';
  const randomBytes = n => cryptoObj.getRandomValues(new Uint8Array(n));
  async function deriveKey(pass, salt) {
    const baseKey = await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITER }, baseKey, 256);
    return new Uint8Array(bits);
  }
  const aesKey = raw => subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  async function seal(obj, rawKey, salt) {
    const iv = randomBytes(12);
    let bytes = enc.encode(JSON.stringify(obj));
    let z = false;
    if (canZip()) {
      const gz = await pipe(bytes, new CompressionStream('gzip'));
      if (gz.length < bytes.length) { bytes = gz; z = true; }
    }
    const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(rawKey), bytes));
    return { app: 'life-calculator', v: 1, kdf: 'PBKDF2-SHA256', iter: ITER, salt: b64(salt), iv: b64(iv), z, data: b64(ct), at: new Date().toISOString() };
  }
  async function unseal(file, rawKey) {
    let pt;
    try {
      pt = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64(file.iv) }, await aesKey(rawKey), unb64(file.data)));
    } catch (e) {
      throw syncError('parola');
    }
    const bytes = file.z ? await pipe(pt, new DecompressionStream('gzip')) : pt;
    return JSON.parse(dec.decode(bytes));
  }

  /* ---------- GitHub ---------- */
  const MESSAGES = {
    token: 'Erişim anahtarı geçersiz ya da süresi dolmuş.',
    depo: 'Depo bulunamadı ya da anahtarın bu depoya izni yok.',
    acik: 'Depo herkese açık. Eşitleme için gizli (Private) bir depo kullan.',
    izin: 'Anahtarın bu depoya yazma izni yok (Contents: Read and write olmalı).',
    parola: 'Eşitleme parolası diğer cihazlardakiyle aynı değil.',
    cakisma: 'Başka bir cihaz aynı anda eşitledi; yeniden denenecek.',
    ag: 'İnternete ya da GitHub’a ulaşılamadı.',
    bozuk: 'Depodaki dosya okunamadı.',
  };
  function syncError(code, status) {
    const e = new Error(MESSAGES[code] || code);
    e.code = code;
    e.status = status || 0;
    return e;
  }
  const headers = token => ({ Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' });
  const repoUrl = cfg => `${API}/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}`;
  async function call(fetchFn, url, init) {
    try { return await fetchFn(url, init); } catch (e) { throw syncError('ag'); }
  }
  async function checkRepo(cfg, fetchFn) {
    const res = await call(fetchFn, repoUrl(cfg), { headers: headers(cfg.token), cache: 'no-store' });
    if (res.status === 401) throw syncError('token', 401);
    if (res.status === 404 || res.status === 403) throw syncError('depo', res.status);
    if (!res.ok) throw syncError('ag', res.status);
    const j = await res.json();
    if (j.private !== true) throw syncError('acik');
    if (j.permissions && j.permissions.push === false) throw syncError('izin');
    return j;
  }
  async function getFile(cfg, fetchFn) {
    const url = `${repoUrl(cfg)}/contents/${FILE}`;
    const res = await call(fetchFn, url, { headers: headers(cfg.token), cache: 'no-store' });
    if (res.status === 404) return { sha: null, file: null };
    if (res.status === 401) throw syncError('token', 401);
    if (res.status === 403) throw syncError('izin', 403);
    if (!res.ok) throw syncError('ag', res.status);
    const j = await res.json();
    let content = j.content;
    if (!content && j.sha) {
      const r2 = await call(fetchFn, `${repoUrl(cfg)}/git/blobs/${j.sha}`, { headers: headers(cfg.token), cache: 'no-store' });
      if (!r2.ok) throw syncError('ag', r2.status);
      content = (await r2.json()).content;
    }
    try {
      return { sha: j.sha, file: JSON.parse(dec.decode(unb64(content))) };
    } catch (e) {
      throw syncError('bozuk');
    }
  }
  async function putFile(cfg, file, sha, fetchFn) {
    const body = { message: 'Life Calculator eşitleme', content: b64(enc.encode(JSON.stringify(file))) };
    if (sha) body.sha = sha;
    const res = await call(fetchFn, `${repoUrl(cfg)}/contents/${FILE}`, {
      method: 'PUT', headers: Object.assign({ 'Content-Type': 'application/json' }, headers(cfg.token)), body: JSON.stringify(body),
    });
    if (res.status === 409 || res.status === 422) throw syncError('cakisma', res.status);
    if (res.status === 401) throw syncError('token', 401);
    if (res.status === 403 || res.status === 404) throw syncError('izin', res.status);
    if (!res.ok) throw syncError('ag', res.status);
    const j = await res.json();
    return j && j.content ? j.content.sha : null;
  }

  /* Kurulum: depo ve anahtarı dener, parolayı doğrular, cihazda saklanacak ayarı döndürür */
  async function connect(o) {
    const cfg = { owner: o.owner, repo: o.repo, token: o.token };
    await checkRepo(cfg, o.fetch);
    const got = await getFile(cfg, o.fetch);
    let salt;
    let key;
    if (got.file) {
      if (!got.file.salt || !got.file.data) throw syncError('bozuk');
      salt = unb64(got.file.salt);
      key = await deriveKey(o.pass, salt);
      await unseal(got.file, key);
    } else {
      salt = randomBytes(16);
      key = await deriveKey(o.pass, salt);
    }
    return Object.assign(cfg, { salt: b64(salt), key: b64(key), hasRemote: !!got.file });
  }

  /* Bir eşitleme turu: depodakini al, birleştir, gerekirse geri yaz. Çakışmada birkaç kez yeniden dener. */
  async function syncOnce(o) {
    const cfg = o.cfg;
    for (let attempt = 0; attempt < 3; attempt++) {
      const got = await getFile(cfg, o.fetch);
      let remote = null;
      if (got.file) {
        if (got.file.salt !== cfg.salt) throw syncError('parola');
        remote = await unseal(got.file, unb64(cfg.key));
      }
      const merged = o.normalize ? o.normalize(merge(o.base, o.local, remote)) : merge(o.base, o.local, remote);
      const needPush = !remote || !sameData(merged, remote);
      if (needPush) {
        try {
          await putFile(cfg, await seal(merged, unb64(cfg.key), unb64(cfg.salt)), got.sha, o.fetch);
        } catch (e) {
          if (e.code === 'cakisma' && attempt < 2) continue;
          throw e;
        }
      }
      return { merged, pushed: needPush, changed: !sameData(merged, o.local) };
    }
    throw syncError('cakisma');
  }

  const Sync = { FILE, ITER, KEYS, stable, same, sameData, merge, b64, unb64, deriveKey, seal, unseal, checkRepo, getFile, putFile, connect, syncOnce, syncError, MESSAGES };
  if (node) module.exports = Sync;
  else root.Sync = Sync;
})(typeof window !== 'undefined' ? window : globalThis);
