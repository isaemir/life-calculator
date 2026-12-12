"""5.4: Döviz sekmesi (canlı kur, çevirici, grafik, alarm), Bugün şeridi, borç ve alacak (kasaya işleme, kısmi ödeme,
taksit, WhatsApp, Bugün/Ajanda/arama/Excel), dövizle harcama, birikimde bütün birimler ve tam ekran Asistan
(sohbet geçmişi, model seçimi, hakkı olmayan modeli atlama, kayıt önerisi). Ağ yerine sahte kaynaklar."""
import base64
import datetime
import io
import json
import math
import pathlib
import re
import subprocess
import sys
import time

import openpyxl
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
PORT = 8797
URL = f'http://localhost:{PORT}/index.html'
SEED = json.loads((ROOT / 'tests' / 'seed.json').read_text(encoding='utf-8'))
APP_VER = re.search(r"APP_VERSION = '([^']+)'", (ROOT / 'src' / 'app' / '00-base.js').read_text(encoding='utf-8')).group(1)
IPHONE_UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')
START = datetime.datetime(2026, 12, 7, 9, 0, tzinfo=datetime.timezone.utc)   # İstanbul 12:00
HDR = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'}
TR = {'Update_Date': '2026-12-07 11:58:00',
      'USD': {'Type': 'Currency', 'Buying': 50.9806, 'Selling': 50.9868, 'Change': 0.21},
      'EUR': {'Type': 'Currency', 'Buying': '55,2511', 'Selling': '55,2738', 'Change': '0,18'},
      'GBP': {'Type': 'Currency', 'Buying': 66.2817, 'Selling': 66.2923, 'Change': 0.21},
      'JPY': {'Type': 'Currency', 'Buying': 0.003173, 'Selling': 0.003181, 'Change': 0},
      'CHF': {'Type': 'Currency', 'Buying': 59.8083, 'Selling': 59.8366, 'Change': 0.24},
      'GRA': {'Type': 'Gold', 'Buying': 6207.42, 'Selling': 6208.45, 'Change': 1.4},
      'CEYREKALTIN': {'Type': 'Gold', 'Buying': 10230, 'Selling': 10414, 'Change': 2.4},
      'GUMUS': {'Type': 'Gold', 'Buying': 75.76, 'Selling': 75.84, 'Change': -0.66}}

errors = []
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(DIST)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ✓', msg)


def series(base):
    out = {}
    d0 = datetime.date(2026, 11, 5)
    for i in range(32):
        d = d0 + datetime.timedelta(days=i)
        if d.weekday() < 5:
            out[d.isoformat()] = {'TRY': round(base * (0.96 + 0.04 * i / 31), 4)}
    return {'base': 'USD', 'rates': out}


def context(browser, seed=None, wide=False, extra=None, rates=None):
    if wide:
        ctx = browser.new_context(viewport={'width': 1440, 'height': 900}, locale='tr-TR', timezone_id='Europe/Istanbul', accept_downloads=True)
    else:
        ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True, has_touch=True,
                                  user_agent=IPHONE_UA, locale='tr-TR', timezone_id='Europe/Istanbul', accept_downloads=True)
        ctx.add_init_script("Object.defineProperty(navigator, 'standalone', { get: () => true });")
    ctx.add_init_script("try { if (!localStorage.getItem('lc.seen.v1')) localStorage.setItem('lc.seen.v1', '" + APP_VER + "'); } catch (e) {}")
    if seed is not None:
        ctx.add_init_script(f"if (!sessionStorage.getItem('seeded')) {{ sessionStorage.setItem('seeded', '1'); localStorage.setItem('duzenim.data.v1', {json.dumps(json.dumps(seed))}); }}")
    ctx.add_init_script("""window.__saved = [];
      window.showSaveFilePicker = async o => ({ createWritable: async () => { const parts = []; return { write: async b => parts.push(b), close: async () => {
        const blob = new Blob(parts); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (const x of buf) s += String.fromCharCode(x);
        window.__saved.push({ name: o.suggestedName, b64: btoa(s) }); } }; } });""")
    if extra:
        ctx.add_init_script(extra)
    state = {'tr': rates or TR, 'tr_calls': 0}

    def truncgil(route):
        state['tr_calls'] += 1
        if state['tr'] is None:
            return route.fulfill(status=503, headers=HDR, body='x')
        return route.fulfill(status=200, headers=HDR, content_type='application/json', body=json.dumps(state['tr']))
    ctx.route('https://finans.truncgil.com/**', truncgil)
    ctx.route('https://api.frankfurter.dev/**', lambda r: r.fulfill(status=200, headers=HDR, content_type='application/json', body=json.dumps(series(50.9))))
    ctx.route('https://api.coinbase.com/**', lambda r: r.fulfill(status=200, headers=HDR, content_type='application/json',
                                                               body=json.dumps({'data': {'currency': 'TRY', 'rates': {'USD': '0.0196', 'EUR': '0.0181', 'XAU': '0.0000052'}}})))
    ctx.route('https://xaus.com/**', lambda r: r.fulfill(status=503, headers=HDR, body='x'))
    ctx.clock.install(time=START)
    return ctx, state


def watch(page, tag):
    page.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'[{tag}] console: {m.text}'))
    page.on('pageerror', lambda e: errors.append(f'[{tag}] pageerror: {e}'))


def enter(page):
    page.wait_for_selector('#intro', state='hidden', timeout=10000)


def toast(page):
    page.wait_for_selector('#toast.show', timeout=4000)
    t = page.text_content('#toast')
    page.evaluate("document.getElementById('toast').className = 'toast'")
    return t


def tab(page, name):
    if page.is_visible('.ai-back') and not page.is_visible('#tabbar'):
        page.click('.ai-back')
        page.wait_for_timeout(80)
    if name == 'ayarlar':
        page.click('#menu-btn')
        page.click('#menu [data-tab="ayarlar"]')
    else:
        page.click(f'#tabbar [data-tab="{name}"]')
    page.wait_for_timeout(120)


def data(page):
    return page.evaluate('LCApp.data()')


try:
    with sync_playwright() as p:
        browser = p.chromium.launch()

        print('1) Döviz sekmesi: canlı kurlar, çevirici, liste, grafik')
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)))
        page = ctx.new_page()
        watch(page, 'doviz')
        page.goto(URL)
        enter(page)
        check(page.locator('#fx-strip .fx-chip').count() == 3, 'Bugün’de 3 kurluk şerit var (dolar, euro, gram altın)')
        check('50,9868' in page.text_content('#fx-strip') and '▲' in page.text_content('#fx-strip'), 'şeritte satış ve değişim görünüyor')
        page.click('#fx-strip')
        page.wait_for_timeout(300)
        check(page.text_content('#view h1') == 'Döviz' and 'Truncgil' in page.text_content('#view .topbar'), 'şerit Döviz sekmesini açıyor, kaynak ve saat yazıyor')
        rows = page.locator('#fx-list .fx-row')
        check(rows.count() == 6, 'varsayılan listede 6 kur var')
        usd = page.locator('#fx-list .fx-row[data-code="USD"]')
        check('50,9806' in usd.text_content() and '50,9868' in usd.text_content() and '%0,21' in usd.text_content(), 'alış, satış ve günlük değişim satırda')
        check('6.208,45' in page.text_content('#fx-list .fx-row[data-code="XAU"]'), 'gram altın listede')
        check(page.text_content('#fx-result').strip() == '₺5.098,06', '100 USD alış kuruyla 5.098,06 TL')
        page.fill('#fx-amt', '1.000')
        page.select_option('#fx-from', 'TRY')
        page.select_option('#fx-to', 'EUR')
        check(page.text_content('#fx-result').strip() == '€18,09', '1.000 TL satış kuruyla 18,09 euro')
        page.click('[data-action="fx-swap"]')
        check(page.input_value('#fx-from') == 'EUR' and page.input_value('#fx-to') == 'TRY', 'birimlerin yeri değişiyor')
        page.click('[data-action="fx-add"]')
        page.fill('#fx-q', 'yen')
        page.wait_for_timeout(100)
        check(page.locator('#fx-cat .fx-pick').count() >= 1 and '0,3181' in page.text_content('#fx-cat'), 'katalogda arama çalışıyor, JPY 100 kat düzeltilmiş')
        page.click('#fx-cat .fx-pick[data-code="JPY"]')
        check('JPY' in data(page)['fx']['watch'], 'seçilen kur listeye eklendi (eşitlenen veride)')
        page.click('#sheet-root .sheet-head [data-action="close-sheet"]')
        page.wait_for_timeout(300)
        page.click('[data-action="fx-edit"]')
        page.click('#fx-list [data-action="fx-move"][data-code="JPY"][data-dir="-1"]')
        check(data(page)['fx']['watch'].split(',')[-2] == 'JPY', 'düzenlemede kur yukarı taşınıyor')
        page.click('#fx-list [data-action="fx-remove"][data-code="JPY"]')
        check('JPY' not in data(page)['fx']['watch'], 'kur listeden çıkarılıyor')
        page.click('[data-action="fx-edit"]')
        page.click('#fx-list .fx-row[data-code="USD"]')
        page.wait_for_selector('.fx-svg', timeout=5000)
        check('30 günde' in page.text_content('#fx-chart') and 'Avrupa Merkez Bankası' in page.text_content('#fx-chart'), '30 günlük grafik ECB serisinden çiziliyor')
        box = page.locator('.fx-svg').bounding_box()
        page.mouse.move(box['x'] + box['width'] * 0.4, box['y'] + 50)
        check('₺' in page.text_content('.fx-tip'), 'grafikte gün gün değer okunuyor')
        page.click('#sheet-root [data-change="fx-strip"]')
        check(toast(page).startswith('ABD Doları') and data(page)['fx']['strip'] == 'EUR,XAU', 'Bugün şeridinden çıkarılıyor')
        page.click('#sheet-root [data-change="fx-strip"]')
        check(data(page)['fx']['strip'] == 'EUR,XAU,USD', 'Bugün şeridine geri ekleniyor')
        page.click('#sheet-root .sheet-head [data-action="close-sheet"]')
        page.wait_for_timeout(300)
        n0 = st['tr_calls']
        page.clock.run_for(61000)
        page.wait_for_timeout(300)
        check(st['tr_calls'] > n0, 'Döviz açıkken kurlar dakikada bir yenileniyor')
        tab(page, 'kalori')
        n1 = st['tr_calls']
        page.clock.run_for(61000)
        page.wait_for_timeout(200)
        check(st['tr_calls'] == n1, 'başka sekmede dakikalık yenileme durur')
        ctx.close()

        print('2) Kur alarmı (uygulama açıkken uyarır)')
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)))
        page = ctx.new_page()
        watch(page, 'alarm')
        page.goto(URL + '?tab=doviz')
        enter(page)
        page.click('[data-action="fx-alarm-new"]')
        check(page.input_value('#fxa-v') == '50,99' and '50,9868' in page.text_content('#fxa-hint'), 'alarm penceresi güncel kurla açılıyor')
        page.fill('#fxa-v', '52')
        page.wait_for_timeout(100)
        check('yükselmesi gerekiyor' in page.text_content('#fxa-hint'), 'hedefe ne kadar kaldığı yazıyor')
        page.click('[data-action="fxa-save"]')
        a = data(page)['fx']['alarms']
        check(len(a) == 1 and a[0]['v'] == 52 and a[0]['op'] == 'ge' and a[0]['side'] == 's' and not a[0]['firedAt'], 'alarm kaydedildi')
        check('Bekliyor' in page.text_content('#fx-alarms'), 'alarm listede bekliyor')
        st['tr'] = json.loads(json.dumps(TR))
        st['tr']['USD']['Selling'] = 52.1
        page.clock.run_for(61000)
        page.wait_for_function("document.getElementById('toast').textContent.includes('Kur alarmı')", timeout=5000)
        check('52,1' in page.text_content('#toast'), 'kur seviyeyi geçince uyarı çıkıyor')
        page.wait_for_timeout(300)
        check(data(page)['fx']['alarms'][0]['firedAt'] and 'Çaldı' in page.text_content('#fx-alarms'), 'alarm çaldı olarak işaretlendi')
        page.click('[data-action="fx-alarm-rearm"]')
        check(not data(page)['fx']['alarms'][0]['firedAt'], 'alarm yeniden kurulabiliyor')
        page.click('[data-action="fx-alarm-del"]')
        check(data(page)['fx']['alarms'] == [], 'alarm silinebiliyor')
        st['tr'] = None
        ctx.route('https://api.coinbase.com/**', lambda r: r.fulfill(status=503, headers=HDR, body='x'))
        ctx.route('https://api.frankfurter.dev/**', lambda r: r.fulfill(status=503, headers=HDR, body='x'))
        page.evaluate("localStorage.setItem('lc.rates.v1', JSON.stringify(Object.assign(JSON.parse(localStorage.getItem('lc.rates.v1')), { at: Date.now() - 3600000 })))")
        page.evaluate('location.reload()')
        enter(page)
        page.wait_for_timeout(600)
        check('alınamıyor' in page.text_content('#view') and '50,9806' in page.text_content('#fx-list'), 'kaynak yoksa son kurlar uyarıyla gösteriliyor')
        ctx.close()

        print('3) Truncgil’e ulaşılamazsa yedek kaynaklar')
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)), rates=None)
        st['tr'] = None
        page = ctx.new_page()
        watch(page, 'yedek')
        page.goto(URL + '?tab=doviz')
        enter(page)
        page.wait_for_timeout(800)
        check('Coinbase' in page.text_content('#view .topbar') and '51,0204' in page.text_content('#fx-list .fx-row[data-code="USD"]'), 'Coinbase kuruyla açılıyor')
        check('≈' in page.text_content('#fx-list .fx-row[data-code="CEYREKALTIN"]'), 'kaynakta olmayan altın çeşidi gram altından yaklaşık (≈)')
        ctx.close()

        print('4) Borç ve alacak')
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)))
        page = ctx.new_page()
        watch(page, 'borc')
        page.goto(URL)
        enter(page)
        tab(page, 'kasa')
        check('Borç ve alacak' in page.text_content('#debts'), 'Kasa’da Borç ve alacak kartı var')
        bal0 = data(page)
        n_exp = len(bal0['expenses'])
        page.click('#debts [data-action="debt-new"][data-kind="alacak"]')
        page.fill('#df-who', 'Ahmet')
        page.fill('#df-amt', '600')
        page.check('#df-plan')
        page.select_option('#df-n', '3')
        page.fill('#df-first', '2026-12-10')
        page.dispatch_event('#df-first', 'change')
        check('3 × ₺200' in page.text_content('#df-plan-prev'), 'taksit önizlemesi doğru')
        page.fill('#df-phone', '0532 111 22 33')
        page.click('[data-action="debt-save"]')
        check('kasaya işlendi' in toast(page), 'alacak eklendi ve kasaya işlendi')
        d = data(page)
        dbt = d['debts'][0]
        check(dbt['kind'] == 'alacak' and dbt['amount'] == 60000 and dbt['plan'] == {'n': 3, 'first': '2026-12-10', 'step': 'ay'} and dbt['phone'] == '05321112233', 'kayıt doğru')
        posted = [e for e in d['expenses'] if e.get('debtId') == dbt['id']]
        check(len(d['expenses']) == n_exp + 1 and posted and posted[0]['cat'] == 'odunc' and posted[0]['amount'] == 60000, 'verilen borç kasadan harcama olarak düştü')
        check('Ahmet' in page.text_content('#debts') and '₺600' in page.text_content('#debts'), 'kartta toplam ve yaklaşan vade')
        page.click('#debts [data-action="debt-open"]')
        page.wait_for_selector('#sheet-root .debt-hero')
        check('1/3. taksit 3 gün sonra' in page.text_content('#sheet-root'), 'sıradaki taksit ve kaç gün kaldığı yazıyor')
        wa = page.get_attribute('#sheet-root .wa-btn', 'href')
        check(wa.startswith('https://wa.me/905321112233?text=') and 'Ahmet' in wa, 'WhatsApp hatırlatması telefona hazır metinle')
        page.click('#sheet-root [data-action="debt-pay"]')
        check(page.input_value('#dp-amt') == '200', 'tahsilatta sıradaki taksit önerilir')
        page.click('#sheet-root [data-action="debt-pay-save"]')
        msg = toast(page)
        check('Tahsil edildi' in msg and 'kasaya işlendi' in msg, 'kısmi tahsilat yapıldı')
        d = data(page)
        inc = [i for i in d['incomes'] if i.get('debtId') == dbt['id']]
        check(inc and inc[0]['type'] == 'tahsilat' and inc[0]['amount'] == 20000, 'tahsilat kasaya gelir olarak girdi')
        check('2/3. taksit' in page.text_content('#sheet-root'), 'sıradaki taksite geçti')
        page.click('#sheet-root [data-action="debt-pay"]')
        page.click('#sheet-root .debt-chips .chip >> nth=1')
        page.click('#sheet-root [data-action="debt-pay-save"]')
        check('tamamı tahsil edildi' in toast(page).lower(), 'kalan tahsil edilince kayıt kapanıyor')
        check(data(page)['debts'][0]['closedAt'], 'kapandı işaretlendi')
        page.click('#sheet-root .debt-pay [data-action="debt-pay-del"] >> nth=0')
        page.click('#dialog-root [data-dlg="1"]')
        page.wait_for_timeout(300)
        d = data(page)
        check(not d['debts'][0]['closedAt'] and len(d['debts'][0]['pays']) == 1 and len([i for i in d['incomes'] if i.get('debtId')]) == 1, 'ödeme silinince kasa hareketi de gidiyor, kayıt yeniden açılıyor')
        page.click('#sheet-root .sheet-head [data-action="close-sheet"]')
        page.wait_for_timeout(300)
        # dövizli borç
        page.click('#debts [data-action="debt-new"][data-kind="borc"]')
        page.fill('#df-who', 'Mehmet abi')
        page.fill('#df-amt', '2')
        page.select_option('#df-unit', 'CEYREKALTIN')
        page.wait_for_timeout(100)
        check('20.828' in page.text_content('#df-tl'), 'altınla borcun TL karşılığı satış kuruyla')
        page.uncheck('#df-post')
        page.fill('#df-due', '2027-01-15')
        page.click('[data-action="debt-save"]')
        msg = toast(page)
        check(msg == 'Borç eklendi', 'kasaya işlemeden borç eklendi')
        check('₺20.828' in page.text_content('#debts'), 'borçların TL toplamı kartta')
        page.click('#debts [data-action="debt-list"][data-kind="borc"]')
        page.wait_for_timeout(300)
        check('Mehmet abi' in page.text_content('#debt-list') and '2 çeyrek' in page.text_content('#debt-list'), 'liste sayfasında altın cinsinden görünüyor')
        page.click('[data-action="debt-back"]')
        page.wait_for_timeout(300)
        page.click('#debts [data-action="debt-new"][data-kind="alacak"]')
        page.fill('#df-who', 'Ayşe')
        page.fill('#df-amt', '100')
        page.fill('#df-due', '2026-12-08')
        page.uncheck('#df-post')
        page.click('[data-action="debt-save"]')
        toast(page)
        tab(page, 'bugun')
        coming = page.text_content('#view')
        check('Ayşe · ₺100' in coming and 'yarın' in coming, 'Bugün’de yarın vadesi gelen alacak görünüyor')
        tab(page, 'ajanda')
        page.wait_for_timeout(200)
        check(page.locator('.ag-dot.k-borc').count() >= 1, 'Ajanda’da borç/alacak türü var')
        page.click('#search-btn') if page.is_visible('#search-btn') else page.keyboard.press('Control+K')
        page.wait_for_timeout(200)
        if page.is_visible('#q'):
            page.fill('#q', 'mehmet')
            page.wait_for_timeout(200)
            check('Borç/alacak' in page.text_content('#search-results'), 'aramada borç kaydı çıkıyor')
            page.keyboard.press('Escape')
        ctx.close()

        print('5) Dövizle harcama ve birikimde her birim')
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)), wide=True)
        page = ctx.new_page()
        watch(page, 'dovizharcama')
        page.goto(URL + '?tab=doviz')
        enter(page)
        page.wait_for_timeout(500)
        tab(page, 'kasa')
        page.click('[data-action="add-expense"]')
        page.select_option('#f-unit', 'USD')
        page.fill('#f-amount', '20')
        page.dispatch_event('#f-amount', 'input')
        check('₺1.019,74' in page.text_content('#f-fx'), 'dolarla girilen harcamanın TL karşılığı gösteriliyor')
        page.click('#sheet-root .cat-pick[data-cat="keyfi"]')
        page.fill('#f-note', 'Netflix')
        page.click('[data-action="save-expense"]')
        toast(page)
        e = [x for x in data(page)['expenses'] if x['note'] == 'Netflix'][0]
        check(e['amount'] == 101974 and e['fx'] == {'u': 'USD', 'a': 2000, 'r': 50.9868}, 'kasaya TL olarak, dolar tutarı ve kuruyla kaydedildi')
        check('$20' in page.text_content('#movements'), 'hareketlerde dolar tutarı da yazıyor')
        page.click('[data-action="goal-add"]')
        page.fill('#g-name', 'Çeyrek biriktir')
        page.select_option('#g-unit-more', 'CEYREKALTIN')
        check(page.locator('#g-units').count() == 1 and 'adet' in page.get_attribute('#g-units', 'placeholder'), 'Diğer’den çeyrek altın seçiliyor')
        page.fill('#g-units', '10')
        page.click('[data-action="goal-save"]')
        page.wait_for_selector('#gm-units')
        g = [x for x in data(page)['goals'] if x['name'] == 'Çeyrek biriktir'][0]
        check(g['unit'] == 'CEYREKALTIN' and g['target'] == 1000, 'hedef çeyrek altın cinsinden kaydedildi')
        page.fill('#gm-units', '1')
        page.wait_for_timeout(100)
        check(page.input_value('#f-amount') in ('10414', '10.414'), '1 çeyreğin TL karşılığı kurdan doldu')
        ctx.close()

        print('6) Asistan: tam ekran, geçmiş, model seçimi, kayıt önerisi')
        gem = {'calls': []}
        GOOD = 'AIzaSyTEST_key_0123456789abcdefghijkl'

        def sse(parts):
            return 'data: ' + json.dumps({'candidates': [{'content': {'role': 'model', 'parts': parts}}]}) + '\r\n\r\n'

        def gemini(route):
            req = route.request
            if req.method == 'OPTIONS':
                return route.fulfill(status=204, headers=HDR)
            if '/models?' in req.url:
                return route.fulfill(status=200, headers=HDR, content_type='application/json', body=json.dumps({'models': [
                    {'name': 'models/gemini-3.5-flash', 'supportedGenerationMethods': ['generateContent']},
                    {'name': 'models/gemini-3.5-pro', 'supportedGenerationMethods': ['generateContent']},
                    {'name': 'models/gemini-2.5-pro-preview-tts', 'supportedGenerationMethods': ['generateContent']}]}))
            body = json.loads(req.post_data)
            model = req.url.split('/models/')[1].split(':')[0]
            gem['calls'].append({'model': model, 'body': body})
            if 'pro' in model:
                return route.fulfill(status=429, headers=HDR, content_type='application/json', body=json.dumps({'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED',
                    'message': 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: gemini-3.5-pro'}}))
            last = body['contents'][-1]['parts'][-1].get('text', '')
            if 'borç verdim' in last:
                return route.fulfill(status=200, headers=HDR, content_type='text/event-stream',
                                     body=sse([{'text': 'Hazırladım:'}, {'functionCall': {'name': 'kayit_oner', 'args': {'tur': 'alacak', 'tutar': 500, 'birim': 'TL', 'kisi': 'Ahmet', 'vade': '2026-12-20'}}}]))
            if 'markete' in last:
                return route.fulfill(status=200, headers=HDR, content_type='text/event-stream',
                                     body=sse([{'functionCall': {'name': 'kayit_oner', 'args': {'tur': 'harcama', 'tutar': 250, 'aciklama': 'Migros'}}}]))
            return route.fulfill(status=200, headers=HDR, content_type='text/event-stream', body=sse([{'text': f'Cevap ({model}): {last[:20]}'}]))

        old_chat = {'msgs': [{'r': 'u', 't': 'Eski soru', 'at': int(START.timestamp() * 1000) - 2 * 86400000},
                             {'r': 'm', 't': 'Eski cevap', 'at': int(START.timestamp() * 1000) - 2 * 86400000 + 5000}]}
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)),
                          extra=f"if (!sessionStorage.getItem('ai')) {{ sessionStorage.setItem('ai', '1'); localStorage.setItem('lc.ai.chat.v1', {json.dumps(json.dumps(old_chat))}); }}")
        ctx.route('https://generativelanguage.googleapis.com/**', gemini)
        page = ctx.new_page()
        watch(page, 'asistan')
        page.goto(URL)
        enter(page)
        tab(page, 'asistan')
        page.fill('#ai-key', GOOD)
        page.click('[data-action="ai-key-save"]')
        page.wait_for_selector('.ai-chat', timeout=4000)
        cfg = page.evaluate("JSON.parse(localStorage.getItem('lc.ai.v1'))")
        check(cfg['models'] == ['gemini-3.5-flash'] and cfg['pro'] == ['gemini-3.5-pro'], 'Flash ve Pro modelleri ayrı bulundu (ses modeli değil)')
        check(page.evaluate("document.body.classList.contains('chat-full')") and not page.is_visible('#tabbar') and page.is_visible('.ai-back'), 'telefonda sohbet tam ekran, alt çubuk gizli, geri oku var')
        check(page.locator('.msg.me').count() == 1 and page.text_content('.ai-day') == '5 Aralık', '5.3’teki sohbet taşındı, gün ayracı var')
        check(page.evaluate("localStorage.getItem('lc.ai.chat.v1')") is None, 'eski sohbet localStorage’dan büyük depoya taşındı')
        page.fill('#ai-in', "Ahmet'e 500 TL borç verdim, 20 Aralık'ta ödeyecek")
        page.click('#ai-send')
        page.wait_for_selector('.ai-kayit', timeout=5000)
        body = gem['calls'][-1]['body']
        check(body['tools'][0]['functionDeclarations'][0]['name'] == 'kayit_oner' and 'kayit_oner' in body['systemInstruction']['parts'][0]['text'], 'kayıt aracı ve talimatı istekte')
        check('Ahmet' in page.text_content('.ai-kayit') and '₺500' in page.text_content('.ai-kayit') and '20 Ara 2026' in page.text_content('.ai-kayit'), 'kayıt önerisi kartı doğru')
        check(page.locator('.ai-day').nth(1).text_content() == 'Bugün', 'bugünün ayracı')
        page.click('[data-action="ai-kayit-save"]')
        check('Alacak kaydedildi' in toast(page), 'onaylayınca kayıt eklendi')
        d = data(page)
        check(len(d['debts']) == 1 and d['debts'][0]['who'] == 'Ahmet' and d['debts'][0]['amount'] == 50000 and d['debts'][0]['due'] == '2026-12-20', 'borç kaydı doğru')
        page.click('[data-action="ai-kayit-undo"]')
        check(data(page)['debts'] == [] and not any(e.get('debtId') for e in data(page)['expenses']), 'geri al kaydı ve kasa hareketini siliyor')
        page.fill('#ai-in', 'markete 250 verdim')
        page.click('#ai-send')
        page.wait_for_function("document.querySelectorAll('.ai-kayit').length === 2", timeout=5000)
        check('Evde Yemek' in page.locator('.ai-kayit').nth(1).text_content(), 'kalem söylenmese de açıklamadan tahmin edildi')
        page.locator('[data-action="ai-kayit-save"]').last.click()
        toast(page)
        check(any(e['note'] == 'Migros' and e['amount'] == 25000 and e['cat'] == 'evyemek' for e in data(page)['expenses']), 'harcama eklendi')
        n_msgs = page.locator('.msg').count()
        page.click('[data-action="ai-settings"]')
        page.click('#sheet-root [data-action="ai-pref"][data-v="pro"]')
        page.wait_for_timeout(200)
        page.click('#sheet-root .sheet-head [data-action="close-sheet"]')
        page.wait_for_timeout(300)
        page.fill('#ai-in', 'Pro denemesi')
        page.click('#ai-send')
        page.wait_for_function(f"document.querySelectorAll('.msg').length > {n_msgs + 1} && !document.getElementById('ai-send').classList.contains('stop')", timeout=5000)
        models = [c['model'] for c in gem['calls'][-2:]]
        check(models == ['gemini-3.5-pro', 'gemini-3.5-flash'] and 'Flash ile cevaplandı' in page.text_content('#ai-msgs'), 'Pro’nun hakkı yoksa Flash ile cevaplandı ve söylendi')
        cfg = page.evaluate("JSON.parse(localStorage.getItem('lc.ai.v1'))")
        check(cfg['skip']['gemini-3.5-pro'] == {'zero': True}, 'hakkı olmayan model hatırlandı')
        n_calls = len(gem['calls'])
        page.fill('#ai-in', 'Tekrar')
        page.click('#ai-send')
        page.wait_for_function(f"document.querySelectorAll('.msg.bot').length >= 5 && !document.getElementById('ai-send').classList.contains('stop')", timeout=5000)
        check([c['model'] for c in gem['calls'][n_calls:]] == ['gemini-3.5-flash'], 'sonraki mesajda hakkı olmayan model atlanıyor')
        page.click('.ai-bar [data-action="ai-new"]')
        check(page.locator('[data-action="ai-starter"]').count() == 9, 'yeni sohbet açıldı')
        page.click('[data-action="ai-history"]')
        check(page.locator('#sheet-root .ai-hrow').count() == 1 and 'Eski soru' in page.text_content('#sheet-root'), 'eski sohbet geçmişte')
        page.click('#sheet-root .ai-hrow .grow')
        page.wait_for_timeout(300)
        check('Eski cevap' in page.text_content('#ai-msgs'), 'geçmişten sohbet açılıyor')
        page.evaluate("document.getElementById('ai-msgs').scrollTop = 0")
        page.wait_for_timeout(200)
        check(page.is_visible('#ai-down'), 'yukarı kayınca "en alta in" düğmesi çıkıyor')
        page.click('#ai-down')
        page.wait_for_timeout(600)
        check(not page.is_visible('#ai-down'), 'düğme en alta indiriyor')
        page.reload()
        enter(page)
        tab(page, 'asistan')
        page.wait_for_timeout(500)
        check('Eski cevap' in page.text_content('#ai-msgs'), 'sayfa yenilenince açık sohbet duruyor')
        page.click('.ai-back')
        page.wait_for_timeout(300)
        check(page.is_visible('#tabbar') and not page.evaluate("document.body.classList.contains('chat-full')"), 'geri ok sohbetten çıkarıyor')
        ctx.close()

        print('7) Asistan bilgisayarda: tam ekran düğmesi')
        ctx, st = context(browser, seed=json.loads(json.dumps(SEED)), wide=True,
                          extra=f"localStorage.setItem('lc.ai.v1', JSON.stringify({{ key: '{GOOD}', models: ['gemini-3.5-flash'], pro: [], ctx: true }}));")
        ctx.route('https://generativelanguage.googleapis.com/**', gemini)
        page = ctx.new_page()
        watch(page, 'asistan-pc')
        page.goto(URL + '?tab=asistan')
        enter(page)
        check(page.is_visible('#tabbar') and page.is_visible('.ai-wide-btn'), 'bilgisayarda kenar çubuğu ve Tam ekran düğmesi var')
        page.click('.ai-wide-btn')
        page.wait_for_timeout(300)
        check(not page.is_visible('#tabbar') and page.evaluate("document.body.classList.contains('chat-wide')"), 'Tam ekran kenar çubuğunu gizliyor')
        page.keyboard.press('Escape')
        page.wait_for_timeout(300)
        check(page.is_visible('#tabbar'), 'Esc tam ekrandan çıkarıyor')
        ctx.close()

        print('8) Excel’de borç sayfası, Kasa’da sistem kalemi')
        seed = json.loads(json.dumps(SEED))
        seed['debts'] = [{'id': 'd1', 'kind': 'borc', 'who': 'Banka', 'unit': 'TRY', 'amount': 120000, 'date': '2026-11-20', 'plan': {'n': 6, 'first': '2026-12-20', 'step': 'ay'}, 'pays': []}]
        seed['expenses'].append({'id': 'eb1', 'date': '2026-12-06', 'cat': 'borc', 'amount': 20000, 'note': 'Banka · borç ödemesi', 'createdAt': 1, 'debtId': 'd1'})
        ctx, st = context(browser, seed=seed, wide=True)
        page = ctx.new_page()
        watch(page, 'excel')
        page.goto(URL + '?tab=kasa')
        enter(page)
        check('Borç ödemesi' in page.text_content('#view'), 'borç ödemesi kalemi raporda görünüyor')
        page.click('[data-action="add-expense"]')
        check(page.locator('#sheet-root .cat-pick[data-cat="borc"]').count() == 0, 'sistem kalemi yeni harcamada seçilmiyor')
        page.click('#sheet-root .sheet-head [data-action="close-sheet"]')
        page.wait_for_timeout(300)
        tab(page, 'ayarlar')
        page.click('[data-action="export-all"]')
        page.wait_for_function('window.__saved.length > 0', timeout=5000)
        saved = page.evaluate('window.__saved[0]')
        wb = openpyxl.load_workbook(io.BytesIO(base64.b64decode(saved['b64'])))
        check('Borç ve alacak' in wb.sheetnames and wb['Borç ve alacak'].cell(2, 2).value == 'Banka', 'Excel’de Borç ve alacak sayfası var')
        ctx.close()

        browser.close()
finally:
    server.terminate()

if errors:
    print('\nTarayıcı hataları:')
    for e in errors:
        print(' ', e)
    sys.exit(1)
print('\n5.4 testleri tamam, tarayıcı hatası yok.')
