const assert = require('assert');
const Sync = require('../src/sync.js');

let passed = 0;
const tests = [];
function t(name, fn) { tests.push([name, fn]); }

t('üç yönlü birleştirme: iki taraftaki eklemeler, düzenlemeler ve silmeler', () => {
  const base = { expenses: [{ id: 'a', amount: 1 }, { id: 'b', amount: 2 }, { id: 'c', amount: 3 }], settings: { theme: 'onyx', limits: { yakit: 100 } } };
  const local = { expenses: [{ id: 'a', amount: 10 }, { id: 'c', amount: 3 }, { id: 'd', amount: 4 }], settings: { theme: 'onyx', limits: { yakit: 100, keyfi: 50 } } };
  const remote = { expenses: [{ id: 'a', amount: 1 }, { id: 'b', amount: 2 }, { id: 'e', amount: 5 }], settings: { theme: 'ivory', limits: { yakit: 100 } } };
  const m = Sync.merge(base, local, remote);
  // a yerelde değişti; b yerelde silindi; c uzakta silindi; d yerelde, e uzakta eklendi
  assert.deepStrictEqual(m.expenses, [{ id: 'a', amount: 10 }, { id: 'd', amount: 4 }, { id: 'e', amount: 5 }]);
  assert.deepStrictEqual(m.settings, { theme: 'ivory', limits: { yakit: 100, keyfi: 50 } });
});

t('kimliksiz listeler ve iki tarafta değişen kayıt', () => {
  const base = { water: [{ date: '2026-12-01', ml: 500 }], habitLog: [], notes: [{ id: 'n', text: 'a', updatedAt: 1 }] };
  const local = { water: [{ date: '2026-12-01', ml: 750 }], habitLog: [{ habitId: 'h', date: '2026-12-01' }], notes: [{ id: 'n', text: 'yerel', updatedAt: 5 }] };
  const remote = { water: [{ date: '2026-12-01', ml: 500 }, { date: '2026-12-02', ml: 250 }], habitLog: [{ habitId: 'h', date: '2026-12-01' }], notes: [{ id: 'n', text: 'uzak', updatedAt: 9 }] };
  const m = Sync.merge(base, local, remote);
  assert.deepStrictEqual(m.water, [{ date: '2026-12-01', ml: 750 }, { date: '2026-12-02', ml: 250 }]);
  assert.strictEqual(m.habitLog.length, 1);
  assert.strictEqual(m.notes[0].text, 'uzak'); // daha yeni düzenleme kazanır
});

t('5.1: eklenen kalemler ve silinen temel kalemler cihazlar arasında birleşir', () => {
  const base = { cats: [], settings: { hiddenCats: [] } };
  const local = { cats: [{ id: 'k-1', name: 'Kira', icon: 'ev', deleted: false }], settings: { hiddenCats: ['sigara'] } };
  const remote = { cats: [{ id: 'k-2', name: 'Sağlık', icon: 'ilac', deleted: false }], settings: { hiddenCats: ['keyfi'] } };
  const m = Sync.merge(base, local, remote);
  assert.deepStrictEqual(m.cats.map(c => c.id), ['k-1', 'k-2']);
  assert.deepStrictEqual(m.settings.hiddenCats.slice().sort(), ['keyfi', 'sigara']);
  // bir cihazda geri getirilen kalem diğerinde gizli kalmasın
  const m2 = Sync.merge({ settings: { hiddenCats: ['sigara'] } }, { settings: { hiddenCats: [] } }, { settings: { hiddenCats: ['sigara'] } });
  assert.deepStrictEqual(m2.settings.hiddenCats, []);
});

t('ilk eşitlemede depodaki ayarlar kazanır, kayıtlar birleşir; kilit cihazda kalır', () => {
  const local = { settings: { theme: 'onyx', startDay: 10, pin: null }, expenses: [{ id: 'x', amount: 1 }] };
  const remote = { settings: { theme: 'mono', startDay: 15, pin: { salt: 's', hash: 'h' } }, expenses: [{ id: 'y', amount: 2 }] };
  const m = Sync.merge(null, local, remote);
  assert.strictEqual(m.settings.theme, 'mono');
  assert.strictEqual(m.settings.startDay, 15);
  assert.strictEqual(m.settings.pin, null);
  assert.strictEqual(m.expenses.length, 2);
});

t('anahtar sırası farklı olsa da aynı kabul edilir', () => {
  assert.ok(Sync.same({ a: 1, b: [1, { x: 1, y: 2 }] }, { b: [1, { y: 2, x: 1 }], a: 1 }));
  assert.ok(!Sync.same({ a: 1 }, { a: 2 }));
});

t('şifreleme: doğru parola açar, yanlışı açamaz', async () => {
  const salt = new Uint8Array(16).fill(7);
  const key = await Sync.deriveKey('gizli-parola', salt);
  const data = { app: 'duzenim', expenses: Array.from({ length: 200 }, (_, i) => ({ id: `e${i}`, note: 'market alışverişi', amount: i })) };
  const file = await Sync.seal(data, key, salt);
  assert.strictEqual(file.z, true);
  assert.ok(!JSON.stringify(file).includes('market'));
  assert.deepStrictEqual(await Sync.unseal(file, key), data);
  const wrong = await Sync.deriveKey('baska', salt);
  await assert.rejects(() => Sync.unseal(file, wrong), e => e.code === 'parola');
});

/* Sahte GitHub: depo + içerik uç noktaları, sha denetimi */
function fakeGitHub(opts) {
  const o = Object.assign({ private: true, token: 'tok' }, opts);
  const store = { sha: null, content: null, puts: 0 };
  const json = (status, body) => ({ status, ok: status >= 200 && status < 300, json: async () => body });
  const fetchFn = async (url, init) => {
    init = init || {};
    if ((init.headers || {}).Authorization !== `Bearer ${o.token}`) return json(401, {});
    if (url.endsWith('/repos/isaemir/veri')) return json(200, { private: o.private, permissions: { push: true } });
    if (url.endsWith(`/contents/${Sync.FILE}`)) {
      if (!init.method) return store.sha ? json(200, { sha: store.sha, content: store.content.replace(/(.{60})/g, '$1\n') }) : json(404, {});
      const body = JSON.parse(init.body);
      if ((body.sha || null) !== store.sha) return json(409, {});
      store.puts++;
      store.sha = `sha${store.puts}`;
      store.content = body.content;
      return json(200, { content: { sha: store.sha } });
    }
    return json(404, {});
  };
  return { fetchFn, store };
}

t('kurulum ve iki cihaz arasında eşitleme', async () => {
  const gh = fakeGitHub();
  const cfgA = await Sync.connect({ owner: 'isaemir', repo: 'veri', token: 'tok', pass: 'parola123', fetch: gh.fetchFn });
  assert.strictEqual(cfgA.hasRemote, false);
  const r1 = await Sync.syncOnce({ cfg: cfgA, base: null, local: { expenses: [{ id: 'a', amount: 1 }] }, fetch: gh.fetchFn });
  assert.ok(r1.pushed);
  assert.strictEqual(gh.store.puts, 1);
  // ikinci cihaz aynı parolayla bağlanır
  const cfgB = await Sync.connect({ owner: 'isaemir', repo: 'veri', token: 'tok', pass: 'parola123', fetch: gh.fetchFn });
  assert.strictEqual(cfgB.hasRemote, true);
  assert.strictEqual(cfgB.salt, cfgA.salt);
  const r2 = await Sync.syncOnce({ cfg: cfgB, base: null, local: { expenses: [{ id: 'b', amount: 2 }] }, fetch: gh.fetchFn });
  assert.deepStrictEqual(r2.merged.expenses.map(x => x.id).sort(), ['a', 'b']);
  // birinci cihaz geri gelince ikincinin kaydını alır, değişiklik yoksa yazmaz
  const r3 = await Sync.syncOnce({ cfg: cfgA, base: r1.merged, local: r1.merged, fetch: gh.fetchFn });
  assert.deepStrictEqual(r3.merged.expenses.map(x => x.id).sort(), ['a', 'b']);
  assert.strictEqual(r3.pushed, false);
  assert.ok(r3.changed);
  // yanlış parola ve hatalı anahtar
  await assert.rejects(() => Sync.connect({ owner: 'isaemir', repo: 'veri', token: 'tok', pass: 'yanlis', fetch: gh.fetchFn }), e => e.code === 'parola');
  await assert.rejects(() => Sync.connect({ owner: 'isaemir', repo: 'veri', token: 'kotu', pass: 'parola123', fetch: gh.fetchFn }), e => e.code === 'token');
  await assert.rejects(() => Sync.connect({ owner: 'isaemir', repo: 'yok', token: 'tok', pass: 'x', fetch: gh.fetchFn }), e => e.code === 'depo');
});

t('herkese açık depo reddedilir, ağ hatası anlaşılır', async () => {
  const gh = fakeGitHub({ private: false });
  await assert.rejects(() => Sync.connect({ owner: 'isaemir', repo: 'veri', token: 'tok', pass: 'p', fetch: gh.fetchFn }), e => e.code === 'acik');
  const down = async () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(() => Sync.connect({ owner: 'isaemir', repo: 'veri', token: 'tok', pass: 'p', fetch: down }), e => e.code === 'ag');
});

(async () => {
  for (const [name, fn] of tests) {
    try { await fn(); passed++; } catch (e) { console.error('FAIL:', name); throw e; }
  }
  console.log(`Eşitleme testleri geçti (${passed})`);
})().catch(e => { console.error(e); process.exit(1); });
