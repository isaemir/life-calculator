"""Sürüm 5 özellikleri: düzenli ödemeler, iş masrafları, altın birikimi, ajanda, arama ve kısayollar,
bilgisayar düzeni, hızlı ekleme, bilgisayar programı köprüsü ve cihazlar arası eşitleme (sahte GitHub ile)."""
import base64
import io
import json
import re
import urllib.parse
import pathlib
import subprocess
import sys
import time
import zipfile

import openpyxl
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
SHOTS = ROOT / 'shots'
SHOTS.mkdir(exist_ok=True)
PORT = 8783
URL = f'http://localhost:{PORT}/index.html'
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 '
             '(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')
SEED = json.loads((ROOT / 'tests' / 'seed.json').read_text(encoding='utf-8'))
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')

errors = []
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ✓', msg)


APP_VER = re.search(r"APP_VERSION = '([^']+)'", (pathlib.Path(__file__).resolve().parent.parent / 'src' / 'app' / '00-base.js').read_text(encoding='utf-8')).group(1)

def phone(browser, seed=None, extra=None):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                              user_agent=IPHONE_UA, locale='tr-TR', timezone_id='Europe/Istanbul', accept_downloads=True)
    ctx.add_init_script("Object.defineProperty(navigator, 'standalone', { get: () => true });")
    ctx.add_init_script("try { if (!localStorage.getItem('lc.seen.v1')) localStorage.setItem('lc.seen.v1', '" + APP_VER + "'); } catch (e) {}")
    if seed is not None:
        ctx.add_init_script(f"if (!localStorage.getItem('duzenim.data.v1')) localStorage.setItem('duzenim.data.v1', {json.dumps(json.dumps(seed))});")
    if extra:
        ctx.add_init_script(extra)
    return ctx


def desktop(browser, w=1440, h=900, seed=None, extra=None):
    ctx = browser.new_context(viewport={'width': w, 'height': h}, locale='tr-TR', timezone_id='Europe/Istanbul', accept_downloads=True)
    ctx.add_init_script("try { if (!localStorage.getItem('lc.seen.v1')) localStorage.setItem('lc.seen.v1', '" + APP_VER + "'); } catch (e) {}")
    if seed is not None:
        ctx.add_init_script(f"if (!localStorage.getItem('duzenim.data.v1')) localStorage.setItem('duzenim.data.v1', {json.dumps(json.dumps(seed))});")
    # Farklı kaydet penceresi yerine dosyayı yakala
    ctx.add_init_script("""window.__saved = [];
      window.showSaveFilePicker = async o => ({ createWritable: async () => { const parts = []; return { write: async b => parts.push(b), close: async () => {
        const blob = new Blob(parts); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x);
        window.__saved.push({ name: o.suggestedName, b64: btoa(s) }); } }; } });""")
    if extra:
        ctx.add_init_script(extra)
    return ctx


def watch(page, tag):
    page.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{tag}] console: {m.text}'))
    page.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))


def toast(page):
    page.wait_for_selector('#toast.show', timeout=3000)
    text = page.text_content('#toast')
    page.evaluate("document.getElementById('toast').className = 'toast'")
    return text


def enter(page):
    # 5.3: açılış ekranı dokunmadan kendiliğinden kapanır
    page.wait_for_selector('#intro', state='hidden', timeout=8000)


def tab(page, name):
    # 5.4: telefonda Asistan tam ekran; alt çubuk gizli, geri okuyla çıkılır
    if page.is_visible('.ai-back') and not page.is_visible('#tabbar'):
        page.click('.ai-back')
        page.wait_for_timeout(80)
    if name == 'ayarlar':
        if page.is_visible('#tabbar [data-tab="ayarlar"]'):
            page.click('#tabbar [data-tab="ayarlar"]')
        else:
            page.click('#menu-btn')
            page.click('#menu [data-tab="ayarlar"]')
    else:
        page.click(f'#tabbar [data-tab="{name}"]')
    page.wait_for_timeout(80)


def close(page):
    page.click('#sheet-root .sheet [data-action="close-sheet"]')
    page.wait_for_timeout(350)


def data(page):
    return json.loads(page.evaluate("localStorage.getItem('duzenim.data.v1')"))


def today(page):
    return page.evaluate("(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()")


try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        print('1) Düzenli ödemeler')
        ctx = phone(browser, seed={})
        page = ctx.new_page()
        watch(page, 'duzenli')
        page.goto(URL)
        enter(page)
        tab(page, 'kasa')
        page.click('[data-action="add-income"]')
        page.fill('#f-amount', '30000')
        page.click('.seg-btn[data-type="maas"]')
        page.click('[data-action="save-income"]')
        toast(page)
        check(page.locator('#recurring').count() == 1 and 'kendiliğinden' in page.text_content('#recurring'), 'Kasa’da düzenli ödemeler kartı var')
        page.click('[data-action="rec-add"]')
        page.fill('#r-name', 'Kira')
        page.fill('#f-amount', '15000')
        page.click('#sheet-root .cat-pick[data-cat="fatura"]')
        day = int(today(page)[8:])
        page.select_option('#r-day', str(day))
        page.check('#r-now')
        page.click('[data-action="rec-save"]')
        check('kasaya eklendi' in toast(page), 'bugünkü ödeme hemen kasaya eklendi')
        d = data(page)
        check(len(d['recurring']) == 1 and any(e.get('recurringId') == d['recurring'][0]['id'] for e in d['expenses']), 'düzenli ödeme ve kaydı oluştu')
        check('düzenli' in page.text_content('#movements'), 'hareketlerde "düzenli" yazıyor')
        check('₺15.000 / ay' in page.text_content('#recurring'), 'aylık toplam görünüyor')
        page.reload()
        enter(page)
        check(len([e for e in data(page)['expenses'] if e.get('recurringId')]) == 1, 'yeniden açınca aynı ay için ikinci kez eklenmiyor')
        tab(page, 'kasa')
        page.click('.rec-row')
        page.uncheck('#r-active')
        page.click('[data-action="rec-save"]')
        toast(page)
        check(page.locator('.rec-row.off').count() == 1, 'durdurulan ödeme soluk görünüyor')
        ctx.close()

        print('2) İş masrafı, fiş fotoğrafı ve masraf formu')
        ctx = desktop(browser, w=1280, h=860, seed={})
        page = ctx.new_page()
        watch(page, 'is')
        page.goto(URL)
        enter(page)
        tab(page, 'kasa')
        page.click('[data-action="add-expense"]')
        page.fill('#f-amount', '1250')
        page.click('#sheet-root .cat-pick[data-cat="yakit"]')
        page.fill('#f-note', 'Müşteri ziyareti Bursa')
        page.check('#f-work')
        page.wait_for_selector('[data-action="receipt-pick"]')
        page.set_input_files('#receipt-file', files=[{'name': 'fis.png', 'mimeType': 'image/png', 'buffer': PNG}])
        page.wait_for_selector('.receipt img')
        page.click('[data-action="save-expense"]')
        toast(page)
        page.wait_for_timeout(400)
        d = data(page)
        e = d['expenses'][0]
        check(e.get('work') and e.get('receipt'), 'harcama iş masrafı ve fişli kaydedildi')
        check('₺1.250' in page.text_content('#work') and 'alacağın' in page.text_content('#work'), 'İş masrafları kartında alacak görünüyor')
        page.click('[data-action="work-report"]')
        page.click('[data-action="work-export"]')
        page.wait_for_function('window.__saved.length > 0', timeout=5000)
        saved = page.evaluate('window.__saved[0]')
        z = zipfile.ZipFile(io.BytesIO(base64.b64decode(saved['b64'])))
        names = z.namelist()
        check(saved['name'].endswith('.zip') and 'Masraf formu.xlsx' in names and any(n.startswith('fisler/') for n in names), 'masraf formu fişlerle birlikte zip olarak indi')
        wb = openpyxl.load_workbook(io.BytesIO(z.read('Masraf formu.xlsx')))
        ws = wb.active
        vals = [c for row in ws.iter_rows(values_only=True) for c in row if c is not None]
        check('Müşteri ziyareti Bursa' in vals and 1250 in vals, 'Excel’de masraf satırı ve tutarı var')
        page.click('[data-action="work-paid"]')
        page.click('#dialog-root [data-dlg="1"]')
        toast(page)
        check(data(page)['expenses'][0].get('workPaid') is True, 'ödendi olarak işaretlendi')
        close(page)

        print('3) Bilgisayar düzeni ve klavye')
        page.wait_for_timeout(400)
        box = page.locator('#tabbar').bounding_box()
        check(box['width'] < 260 and box['height'] > 700, 'geniş ekranda sekmeler solda dikey menü')
        check(page.is_visible('#tabbar [data-tab="ayarlar"]'), 'Ayarlar yan menüde')
        cards = page.evaluate("[...document.querySelectorAll('#view > .card')].map(c => Math.round(c.getBoundingClientRect().left))")
        check(len(set(cards)) >= 2, 'kartlar iki sütuna yayılıyor')
        page.screenshot(path=str(SHOTS / 'pc-kasa.png'))
        page.keyboard.press('Control+h')
        page.wait_for_selector('#sheet-root.open #f-amount')
        sb = page.locator('#sheet-root .sheet').bounding_box()
        check(sb['x'] > 300 and sb['y'] > 20, 'pencereler ortada açılıyor')
        page.keyboard.press('Escape')
        page.wait_for_timeout(350)
        page.keyboard.press('Alt+2')
        page.wait_for_timeout(300)
        check(page.text_content('#view h1') == 'Ajanda', 'Alt+2 Ajanda’ya geçiyor')
        page.keyboard.press('Control+k')
        page.wait_for_selector('#q')
        page.keyboard.type('musteri')
        page.wait_for_timeout(150)
        check('Müşteri ziyareti Bursa' in page.text_content('#search-results'), 'arama Türkçe harfsiz yazınca da buluyor')
        page.keyboard.press('Enter')
        page.wait_for_selector('#sheet-root.open #f-work')
        check(page.input_value('#f-amount') in ('1.250', '1250'), 'Enter ilk sonucu açıyor (harcama)')
        page.keyboard.press('Escape')
        ctx.close()

        print('4) Altın birikimi ve kur')
        truncgil = {'USD': {'Buying': 50.9, 'Selling': 51.0}, 'EUR': {'Buying': 55.2, 'Selling': 55.3}, 'GRA': {'Buying': 6190, 'Selling': 6200}}
        ctx = phone(browser, seed={'incomes': [{'id': 'i1', 'date': '2026-12-01', 'type': 'maas', 'amount': 5000000}], 'settings': {'startDay': 1}})
        ctx.route('https://finans.truncgil.com/**', lambda r: r.fulfill(status=200, content_type='application/json', headers={'Access-Control-Allow-Origin': '*'}, body=json.dumps(truncgil)))
        page = ctx.new_page()
        watch(page, 'altin')
        page.goto(URL)
        enter(page)
        tab(page, 'kasa')
        page.click('[data-action="goal-add"]')
        page.fill('#g-name', 'Altın birikimi')
        page.click('[data-action="goal-unit"][data-unit="XAU"]')
        page.fill('#g-units', '50')
        page.click('[data-action="goal-save"]')
        page.wait_for_selector('#gm-units')
        page.wait_for_timeout(600)
        page.click('[data-action="rates-refresh"]')
        toast(page)
        page.fill('#gm-units', '2')
        page.wait_for_timeout(100)
        check(page.input_value('#f-amount') in ('12.400', '12400'), 'gram yazınca TL karşılığı kurdan doldu')
        bal_before = page.text_content('#hero-amount')
        page.click('[data-action="goal-deposit"]')
        check('2 g alındı' in toast(page), '2 gram altın alındı')
        d = data(page)
        check(d['goals'][0]['unit'] == 'XAU' and d['goalMoves'][0]['units'] == 200 and d['goalMoves'][0]['amount'] == 1240000, 'birikim gram ve TL olarak kaydedildi')
        close(page)
        page.wait_for_timeout(1300)
        check('2 g' in page.text_content('#goals') and 'gram altın' in page.text_content('#goals').lower(), 'hedef kartında gram görünüyor')
        check(page.text_content('#hero-amount') != bal_before, 'kasadan TL düştü')
        ctx.close()

        print('5) Ajanda, önemli günler ve Bugün')
        seed = json.loads(json.dumps(SEED))
        ctx = phone(browser, seed=seed)
        page = ctx.new_page()
        watch(page, 'ajanda')
        page.goto(URL)
        enter(page)
        t = today(page)
        tab(page, 'ajanda')
        check(page.text_content('#view h1') == 'Ajanda', 'Ajanda sekmesi açıldı')
        check(page.locator('#ag-cal .ag-dot').count() > 3, 'takvimde kayıtlı günler noktalı')
        page.click('[data-action="ev-add"] >> nth=0')
        page.click('[data-action="ev-kind"][data-kind="dogum"]')
        page.fill('#ev-title', 'Annemin doğum günü')
        nxt = page.evaluate(f"(() => {{ const d = new Date('{t}T12:00:00'); d.setDate(d.getDate() + 2); return '1965' + d.toISOString().slice(4, 10); }})()")
        page.fill('#ev-date', nxt)
        page.click('[data-action="ev-save"]')
        check('2 gün sonra' in toast(page), 'doğum günü kaydedildi, kaç gün kaldığı yazıyor')
        check('yaş günü' in page.text_content('#events'), 'kaç yaşına gireceği yazıyor')
        tab(page, 'bugun')
        check('Annemin doğum günü' in page.text_content('#view') and 'Yaklaşanlar' in page.text_content('#view'), 'Bugün ekranında yaklaşan önemli gün var')
        tab(page, 'ajanda')
        page.click(f'#ag-cal [data-date="{t}"]')
        page.click('[data-action="ag-add-todo"]')
        page.fill('#td-title', 'Teklif gönder')
        check(page.input_value('#td-date') == t, 'Ajandadan eklenen işin tarihi seçili gün')
        page.click('[data-action="todo-save"]')
        toast(page)
        check('Teklif gönder' in page.text_content('#ag-day'), 'iş o günün listesinde')
        page.click('#ag-day .ag-row[data-kind="todo"] >> nth=0')
        page.wait_for_selector('#sheet-root.open #td-title')
        check(page.text_content('#view h1') == 'Yapılacaklar', 'ajandadaki kayda dokununca kendi sekmesinde açılıyor')
        close(page)
        page.wait_for_timeout(300)
        page.click('.search-btn')
        page.fill('#q', 'annemin')
        page.wait_for_timeout(150)
        check(page.locator('#search-results .ag-row').count() == 1, 'üstteki büyüteçle arama açılıyor')
        page.click('#search-results .ag-row')
        page.wait_for_selector('#ev-title')
        check(page.input_value('#ev-title') == 'Annemin doğum günü', 'arama sonucu kaydı açıyor')
        close(page)
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / 'ajanda.png'))
        ctx.close()

        print('6) Bilgisayar programı köprüsü ve hızlı ekleme')
        calls = []

        def api(route):
            req = route.request
            if req.headers.get('x-lc-token') != 'tok':
                return route.fulfill(status=403, body='')
            path = req.url.split(f':{PORT}')[1]
            calls.append((req.method, path, req.post_data))
            if path == '/api/rates':
                return route.fulfill(status=200, content_type='application/json', body=json.dumps({'USD': 51, 'EUR': 55.3, 'XAU': 6200, 'src': 'Truncgil'}))
            if path == '/api/autostart':
                return route.fulfill(status=200, content_type='application/json', body=json.dumps({'on': json.loads(req.post_data)['on']}))
            return route.fulfill(status=200, content_type='application/json', body='{}')
        pc = "window.LCDesktop = { token: 'tok', version: '1.0.0', autostart: false };"
        seed = json.loads(json.dumps(SEED))
        seed.setdefault('settings', {})['notify'] = {'on': True}
        ctx = desktop(browser, seed=seed, extra=pc)
        ctx.route(f'http://localhost:{PORT}/api/**', api)
        page = ctx.new_page()
        watch(page, 'pc')
        page.goto(URL)
        enter(page)
        page.wait_for_timeout(1800)
        sched = [c for c in calls if c[1] == '/api/schedule']
        check(sched and len(json.loads(sched[-1][2])) > 0, 'hatırlatmalar bilgisayar programına gönderildi')
        tab(page, 'ayarlar')
        check(page.locator('#pc-card').count() == 1, 'Ayarlar’da Bilgisayar uygulaması kartı var')
        page.click('#pc-card [data-change="pc-autostart"]')
        check('başlayacak' in toast(page), 'Windows’la başlatma açıldı')
        check(('POST', '/api/autostart', '{"on":true}') in calls, 'programa başlatma isteği gitti')
        tab(page, 'arac')
        page.click('#view .rem-row >> nth=0')
        page.click('[data-action="rem-ics"]')
        page.click('[data-action="ics-open"]')
        page.wait_for_timeout(500)
        opened = [c for c in calls if c[1] == '/api/open-file']
        check(opened and json.loads(opened[-1][2])['name'].endswith('.ics'), '"Takvimde aç" dosyayı bilgisayarın takvimiyle açıyor')
        close(page)
        page.wait_for_timeout(300)
        # hızlı ekleme penceresi aynı tarayıcıda ikinci sekme
        quick = ctx.new_page()
        watch(quick, 'hizli')
        quick.goto(URL + '?quick=1')
        quick.wait_for_selector('#qa')
        check(not quick.is_visible('#intro') and not quick.is_visible('#tabbar'), 'hızlı ekleme penceresi sade açılıyor')
        quick.fill('#qa', '250 market')
        check(quick.text_content('#qa-preview') == '₺250 · Evde Yemek · market', 'yazılan tutar ve kalem anlaşılıyor')
        quick.press('#qa', 'Enter')
        quick.wait_for_timeout(300)
        before = len([e for e in seed['expenses']])
        check(len(data(quick)['expenses']) == before + 1, 'Enter ile harcama kaydedildi')
        page.wait_for_timeout(300)
        tab(page, 'kasa')
        check('market' in page.text_content('#movements'), 'ana pencere yeni harcamayı hemen gösteriyor')
        quick.close()
        page.screenshot(path=str(SHOTS / 'pc-kasa-2.png'))
        ctx.close()

        print('7) Cihazlar arası eşitleme (sahte GitHub)')
        gh = {'sha': None, 'content': None, 'puts': 0}

        def github(route):
            req = route.request
            hdr = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS'}
            if req.method == 'OPTIONS':
                return route.fulfill(status=204, headers=hdr)
            if req.headers.get('authorization') != 'Bearer github_pat_TEST_1234567890':
                return route.fulfill(status=401, headers=hdr, body='{}')
            url = req.url
            if url.endswith('/repos/isaemir/life-calculator-veri'):
                return route.fulfill(status=200, headers=hdr, content_type='application/json', body=json.dumps({'private': True, 'permissions': {'push': True}}))
            if '/contents/' in url:
                if req.method == 'GET':
                    if not gh['sha']:
                        return route.fulfill(status=404, headers=hdr, body='{}')
                    return route.fulfill(status=200, headers=hdr, content_type='application/json', body=json.dumps({'sha': gh['sha'], 'content': gh['content']}))
                body = json.loads(req.post_data)
                if body.get('sha') != gh['sha']:
                    return route.fulfill(status=409, headers=hdr, body='{}')
                gh['puts'] += 1
                gh['sha'] = f"s{gh['puts']}"
                gh['content'] = body['content']
                return route.fulfill(status=200, headers=hdr, content_type='application/json', body=json.dumps({'content': {'sha': gh['sha']}}))
            return route.fulfill(status=404, headers=hdr, body='{}')

        def setup(pg):
            tab(pg, 'ayarlar')
            pg.click('[data-action="sync-setup"]')
            pg.fill('#sy-owner', 'isaemir')
            pg.fill('#sy-token', 'github_pat_TEST_1234567890')
            pg.fill('#sy-pass', 'gizli-parola-1')
            pg.click('[data-action="sync-connect"]')
            return toast(pg)

        ctx_a = phone(browser, seed=json.loads(json.dumps(SEED)))
        ctx_a.route('https://api.github.com/**', github)
        a = ctx_a.new_page()
        watch(a, 'esitleme-a')
        a.goto(URL)
        enter(a)
        check('Eşitlendi' in setup(a), 'iPhone eşitlemeyi kurdu ve verilerini gönderdi')
        check(gh['puts'] == 1 and 'market' not in base64.b64decode(gh['content']).decode(), 'depodaki dosya şifreli')
        ctx_b = desktop(browser, seed={})
        ctx_b.route('https://api.github.com/**', github)
        b = ctx_b.new_page()
        watch(b, 'esitleme-b')
        b.goto(URL)
        enter(b)
        msg = setup(b)
        check('değişiklikler geldi' in msg, 'bilgisayar bağlanınca iPhone’daki kayıtlar geldi')
        check(len(data(b)['expenses']) == len(SEED['expenses']), 'bütün harcamalar bilgisayarda')
        tab(b, 'kasa')
        b.click('[data-action="add-expense"]')
        b.fill('#f-amount', '99')
        b.click('#sheet-root .cat-pick[data-cat="keyfi"]')
        b.fill('#f-note', 'Bilgisayardan eklendi')
        b.click('[data-action="save-expense"]')
        toast(b)
        b.wait_for_function('document.body && !document.body.classList.contains("syncing")', timeout=3000)
        b.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        b.wait_for_timeout(7500)
        check(gh['puts'] >= 2, 'bilgisayardaki değişiklik birkaç saniyede gönderildi')
        tab(a, 'ayarlar')
        a.click('[data-action="sync-now"]')
        toast(a)
        check(any(e.get('note') == 'Bilgisayardan eklendi' for e in data(a)['expenses']), 'iPhone bilgisayarda eklenen harcamayı aldı')
        tab(a, 'ayarlar')
        check('Son eşitleme' in a.text_content('#sync-card') and 'az önce' in a.text_content('#sync-card'), 'Ayarlar’da son eşitleme zamanı görünüyor')
        ctx_a.close()
        ctx_b.close()

        print('8) 5.1: yeni harcama kalemi, silme ve geri getirme')
        ctx = phone(browser, seed=json.loads(json.dumps(SEED)))
        page = ctx.new_page()
        watch(page, 'kalem')
        page.goto(URL)
        enter(page)
        tab(page, 'kasa')
        page.click('[data-action="add-expense"]')
        page.fill('#f-amount', '12500')
        page.click('#sheet-root [data-action="nc-toggle"]')
        page.click('#nc-box [data-action="nc-add"]')
        check(page.text_content('#err-nc') == 'Kalemin adını yaz', 'adsız kalem eklenmiyor')
        page.fill('#nc-name', 'faturalar')
        page.click('#nc-box [data-action="nc-add"]')
        check(page.text_content('#err-nc') == 'Bu adda bir kalem zaten var', 'aynı adlı kalem eklenmiyor')
        page.fill('#nc-name', 'Kira')
        page.click('#nc-box [data-icon="ev"]')
        page.click('#nc-box [data-action="nc-add"]')
        page.wait_for_timeout(250)
        check(page.eval_on_selector('#sheet-root .cat-pick.sel', 'e => e.textContent.trim()') == 'Kira' and page.locator('#nc-box').count() == 0, 'yeni kalem eklenip hemen seçildi')
        page.click('[data-action="save-expense"]')
        page.wait_for_timeout(400)
        d = data(page)
        kira = next(c for c in d['cats'] if c['name'] == 'Kira')
        check(kira['icon'] == 'ev' and any(e['cat'] == kira['id'] and e['amount'] == 1250000 for e in d['expenses']), 'harcama yeni kaleme kaydedildi')
        check('Kira' in page.text_content('#view'), 'Kasa’daki kalem listesinde görünüyor')
        page.click('[data-action="cats-open"]')
        page.click('[data-action="cat-del"][data-id="sigara"]')
        check('Sigara kalemi silinsin mi?' in page.text_content('.dlg'), 'silmeden önce soruyor')
        page.click('[data-dlg="1"]')
        page.wait_for_timeout(400)
        check(data(page)['settings']['hiddenCats'] == ['sigara'] and page.locator('[data-action="cat-restore"][data-id="sigara"]').count() == 1, 'temel kalem silindi, geri getirilebilir listede')
        close(page)
        view = page.text_content('#view')
        check('Sigara' in view and 'silindi' in view, 'silinen kalemin eski harcamaları duruyor')
        page.click('[data-action="add-expense"]')
        check(page.locator('#sheet-root .cat-pick[data-cat="sigara"]').count() == 0, 'silinen kalem yeni harcamada çıkmıyor')
        close(page)
        check(page.evaluate("Plus.parseQuick('kira 15000').cat") == kira['id'], 'hızlı eklemede kalem adı tanınıyor')
        page.click('[data-action="cats-open"]')
        page.click('[data-action="cat-restore"][data-id="sigara"]')
        page.wait_for_timeout(300)
        check(data(page)['settings']['hiddenCats'] == [], 'temel kalem geri geldi')
        page.click(f'[data-action="cat-del"][data-id="{kira["id"]}"]')
        page.click('[data-dlg="1"]')
        page.wait_for_timeout(300)
        check(next(c for c in data(page)['cats'] if c['id'] == kira['id'])['deleted'] is True, 'kullanılmış kalem silinince geçmiş için saklanıyor')
        ctx.close()

        print('9) 5.2: Asistan sekmesi (Gemini sohbeti, sahte Gemini)')
        gem = {'calls': [], 'mode': 'ok'}
        GOOD = 'AQ.Ab8RN6TEST-key_0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKL'   # 2026'dan beri Google anahtarı AQ. ile başlıyor

        def sse(text):
            parts = [text[:5], text[5:]]
            return ''.join('data: ' + json.dumps({'candidates': [{'content': {'role': 'model', 'parts': [{'text': t}]}}]}) + '\r\n\r\n' for t in parts)

        def gemini(route):
            req = route.request
            hdr = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'}
            if req.method == 'OPTIONS':
                return route.fulfill(status=204, headers=hdr)
            if req.headers.get('x-goog-api-key') != GOOD:
                return route.fulfill(status=400, headers=hdr, content_type='application/json', body=json.dumps({'error': {'code': 400, 'message': 'API key not valid. Please pass a valid API key.', 'status': 'INVALID_ARGUMENT'}}))
            if '/models?' in req.url:
                return route.fulfill(status=200, headers=hdr, content_type='application/json', body=json.dumps({'models': [
                    {'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent', 'countTokens']},
                    {'name': 'models/gemini-3.8-flash', 'supportedGenerationMethods': ['generateContent']},
                    {'name': 'models/text-embedding-004', 'supportedGenerationMethods': ['embedContent']}]}))
            body = json.loads(req.post_data)
            model = req.url.split('/models/')[1].split(':')[0]
            gem['calls'].append({'model': model, 'body': body})
            quota = {'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED', 'message': 'You exceeded your current quota.',
                               'details': [{'violations': [{'quotaId': 'GenerateRequestsPerDayPerProjectPerModel-FreeTier'}]}]}}
            if gem['mode'] == 'full' or (gem['mode'] == 'fallback' and model == 'gemini-3.8-flash'):
                return route.fulfill(status=429, headers=hdr, content_type='application/json', body=json.dumps(quota))
            last = body['contents'][-1]['parts'][0]['text']
            return route.fulfill(status=200, headers=hdr, content_type='text/event-stream', body=sse(f'**Cevap {len(gem["calls"])}** ({model})\n- madde bir\n- {last[:20]}'))

        ctx = phone(browser, seed=json.loads(json.dumps(SEED)))
        ctx.route('https://generativelanguage.googleapis.com/**', gemini)
        page = ctx.new_page()
        watch(page, 'asistan')
        page.goto(URL)
        enter(page)
        tab(page, 'asistan')
        check(page.locator('.ai-setup a[href="https://aistudio.google.com/apikey"]').count() == 1, 'kurulum kartı anahtar sayfasını gösteriyor')
        page.click('[data-action="ai-key-save"]')
        check('AQ.' in page.text_content('#err-aikey'), 'boş anahtar kabul edilmiyor')
        page.fill('#ai-key', 'AIzaSyWRONG_key_0123456789abcdefghijkl')
        page.click('[data-action="ai-key-save"]')
        page.wait_for_function("document.getElementById('err-aikey').textContent.includes('geçersiz')", timeout=4000)
        check(True, 'yanlış anahtar anlaşılır hata veriyor (eski AIza biçimi sunucuya kadar gidiyor)')
        page.fill('#ai-key', ' ' + GOOD + ' ')
        page.click('[data-action="ai-key-save"]')
        page.wait_for_selector('.ai-chat', timeout=4000)
        cfg = page.evaluate("JSON.parse(localStorage.getItem('lc.ai.v1'))")
        check(cfg['key'] == GOOD and cfg['key'].startswith('AQ.') and cfg['models'] == ['gemini-3.8-flash', 'gemini-3.5-flash'], 'anahtar cihazda saklandı, modeller sıralandı')
        check('lc.ai' not in page.evaluate("localStorage.getItem('duzenim.data.v1')"), 'anahtar uygulama verisine (eşitlemeye) girmiyor')
        check(page.locator('[data-action="ai-starter"]').count() == 9, '9 hazır soru sohbette')
        page.click('[data-action="ai-starter"][data-id="harcama"]')
        page.wait_for_selector('.msg.bot .bubble b', timeout=4000)
        page.wait_for_function("!document.getElementById('ai-send').classList.contains('stop')", timeout=4000)
        c1 = gem['calls'][-1]['body']
        sys_txt = c1['systemInstruction']['parts'][0]['text']
        check('[Kasa]' in sys_txt and 'Türkçe' in sys_txt and c1['contents'][-1]['role'] == 'user', 'sistem talimatı verilerin özetiyle gitti')
        check('temperature' not in json.dumps(c1) and c1['generationConfig']['thinkingConfig']['thinkingLevel'] == 'low', 'istek ayarları doğru')
        check(page.locator('.msg.me').count() == 1 and page.locator('.msg.bot li').count() == 2, 'soru ve biçimli cevap görünüyor')
        page.fill('#ai-in', 'Peki bu hafta <b>ne</b> yaptım?')
        page.click('#ai-send')
        page.wait_for_function("document.querySelectorAll('.msg.bot .bubble b').length === 2", timeout=4000)
        c2 = gem['calls'][-1]['body']['contents']
        check([x['role'] for x in c2] == ['user', 'model', 'user'], 'sohbet geçmişi sırayla gönderiliyor')
        check(page.locator('.msg.me b').count() == 0 and '<b>ne</b>' in page.text_content('.msg.me >> nth=1'), 'kullanıcı yazısı HTML olarak çalışmıyor')
        check(page.text_content('#ai-count').endswith('Bugün 2 mesaj'), 'günlük mesaj sayacı işliyor')
        page.click('[data-action="ai-settings"]')
        page.click('#sheet-root [data-change="ai-ctx"]')
        close(page)
        page.fill('#ai-in', 'Verisiz soru')
        page.click('#ai-send')
        page.wait_for_function("document.querySelectorAll('.msg.bot .bubble b').length === 3", timeout=4000)
        check('[Kasa]' not in gem['calls'][-1]['body']['systemInstruction']['parts'][0]['text'], '"Verilerimi kullan" kapalıyken özet gönderilmiyor')
        gem['mode'] = 'fallback'
        page.fill('#ai-in', 'Kota denemesi')
        page.click('#ai-send')
        page.wait_for_function("document.querySelectorAll('.msg.bot .bubble b').length === 4", timeout=4000)
        check(gem['calls'][-2]['model'] == 'gemini-3.8-flash' and gem['calls'][-1]['model'] == 'gemini-3.5-flash' and 'gemini-3.5-flash' in page.text_content('.msg.bot >> nth=-1'), 'hak dolunca ikinci modelle devam ediyor')
        gem['mode'] = 'full'
        page.fill('#ai-in', 'Hepsi dolu mu?')
        page.click('#ai-send')
        page.wait_for_selector('.msg.err [data-action="ai-retry"]', timeout=4000)
        check('ücretsiz mesaj hakkın doldu' in page.text_content('.msg.err') and 'sularında' in page.text_content('.msg.err'), 'iki model de doluysa ne zaman yenileneceği yazıyor')
        gem['mode'] = 'ok'
        page.click('[data-action="ai-retry"]')
        page.wait_for_function("document.querySelectorAll('.msg.bot .bubble b').length === 5 && !document.querySelector('.msg.err')", timeout=4000)
        check(gem['calls'][-1]['body']['contents'][-1]['parts'][0]['text'] == 'Hepsi dolu mu?', '"Tekrar dene" aynı soruyu yeniden soruyor')
        page.reload()
        enter(page)
        tab(page, 'asistan')
        check(page.locator('.msg.me').count() == 5 and page.locator('.msg.bot').count() == 5, 'sohbet sayfa yenilenince duruyor')
        page.click('.ai-bar [data-action="ai-new"]')
        check(page.locator('[data-action="ai-starter"]').count() == 9 and page.locator('.msg.me').count() == 0, 'yeni sohbet temiz başlıyor')
        page.click('[data-action="ai-history"]')
        check(page.locator('#sheet-root .ai-hrow').count() == 1, 'eski sohbet Sohbetler listesinde duruyor')
        page.click('#sheet-root .ai-hrow .grow')
        page.wait_for_timeout(300)
        check(page.locator('.msg.me').count() == 5, 'eski sohbet geri açılıyor')
        page.click('[data-action="ai-settings"]')
        page.click('#sheet-root [data-action="ai-disconnect"]')
        page.click('[data-dlg="1"]')
        page.wait_for_selector('.ai-setup', timeout=3000)
        check(page.evaluate("localStorage.getItem('lc.ai.v1') === null && localStorage.getItem('lc.ai.chat.v1') === null"), 'bağlantı kaldırılınca anahtar ve sohbet siliniyor')
        page.screenshot(path=str(ROOT / 'shots' / 'f-asistan.png'))
        ctx.close()
        print('10) 5.2: altı yeni tema, hızlı ekle, ayarlarda bölümlere atlama')
        THEME_BG = {'onyx': '#0A0A0B', 'ivory': '#F5F0E8', 'mono': '#F5F5F7', 'gece': '#0B1220', 'zumrut': '#07140F', 'bordo': '#16090D', 'kum': '#F1E9DD', 'lavanta': '#F3F0FA', 'deniz': '#EEF5F7'}
        ctx = phone(browser, seed=json.loads(json.dumps(SEED)))
        page = ctx.new_page()
        watch(page, 'tema')
        page.goto(URL)
        enter(page)
        tab(page, 'ayarlar')
        check(page.locator('.theme-opt').count() == 9, 'Ayarlar’da 9 tema var')
        for th, bg in THEME_BG.items():
            page.click(f'.theme-opt[data-theme="{th}"]')
            page.wait_for_timeout(120)
            got = page.evaluate("[document.documentElement.dataset.theme, document.querySelector('meta[name=theme-color]').content, getComputedStyle(document.body).backgroundColor, getComputedStyle(document.documentElement).getPropertyValue('--logo-2').trim() !== '']")
            r, g, b = int(bg[1:3], 16), int(bg[3:5], 16), int(bg[5:7], 16)
            if not (got[0] == th and got[1].upper() == bg and got[2] == f'rgb({r}, {g}, {b})' and got[3] and data(page)['settings']['theme'] == th):
                raise AssertionError(f'{th} teması doğru uygulanmadı: {got}')
        check(True, 'her tema arka plan, üst çubuk rengi ve logoyla uygulanıyor, kaydediliyor')
        page.reload()
        enter(page)
        check(page.evaluate('document.documentElement.dataset.theme') == 'deniz', 'seçilen tema yeniden açınca duruyor')
        tab(page, 'ayarlar')
        check(page.locator('.set-jump button').count() == 9, 'ayarlarda bölüm kısayolları var')
        page.click('.set-jump [data-to="set-yedek"]')
        page.wait_for_timeout(900)
        top = page.evaluate("document.getElementById('set-yedek').getBoundingClientRect().top")
        check(40 < top < 140, 'kısayol ilgili bölüme kaydırıyor')
        page.click('.add-btn')
        check(page.locator('#sheet-root .qa-tile').count() == 13, '+ düğmesi hızlı ekle penceresini açıyor')
        page.click('[data-action="qa-go"][data-k="su"]')
        check('Su:' in toast(page), 'hızlı ekleden bir bardak su eklendi')
        page.click('.add-btn')
        page.click('[data-action="qa-go"][data-k="yemek"]')
        check(page.locator('#sheet-root #f-desc').count() == 1, 'hızlı ekleden yemek penceresi açılıyor')
        close(page)
        page.click('.add-btn')
        page.click('[data-action="qa-go"][data-k="alisveris"]')
        page.wait_for_timeout(500)
        check(page.text_content('#view h1') == 'Alışveriş' and page.evaluate('document.activeElement.id') == 'shop-quick', 'alışverişe geçip yazma kutusunu açıyor')
        ctx.close()
        print('11) 5.3: fotoğraf, kalori ve fiş kartları, Ders → Asistan, açılış, Yenilikler, eşitleme uyarısı')
        from PIL import Image as PILImage
        imgdir = pathlib.Path('/tmp/lc-f11')
        imgdir.mkdir(exist_ok=True)
        for i, col in enumerate([(196, 120, 40), (60, 140, 90), (200, 60, 60), (40, 90, 200), (120, 120, 120)]):
            PILImage.new('RGB', (900, 700), col).save(imgdir / f'p{i}.jpg', quality=85)
        g11 = {'calls': [], 'json': 'ok'}
        KCAL = {'is_food': True, 'items': [{'name': 'Mercimek çorbası', 'portion': '1 kase', 'kcal': 180, 'protein': 9, 'carb': 26, 'fat': 4},
                                           {'name': 'Ekmek', 'portion': '2 dilim', 'kcal': 160, 'protein': 5, 'carb': 30, 'fat': 2}],
                'total_kcal': 999, 'confidence': 'medium', 'note': 'Yağ miktarı belirsiz.'}
        FIS = {'is_receipt': True, 'store': 'Migros', 'date': '2026-12-05', 'total': 139.4, 'category': 'evyemek', 'items': [{'name': 'Süt', 'amount': 34.9}], 'note': ''}

        def gem11(route):
            req = route.request
            hdr = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*'}
            if req.method == 'OPTIONS':
                return route.fulfill(status=204, headers=hdr)
            body = json.loads(req.post_data or '{}')
            model = req.url.split('/models/')[1].split(':')[0]
            g11['calls'].append({'url': req.url, 'model': model, 'body': body})
            if ':generateContent' in req.url:
                if g11['json'] == 'old' and 'responseFormat' in body.get('generationConfig', {}):
                    return route.fulfill(status=400, headers=hdr, content_type='application/json', body=json.dumps({'error': {'code': 400, 'status': 'INVALID_ARGUMENT', 'message': 'Invalid JSON payload received. Unknown name "responseFormat" at \'generation_config\': Cannot find field.'}}))
                data = KCAL if 'beslenme' in body['systemInstruction']['parts'][0]['text'] else FIS
                return route.fulfill(status=200, headers=hdr, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'text': '```json\n' + json.dumps(data, ensure_ascii=False) + '\n```'}]}}]}))
            txt = 'Karşılaştırma:\n\n| Öğün | Kalori |\n|---|---|\n| Kahvaltı | 450 |\n| Öğle | 700 |\n\n*Not:* ayrıntı için [kaynak](https://example.com).'
            sse = ''.join('data: ' + json.dumps({'candidates': [{'content': {'parts': [{'text': t}]}}]}) + '\r\n\r\n' for t in [txt[:30], txt[30:]])
            return route.fulfill(status=200, headers=hdr, content_type='text/event-stream', body=sse)

        AICFG = json.dumps(json.dumps({'key': 'AIzaSyTEST_key_0123456789abcdefghijkl', 'models': ['gemini-3.8-flash', 'gemini-3.5-flash'], 'ctx': True}))
        once = f"if (!sessionStorage.getItem('f11')) {{ sessionStorage.setItem('f11', '1'); localStorage.setItem('lc.seen.v1', '5.2'); localStorage.setItem('lc.ai.v1', {AICFG}); }}"
        ctx = phone(browser, seed=json.loads(json.dumps(SEED)), extra=once)
        ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
        ctx.route('https://generativelanguage.googleapis.com/**', gem11)
        page = ctx.new_page()
        watch(page, 'foto')
        page.clock.install()
        page.goto(URL)
        check(page.locator('#intro button').count() == 0 and page.is_visible('#intro.open'), 'açılış ekranında dokunulacak düğme yok')
        page.wait_for_selector('#intro', state='hidden', timeout=5000)
        check(True, 'açılış ekranı kendiliğinden kapanıyor')
        page.wait_for_selector('#sheet-root .wn-item', timeout=3000)
        check(page.locator('#sheet-root .wn-item').count() == 6 and APP_VER in page.text_content('#sheet-root .wn-badge'), 'güncellemeden sonra Yenilikler penceresi açılıyor')
        page.click('#sheet-root .sheet [data-action="close-sheet"]')
        page.reload()
        enter(page)
        page.wait_for_timeout(400)
        check(page.locator('#sheet-root .wn-item').count() == 0, 'Yenilikler bir kez gösteriliyor')
        check(page.evaluate("Array.from(document.querySelectorAll('.section-head .link-btn')).every(b => b.getAttribute('aria-label') && b.getBoundingClientRect().height >= 44)"), 'Bugün’deki › düğmelerinin adı ve büyük dokunma alanı var')
        page.evaluate("Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'))")
        page.clock.fast_forward(5 * 60 * 1000)
        page.evaluate("Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange'))")
        page.wait_for_timeout(300)
        check(not page.is_visible('#intro.open'), 'arka plandan dönünce açılış ekranı gelmiyor')
        tab(page, 'kasa')
        lines = page.evaluate("(() => { const s = document.querySelector('#view .topbar .sub'); return Math.round(s.getBoundingClientRect().height / parseFloat(getComputedStyle(s).lineHeight)); })()")
        check(lines == 1, 'Kasa’nın alt yazısı tek satır (5.2 kayması düzeldi)')

        tab(page, 'asistan')
        page.set_input_files('#ai-file', str(imgdir / 'p0.jpg'))
        page.wait_for_selector('.ai-thumb img')
        check(page.locator('.ai-chip').count() == 2, 'fotoğraf eklenince Kaloriyi hesapla ve Fişi oku çıkıyor')
        page.click('.ai-chip[data-kind="kcal"]')
        page.wait_for_selector('.bubble.ai-card', timeout=5000)
        req = g11['calls'][-1]
        parts = req['body']['contents'][0]['parts']
        check(':generateContent' in req['url'] and parts[0]['inlineData']['mimeType'] == 'image/jpeg' and len(parts[0]['inlineData']['data']) > 1000, 'fotoğraf küçültülüp Gemini’ye gidiyor')
        check(req['body']['generationConfig']['responseFormat']['text']['mimeType'] == 'application/json', 'kalori cevabı JSON şemasıyla isteniyor')
        check('340' in page.text_content('.bubble.ai-card .ai-total') and page.locator('.bubble.ai-card .ai-row').count() == 2, 'kalori kartı kalemleri ve toplamı gösteriyor (toplam kalemlerden)')
        page.click('[data-action="ai-add-food"]')
        check(page.input_value('#f-desc') == 'Mercimek çorbası, Ekmek' and page.input_value('#f-kcal') == '340' and page.input_value('#f-protein') == '14', 'Kaloriye ekle yemek penceresini dolu açıyor')
        before = len(data(page)['foods'])
        page.click('#sheet-root [data-action="save-food"]')
        check(len(data(page)['foods']) == before + 1 and data(page)['foods'][-1]['kcal'] == 340, 'tahmin onaylanınca Alınan Kalori’ye eklendi')

        g11['json'] = 'old'
        page.set_input_files('#ai-file', str(imgdir / 'p1.jpg'))
        page.wait_for_selector('.ai-thumb img')
        n0 = len(g11['calls'])
        page.click('.ai-chip[data-kind="fis"]')
        page.wait_for_function("document.querySelectorAll('.bubble.ai-card').length === 2", timeout=5000)
        cfgs = [list(c['body'].get('generationConfig', {}).keys()) for c in g11['calls'][n0:]]
        check(len(cfgs) == 2 and 'responseFormat' in cfgs[0] and cfgs[1] == ['responseMimeType'], 'yeni JSON ayarı tanınmazsa eski ayarla yeniden deniyor')
        g11['json'] = 'ok'
        check('139,40' in page.text_content('.bubble.ai-card >> nth=1') and 'Migros' in page.text_content('.bubble.ai-card >> nth=1'), 'fiş kartı tutar ve mağazayı gösteriyor')
        page.click('[data-action="ai-add-expense"]')
        page.wait_for_selector('#sheet-root #f-amount')
        check(page.input_value('#f-amount') == '139,40' and page.input_value('#f-note') == 'Migros' and page.input_value('#f-date') == '2026-12-05', 'Harcama olarak ekle penceresi fişle dolu açılıyor')
        check(page.locator('#sheet-root .cat-btn.sel[data-cat="evyemek"], #sheet-root [data-cat="evyemek"].sel').count() == 1, 'fişin kalemi seçili geliyor')
        page.click('#sheet-root #f-work')
        page.wait_for_selector('#sheet-root .receipt img')
        page.click('#sheet-root [data-action="save-expense"]')
        page.wait_for_timeout(500)
        last = data(page)['expenses'][-1]
        check(last['amount'] == 13940 and last.get('work') and last.get('receipt'), 'iş masrafı işaretlenince fiş fotoğrafıyla kaydedildi')

        for i in (2, 3, 4):
            page.set_input_files('#ai-file', str(imgdir / f'p{i}.jpg'))
            page.wait_for_selector('.ai-thumb img')
            page.fill('#ai-in', f'Fotoğraf {i}')
            page.click('#ai-send')
            page.wait_for_function(f"document.querySelectorAll('[data-action=\"ai-copy\"]').length === {i + 1}", timeout=5000)
        body = g11['calls'][-1]['body']
        imgs = sum(1 for c in body['contents'] for p in c['parts'] if 'inlineData' in p)
        check(imgs == 2, 'sohbette yalnız son iki fotoğraflı mesajın fotoğrafı gidiyor')
        lastmd = page.locator('.msg.bot .bubble.md').last
        check(lastmd.locator('.md-table td').count() == 4 and lastmd.locator('a[href="https://example.com"]').count() == 1 and lastmd.locator('i').count() == 1, 'tablo, bağlantı ve italik düzgün görünüyor')
        page.evaluate("document.getElementById('toast').className = 'toast'")
        page.click('[data-action="ai-copy"] >> nth=-1')
        page.wait_for_function("document.getElementById('toast').textContent.includes('Kopyalandı')", timeout=3000)
        check(True, 'cevap kopyalanıyor')
        check(page.evaluate("navigator.clipboard.readText()").startswith('Karşılaştırma'), 'panoya cevabın metni gitti')
        page.set_input_files('#ai-file', [str(imgdir / f'p{i}.jpg') for i in range(5)])
        page.wait_for_timeout(600)
        check(page.locator('.ai-thumb img').count() == 4 and 'en fazla 4' in toast(page), 'bir mesajda en fazla 4 fotoğraf')
        page.click('[data-action="ai-unattach"] >> nth=0')
        check(page.locator('.ai-thumb img').count() == 3, 'eklenen fotoğraf gönderilmeden çıkarılabiliyor')
        page.click('.ai-bar [data-action="ai-new"]')
        page.wait_for_timeout(300)
        check(page.locator('.ai-thumb img').count() == 0 and page.locator('.msg.me').count() == 0, 'yeni sohbette bekleyen fotoğraflar bırakılıyor, eski sohbet geçmişte')
        page.click('[data-action="ai-settings"]')
        page.click('#sheet-root [data-action="ai-clear"]')
        page.click('[data-dlg="1"]')
        page.wait_for_timeout(500)
        keys = page.evaluate("new Promise(r => { const q = indexedDB.open('lc-asistan', 1); q.onsuccess = () => { const t = q.result.transaction('img', 'readonly').objectStore('img').getAllKeys(); t.onsuccess = () => r(t.result.length); }; })")
        check(keys == 0, 'bütün sohbetler silinince fotoğraflar da siliniyor')

        tab(page, 'kalori')
        check('Fotoğraftan kalori' in page.text_content('#view') and "ChatGPT'de sor" not in page.text_content('#view'), 'Kalori’de ChatGPT yerine Fotoğraftan kalori')
        page.set_input_files('#kal-photo', str(imgdir / 'p0.jpg'))
        page.wait_for_selector('#sheet-root [data-action="kp-add"]', timeout=5000)
        page.click('[data-action="kp-add"]')
        check(page.input_value('#f-kcal') == '340', 'Kalori sekmesinden fotoğraf tahmini yemek penceresine geliyor')
        close(page)
        tab(page, 'ders')
        page.fill('#ai-topic', 'Task-Based Learning')
        n0 = len(g11['calls'])
        page.click('[data-action="ai-study"][data-kind="anlat"]')
        page.wait_for_function("document.querySelector('#view h1') && document.querySelector('#view h1').textContent === 'Asistan'", timeout=4000)
        page.wait_for_function(f"document.querySelectorAll('.msg.me').length >= 1", timeout=4000)
        page.wait_for_timeout(600)
        sent = g11['calls'][n0:] if len(g11['calls']) > n0 else []
        check(sent and 'Task-Based Learning' in json.dumps(sent[-1]['body'], ensure_ascii=False) and 'streamGenerateContent' in sent[-1]['url'], 'Ders’teki Konuyu anlat Asistan’da Gemini ile açılıyor')
        ctx.close()

        ctx = phone(browser, seed=json.loads(json.dumps(SEED)), extra=f"if (!sessionStorage.getItem('s11')) {{ sessionStorage.setItem('s11', '1'); localStorage.setItem('lc.sync.v1', JSON.stringify({{ owner: 'u', repo: 'r', token: 't', key: 'k', lastAt: Date.now() - 3 * 86400000, lastError: 'Erişim anahtarı geçersiz ya da süresi dolmuş.', lastErrorAt: Date.now() - 3600000, firstErrorAt: Date.now() - 2.5 * 86400000 }})); }}")
        ctx.route('https://api.github.com/**', lambda r: r.fulfill(status=401, content_type='application/json', body='{"message":"Bad credentials"}'))
        page = ctx.new_page()
        watch(page, 'esitleme-uyari')
        page.goto(URL)
        enter(page)
        check('Eşitleme 3 gündür yapılamıyor' in page.text_content('#view'), 'eşitleme uzun süre yapılamazsa Bugün’de uyarı var')
        page.click('[data-action="sync-fix"]')
        page.wait_for_timeout(600)
        check(page.text_content('#view h1') == 'Ayarlar', 'uyarıdan Ayarlar’daki eşitleme kartına gidiliyor')
        ctx.close()

        browser.close()
finally:
    server.terminate()

if errors:
    print('\nTarayıcı hataları:')
    for e in errors:
        print('  ', e)
    sys.exit(1)
print('\nYeni özellik testleri tamam, tarayıcı hatası yok.')
