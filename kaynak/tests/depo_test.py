"""5.4 veri güvenliği: büyük depo (IndexedDB), anında kopya (localStorage), eski sürümden taşıma,
pencereler arası haber, yazılamayınca uyarı, okunamayınca üstüne yazmama ve fişlerin yedeğe girmesi."""
import base64
import json
import pathlib
import re
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
PORT = 8791
URL = f'http://localhost:{PORT}/index.html'
SEED = json.loads((ROOT / 'tests' / 'seed.json').read_text(encoding='utf-8'))
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
APP_VER = re.search(r"APP_VERSION = '([^']+)'", (ROOT / 'src' / 'app' / '00-base.js').read_text(encoding='utf-8')).group(1)

errors = []
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)

IDB_GET = """k => new Promise((res, rej) => { const r = indexedDB.open('lc-veri', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readonly'); const g = tx.objectStore('kv').get(k);
    g.onsuccess = () => { db.close(); res(g.result === undefined ? null : g.result); }; g.onerror = () => rej(g.error); };
  r.onerror = () => rej(r.error); })"""
IDB_PUT = """([k, v]) => new Promise((res, rej) => { const r = indexedDB.open('lc-veri', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => { const db = r.result; const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k);
    tx.oncomplete = () => { db.close(); res(true); }; tx.onerror = () => rej(tx.error); };
  r.onerror = () => rej(r.error); })"""


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ✓', msg)


def context(browser, seed=None, extra=None, desktop=True):
    if desktop:
        ctx = browser.new_context(viewport={'width': 1280, 'height': 860}, locale='tr-TR', timezone_id='Europe/Istanbul')
    else:
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True, locale='tr-TR', timezone_id='Europe/Istanbul')
    ctx.add_init_script("try { if (!localStorage.getItem('lc.seen.v1')) localStorage.setItem('lc.seen.v1', '" + APP_VER + "'); } catch (e) {}")
    if seed is not None:
        ctx.add_init_script(f"if (!sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1'); localStorage.setItem('duzenim.data.v1', {json.dumps(json.dumps(seed))}); }}")
    ctx.add_init_script("""window.__saved = [];
      window.showSaveFilePicker = async o => ({ createWritable: async () => { const parts = []; return { write: async b => parts.push(b), close: async () => {
        const blob = new Blob(parts); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x);
        window.__saved.push({ name: o.suggestedName, b64: btoa(s) }); } }; } });""")
    if extra:
        ctx.add_init_script(extra)
    return ctx


def watch(page, tag, allow=()):
    def con(m):
        if m.type == 'error' and 'Failed to load resource' not in m.text and not any(a in m.text for a in allow):
            errors.append(f'[{tag}] console: {m.text}')
    page.on('console', con)
    page.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))


def enter(page):
    page.wait_for_selector('#intro', state='hidden', timeout=12000)


def toast(page):
    page.wait_for_selector('#toast.show', timeout=4000)
    text = page.text_content('#toast')
    page.evaluate("document.getElementById('toast').className = 'toast'")
    return text


def add_expense(page, amount, note, cat='keyfi'):
    page.click('#tabbar [data-tab="kasa"]')
    page.click('[data-action="add-expense"]')
    page.fill('#f-amount', str(amount))
    page.click(f'#sheet-root .cat-pick[data-cat="{cat}"]')
    page.fill('#f-note', note)
    page.click('[data-action="save-expense"]')
    toast(page)


try:
    with sync_playwright() as p:
        browser = p.chromium.launch()

        print('1) Eski sürümden (yalnız localStorage) büyük depoya taşıma')
        ctx = context(browser, seed=SEED, extra="localStorage.setItem('lc.sync.base.v1', JSON.stringify({ app: 'duzenim', expenses: [] }));")
        page = ctx.new_page()
        watch(page, 'tasima')
        page.goto(URL)
        enter(page)
        page.evaluate('LCApp.flush()')
        row = page.evaluate(IDB_GET, 'data')
        check(row and json.loads(row['json'])['expenses'] and len(json.loads(row['json'])['expenses']) == len(SEED['expenses']), 'kayıtlar IndexedDB’ye taşındı')
        at = page.evaluate("Number(localStorage.getItem('lc.data.at'))")
        check(at == row['at'] and at > 0, 'iki kopyanın damgası aynı')
        check(page.evaluate("localStorage.getItem('lc.depo')") == 'idb', 'taşındığı işaretlendi')
        page.wait_for_timeout(300)
        base = page.evaluate(IDB_GET, 'base')
        check(base and json.loads(base['json'])['app'] == 'duzenim', 'eşitleme geçmişi de büyük depoya taşındı')
        check(page.evaluate("localStorage.getItem('lc.sync.base.v1')") is None, 'eski geçmiş localStorage’dan silindi (yer açıldı)')
        st = page.evaluate('LCApp.depo()')
        check(st['idb'] and st['ls'] and not st['saveError'] and not st['loadError'], 'büyük depo ve anında kopya açık')

        print('2) Her kayıt iki yere; büyük depodaki daha yeni kayıt kazanır')
        add_expense(page, 77, 'Depo testi')
        check(any(e['note'] == 'Depo testi' for e in json.loads(page.evaluate("localStorage.getItem('duzenim.data.v1')"))['expenses']), 'kayıt anında localStorage’da')
        page.evaluate('LCApp.flush()')
        row = page.evaluate(IDB_GET, 'data')
        check('Depo testi' in row['json'], 'kayıt büyük depoda')
        newer = json.loads(row['json'])
        newer['expenses'] = [e for e in newer['expenses'] if e['note'] != 'Depo testi']
        newer['expenses'].append({'id': 'idb-yeni', 'date': newer['expenses'][0]['date'], 'cat': 'keyfi', 'amount': 4200, 'note': 'Büyük depodan', 'createdAt': 1})
        page.evaluate(IDB_PUT, ['data', {'json': json.dumps(newer), 'at': row['at'] + 1000}])
        page.reload()
        enter(page)
        d = page.evaluate('LCApp.data()')
        check(any(e['note'] == 'Büyük depodan' for e in d['expenses']) and not any(e['note'] == 'Depo testi' for e in d['expenses']), 'damgası yeni olan kopya açıldı')
        check(any(e['note'] == 'Büyük depodan' for e in json.loads(page.evaluate("localStorage.getItem('duzenim.data.v1')"))['expenses']), 'geride kalan anında kopya tamamlandı')

        print('3) localStorage dolunca büyük depoyla devam')
        page.evaluate("""() => { const orig = Storage.prototype.setItem; window.__lsFull = true;
          Storage.prototype.setItem = function (k, v) { if (window.__lsFull && k === 'duzenim.data.v1') { const e = new Error('dolu'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); }; }""")
        add_expense(page, 55, 'Yalnız büyük depoda')
        page.evaluate('LCApp.flush()')
        check(page.evaluate("localStorage.getItem('duzenim.data.v1')") is None, 'yanıltmasın diye eski anında kopya silindi')
        check('Yalnız büyük depoda' in page.evaluate(IDB_GET, 'data')['json'], 'kayıt büyük depoda duruyor')
        check(not page.evaluate('LCApp.depo()')['saveError'], 'kullanıcıya hata gösterilmedi')
        page.reload()
        enter(page)
        check(any(e['note'] == 'Yalnız büyük depoda' for e in page.evaluate('LCApp.data()')['expenses']), 'yeniden açınca kayıt büyük depodan geldi')
        ctx.close()

        print('4) Bilgisayarda hızlı ekleme penceresi ana pencereye haber veriyor')
        ctx = context(browser, seed=SEED)
        main = ctx.new_page()
        watch(main, 'ana')
        main.goto(URL)
        enter(main)
        main.click('#tabbar [data-tab="kasa"]') if main.is_visible('#tabbar [data-tab="kasa"]') else None
        quick = ctx.new_page()
        watch(quick, 'hizli')
        quick.goto(URL.replace('index.html', 'index.html?quick=1'))
        quick.wait_for_selector('#qa')
        quick.fill('#qa', '312 kırtasiye')
        quick.click('.quick .cat-pick[data-cat="ekstra"]')
        quick.press('#qa', 'Enter')
        quick.wait_for_function("document.getElementById('qa-preview').classList.contains('ok')", timeout=5000)
        main.wait_for_function("LCApp.data().expenses.some(e => e.note === 'kırtasiye')", timeout=5000)
        check(True, 'ana pencere yeni harcamayı aldı')
        check(main.evaluate("LCApp.data().expenses.filter(e => e.note === 'kırtasiye').length") == 1, 'harcama bir kez eklendi')
        ctx.close()

        print('5) İki depo da yazılamazsa uyarı')
        ctx = context(browser, seed=SEED)
        page = ctx.new_page()
        watch(page, 'dolu', allow=('dolu',))
        page.goto(URL)
        enter(page)
        page.evaluate("""() => { const orig = Storage.prototype.setItem;
          Storage.prototype.setItem = function (k, v) { if (k === 'duzenim.data.v1') { const e = new Error('dolu'); e.name = 'QuotaExceededError'; throw e; } return orig.call(this, k, v); };
          const put = IDBObjectStore.prototype.put;
          IDBObjectStore.prototype.put = function (v, k) { if (k === 'data') throw Object.assign(new Error('dolu'), { name: 'QuotaExceededError' }); return put.call(this, v, k); }; }""")
        page.click('#tabbar [data-tab="kasa"]')
        page.click('[data-action="add-expense"]')
        page.fill('#f-amount', '10')
        page.click('#sheet-root .cat-pick[data-cat="keyfi"]')
        page.click('[data-action="save-expense"]')
        page.wait_for_function('LCApp.depo().saveError', timeout=5000)
        page.wait_for_timeout(400)
        page.click('#tabbar [data-tab="kasa"]')
        check('kaydedilemedi' in page.text_content('#view'), 'Kasa’da kaydedilemedi uyarısı ve yedek düğmesi var')
        ctx.close()

        print('6) Büyük depo okunamazsa boş veriyle üstüne yazılmıyor')
        ctx = context(browser, seed=None, extra="""localStorage.setItem('lc.depo', 'idb');
          const realOpen = IDBFactory.prototype.open;
          IDBFactory.prototype.open = function (name, v) { if (name === 'lc-veri') { return { set onsuccess(f) {}, set onerror(f) {}, set onupgradeneeded(f) {} }; } return realOpen.call(this, name, v); };""")
        page = ctx.new_page()
        watch(page, 'okunamadi')
        page.goto(URL)
        page.wait_for_selector('#dialog-root.open', timeout=15000)
        check('açılamadı' in page.text_content('#dialog-root'), 'kayıtların açılamadığı söyleniyor, yeniden dene öneriliyor')
        page.click('#dialog-root [data-dlg="0"]')
        st = page.evaluate('LCApp.depo()')
        check(st['loadError'], 'kayıt durduruldu (boş veri yazılmayacak)')
        check(page.evaluate("localStorage.getItem('duzenim.data.v1')") is None, 'hiçbir şey yazılmadı')
        ctx.close()

        print('7) Fiş fotoğrafları yedeğe giriyor ve geri geliyor')
        ctx = context(browser, seed={})
        page = ctx.new_page()
        watch(page, 'fis')
        page.goto(URL)
        enter(page)
        page.click('#tabbar [data-tab="kasa"]')
        page.click('[data-action="add-expense"]')
        page.fill('#f-amount', '640')
        page.click('#sheet-root .cat-pick[data-cat="yakit"]')
        page.fill('#f-note', 'Fişli masraf')
        page.check('#f-work')
        page.wait_for_selector('[data-action="receipt-pick"]')
        page.set_input_files('#receipt-file', files=[{'name': 'fis.png', 'mimeType': 'image/png', 'buffer': PNG}])
        page.wait_for_selector('.receipt img')
        page.click('[data-action="save-expense"]')
        toast(page)
        page.wait_for_timeout(300)
        page.evaluate("document.querySelector('[data-tab=\"ayarlar\"]') ? document.querySelector('[data-tab=\"ayarlar\"]').click() : null")
        page.wait_for_timeout(200)
        if not page.is_visible('[data-action="backup"]'):
            page.click('#menu-btn')
            page.click('#menu [data-tab="ayarlar"]')
        check('Büyük depo' in page.text_content('#set-veri') and '1 fiş fotoğrafı' in page.text_content('#set-veri'), 'Ayarlar’da depolama satırı görünüyor')
        page.click('[data-action="backup"]')
        msg = toast(page)
        check('1 fiş fotoğrafı dahil' in msg, 'yedek fişle birlikte hazır')
        saved = page.evaluate('window.__saved[0]')
        backup = json.loads(base64.b64decode(saved['b64']).decode('utf-8'))
        eid = backup['expenses'][0]['id']
        check(backup['receipts'][eid]['b64'] and backup['receipts'][eid]['type'].startswith('image/'), 'yedek dosyasında fotoğraf var')
        photo_len = len(base64.b64decode(backup['receipts'][eid]['b64']))
        pathlib.Path('/tmp/depo-backup.json').write_text(json.dumps(backup), encoding='utf-8')
        page.evaluate("""() => new Promise(res => { const r = indexedDB.open('lc-fisler', 1); r.onsuccess = () => { const tx = r.result.transaction('p', 'readwrite'); tx.objectStore('p').clear(); tx.oncomplete = () => { r.result.close(); res(); }; }; })""")
        page.set_input_files('#restore-file', '/tmp/depo-backup.json')
        page.wait_for_selector('#dialog-root.open')
        check('1 fiş fotoğrafı' in page.text_content('#dialog-root'), 'geri yüklemede fiş sayısı gösteriliyor')
        page.click('#dialog-root [data-dlg="1"]')
        msg = toast(page)
        check('1 fiş fotoğrafı' in msg, 'fiş geri yüklendi')
        n = page.evaluate("""id => new Promise(res => { const r = indexedDB.open('lc-fisler', 1); r.onsuccess = () => { const g = r.result.transaction('p').objectStore('p').get(id); g.onsuccess = () => { r.result.close(); res(g.result ? g.result.size : 0); }; }; })""", eid)
        check(n == photo_len and n > 0, 'fotoğraf cihaza aynen yazıldı')
        ctx.close()

        browser.close()
finally:
    server.terminate()

if errors:
    print('\nTarayıcı hataları:')
    for e in errors:
        print(' ', e)
    sys.exit(1)
print('\nDepo testleri tamam, tarayıcı hatası yok.')
