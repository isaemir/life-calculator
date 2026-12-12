"""Android uygulaması (APK) içindeki davranış: sahte yerel köprüyle (LCAndroid) gerçek tarayıcıda test.

APK'daki gibi bir klasör hazırlanır (www/index.html + Android yazı tipleri), sayfa oradan açılır.
"""
import base64
import json
import re
import pathlib
import shutil
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright
APP_VER = re.search(r"APP_VERSION = '([^']+)'", (pathlib.Path(__file__).resolve().parent.parent / 'src' / 'app' / '00-base.js').read_text(encoding='utf-8')).group(1)

ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST = ROOT / 'dist'
WEB = pathlib.Path('/tmp/lc-apk-web')
PORT = 8781
URL = f'http://localhost:{PORT}/www/index.html'

# APK'daki assets klasörünün aynısı
shutil.rmtree(WEB, ignore_errors=True)
(WEB / 'www' / 'fonts').mkdir(parents=True)
for f in ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']:
    shutil.copy(DIST / f, WEB / 'www' / f)
for f in (ROOT / 'android' / 'fonts').glob('*.woff'):
    shutil.copy(f, WEB / 'www' / 'fonts' / f.name)
subprocess.run([sys.executable, str(ROOT / 'android' / 'inject_fonts.py'), str(WEB / 'www' / 'index.html'),
                str(ROOT / 'android' / 'fonts' / 'android-fonts.css')], check=True, stdout=subprocess.DEVNULL)

seed = json.loads((ROOT / 'tests' / 'seed.json').read_text(encoding='utf-8'))
BRIDGE = """
window.__calls = [];
window.__saveResult = true;
window.LCAndroid = {
  platform: () => 'android',
  saveFile: function (id, name, mime, b64, title) {
    __calls.push({ fn: 'saveFile', id, name, mime, b64, title, n: arguments.length });
    setTimeout(() => window.LCFileDone(id, window.__saveResult), 30);
  },
  shareFile: (id, name, mime, b64, text) => {
    __calls.push({ fn: 'shareFile', id, name, mime, len: b64.length, text });
    setTimeout(() => window.LCFileDone(id, true), 30);
  },
  keepScreenOn: on => __calls.push({ fn: 'keepScreenOn', on }),
  setBars: (color, light) => __calls.push({ fn: 'setBars', color, light }),
  schedule: json => __calls.push({ fn: 'schedule', list: JSON.parse(json) }),
  requestNotify: () => { __calls.push({ fn: 'requestNotify' }); setTimeout(() => window.LCNotifyPermission(window.__notifyGrant !== false), 30); },
  setFxAlerts: json => __calls.push({ fn: 'setFxAlerts', list: JSON.parse(json) }),
  fxFired: () => { const f = window.__fxFired || '{}'; window.__fxFired = '{}'; return f; },
  httpGet: (id, url) => {
    __calls.push({ fn: 'httpGet', id, url });
    const body = (window.__http || {})[url];
    setTimeout(() => window.LCHttpDone(id, body ? 200 : 0, body || ''), 30);
  },
};
window.__http = { 'https://finans.truncgil.com/v4/today.json': JSON.stringify({
  USD: { Buying: '42,10', Selling: '42,25' }, EUR: { Buying: '48,90', Selling: '49,05' }, GRA: { Buying: '5.712,30', Selling: '5.730,15' } }) };
"""

errors = []
server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(WEB)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(0.8)


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print('  ✓', msg)


def calls(page, fn=None):
    c = page.evaluate('window.__calls')
    return [x for x in c if fn is None or x['fn'] == fn]


def back(page):
    r = page.evaluate('window.LCBack()')
    page.wait_for_timeout(350)
    return r


def toast(page):
    page.wait_for_selector('#toast.show', timeout=3000)
    t = page.text_content('#toast')
    page.evaluate("document.getElementById('toast').className = 'toast'")
    return t


def new_page(browser, clock=False, data=None):
    ctx = browser.new_context(viewport={'width': 393, 'height': 851}, device_scale_factor=2, is_mobile=True,
                              has_touch=True, locale='tr-TR', timezone_id='Europe/Istanbul')
    ctx.add_init_script(BRIDGE)
    ctx.add_init_script("try { localStorage.setItem('lc.seen.v1', '" + APP_VER + "'); } catch (e) {}")   # Yenilikler penceresi testlerin önüne çıkmasın
    ctx.add_init_script(f"localStorage.setItem('duzenim.data.v1', {json.dumps(json.dumps(data or seed))});")
    page = ctx.new_page()
    page.on('console', lambda m: m.type == 'error' and errors.append(f'console: {m.text}'))
    page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
    if clock:
        page.clock.install()
    page.goto(URL)
    return ctx, page


def enter(page):
    # 5.3: açılış ekranı dokunmadan kendiliğinden kapanır
    page.wait_for_selector('#intro', state='hidden', timeout=8000)


try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

        print('1) Açılış: tema rengi, servis çalışanı, yazı tipleri')
        ctx, page = new_page(browser)
        page.wait_for_timeout(600)
        bars = calls(page, 'setBars')
        check(bars and bars[-1]['color'] == '#0A0A0B' and bars[-1]['light'] is False, 'durum çubuğu siyah-altın temanın rengini aldı')
        check(page.evaluate("navigator.serviceWorker.getRegistrations().then(r => r.length)") == 0, 'APK içinde servis çalışanı kurulmuyor')
        page.wait_for_timeout(1800)
        page.screenshot(path='/tmp/smoke/apk-giris.png')
        check(back(page) is False, 'giriş ekranında geri tuşu uygulamayı kapatır')
        enter(page)
        page.wait_for_timeout(900)
        page.evaluate('document.fonts.ready')
        loaded = page.evaluate("[...document.fonts].filter(f => f.family.includes('LC Android') && f.status === 'loaded').map(f => f.family + ' ' + f.weight)")
        check(any('Serif' in x for x in loaded) and any('Sans' in x for x in loaded), f'Android yazı tipleri yüklendi: {", ".join(loaded)}')
        page.screenshot(path='/tmp/smoke/apk-bugun.png')

        print('2) Geri tuşu')
        check(back(page) is False, 'Bugün ekranında geri tuşu uygulamadan çıkar')
        page.click('#menu-btn')
        page.wait_for_timeout(300)
        check(back(page) is True and not page.is_visible('#menu.open'), 'açık menü geri tuşuyla kapanıyor')
        page.click('#tabbar [data-tab="kasa"]')
        page.wait_for_timeout(500)
        page.click('[data-action="add-expense"]')
        page.wait_for_selector('#sheet-root.open')
        check(back(page) is True and not page.is_visible('#sheet-root.open'), 'açık pencere geri tuşuyla kapanıyor')
        page.click('.hist >> nth=0')
        page.wait_for_timeout(500)
        check(page.locator('#view [data-action="back"]').count() == 1, 'geçmiş dönem sayfası açıldı')
        check(back(page) is True and page.locator('#view [data-action="back"]').count() == 0 and page.text_content('#view h1') == 'Kasa', 'alt sayfadan geri dönülüyor')
        check(back(page) is True and page.text_content('#view h1') == 'Bugün', 'sekmeden geri tuşuyla Bugün’e dönülüyor')
        page.click('#tabbar [data-tab="ders"]')
        page.wait_for_timeout(500)
        page.click('.course-row >> nth=0')
        page.wait_for_timeout(500)
        check(back(page) is True and page.locator('.course-row').count() > 0, 'ders sayfasından ders listesine dönülüyor')

        print('3) Ders zamanlayıcısı ekranı açık tutuyor')
        page.click('[data-action="tm-start"]')
        page.wait_for_timeout(200)
        check(calls(page, 'keepScreenOn')[-1]['on'] is True, 'zamanlayıcı başlayınca ekran açık kalıyor')
        page.click('[data-action="tm-pause"]')
        page.wait_for_timeout(200)
        check(calls(page, 'keepScreenOn')[-1]['on'] is False, 'duraklatınca ekran normale dönüyor')

        print('4) Yedek ve Excel: telefona kaydetme penceresi')
        page.click('#menu-btn')
        page.click('#menu [data-tab="ayarlar"]')
        page.wait_for_timeout(500)
        check("Google Drive'a ya da telefonun İndirilenler" in page.text_content('#view'), 'yedek açıklaması Android’e göre yazıyor')
        page.click('[data-action="backup"]')
        check('Yedek hazır' in toast(page), 'yedek kaydedilince "Yedek hazır" çıkıyor')
        sv = calls(page, 'saveFile')[-1]
        data = json.loads(base64.b64decode(sv['b64']).decode('utf-8'))
        check(sv['name'].startswith('LifeCalculator-yedek-') and sv['mime'] == 'application/json' and data.get('app') == 'duzenim'
              and len(data['workouts']) == len(seed['workouts']), 'yedek dosyası eksiksiz telefona gönderildi')
        check(sv['n'] == 5, 'yerel işlev beş bilgiyle çağrılıyor (Android tarafıyla uyumlu)')
        before = page.text_content('#view .card:has([data-action="backup"]) .hint b')
        page.evaluate('window.__saveResult = false')
        page.click('[data-action="backup"]')
        page.wait_for_timeout(400)
        check(page.text_content('#view .card:has([data-action="backup"]) .hint b') == before and not page.is_visible('#toast.show'),
              'kaydetme vazgeçilince yedek alınmış sayılmıyor')
        page.evaluate('window.__saveResult = true')
        page.click('[data-action="export-all"]')
        page.wait_for_timeout(400)
        sv = calls(page, 'saveFile')[-1]
        check(sv['name'].endswith('.xlsx') and 'spreadsheetml' in sv['mime'], 'Excel dosyası telefona kaydediliyor')

        print('5) Tema değişince çubuk rengi')
        page.click('[data-action="set-theme"][data-theme="ivory"]')
        page.wait_for_timeout(200)
        b = calls(page, 'setBars')[-1]
        check(b['color'] == '#F5F0E8' and b['light'] is True, 'açık temada durum çubuğu açık renk, simgeler koyu')
        page.click('[data-action="set-theme"][data-theme="onyx"]')

        print('6) Takvime ekle')
        page.click('#tabbar [data-tab="arac"]')
        page.wait_for_timeout(500)
        page.click('#view .rem-row >> nth=0')
        page.click('[data-action="rem-ics"]')
        page.wait_for_selector('#sheet-root.open [data-action="ics-open"]')
        check('telefonunun takvimine' in page.text_content('#sheet-root') and 'iPhone' not in page.text_content('#sheet-root'), 'takvim metni Android’e göre')
        page.click('[data-action="ics-open"]')
        page.wait_for_timeout(300)
        sv = calls(page, 'saveFile')[-1]
        ics = base64.b64decode(sv['b64']).decode('utf-8')
        check(sv['mime'] == 'text/calendar' and sv['name'] == 'LifeCalculator-takvim.ics' and 'BEGIN:VEVENT' in ics, '"Takvimde aç" takvim uygulamasına gidiyor')
        page.click('[data-action="ics-file"]')
        page.wait_for_timeout(300)
        sh = calls(page, 'shareFile')[-1]
        check(sh['mime'] == 'text/calendar' and sh['name'].endswith('.ics'), '"Dosya olarak paylaş" paylaşım menüsünü açıyor')
        back(page)

        print('7) Yemek fotoğrafını ChatGPT’ye gönderme')
        page.click('#tabbar [data-tab="kalori"]')
        page.wait_for_timeout(500)
        check(page.locator('[data-action="ai-share"]').count() == 1, 'Fotoğrafı paylaş düğmesi Android’de görünüyor')
        png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==')
        page.set_input_files('#ai-photo', files=[{'name': 'yemek.png', 'mimeType': 'image/png', 'buffer': png}])
        page.wait_for_selector('#sheet-root.open [data-action="ai-share-send"]')
        page.click('[data-action="ai-share-send"]')
        page.wait_for_timeout(400)
        sh = calls(page, 'shareFile')[-1]
        check(sh['mime'] == 'image/png' and sh['len'] > 10 and 'kalori' in sh['text'].lower() and not page.is_visible('#sheet-root.open'),
              'fotoğraf ve soru birlikte gönderiliyor')
        ctx.close()

        print('8) Arka plandan dönünce (5.3: açılış ekranı yeniden gelmez)')
        ctx, page = new_page(browser, clock=True)
        enter(page)
        page.evaluate('window.LCNativeHidden(true)')
        page.evaluate('window.LCNativeHidden(true)')
        page.clock.fast_forward('03:10')
        page.evaluate('window.LCNativeHidden(false)')
        page.evaluate('window.LCNativeHidden(false)')
        page.wait_for_timeout(300)
        check(not page.is_visible('#intro.open') and page.text_content('#view h1') == 'Bugün', 'uzun süre arka planda kalınca da açılış ekranı gelmiyor, kalınan yerden devam ediliyor')
        ctx.close()

        print('9) Bildirimler, bildirimden sekme açma ve altın kuru')
        gold = json.loads(json.dumps(seed))
        gold['goals'].append({'id': 'g-altin', 'name': 'Altın birikimi', 'target': 2000, 'targetDate': None, 'archived': False, 'createdAt': 3, 'unit': 'XAU'})
        ctx, page = new_page(browser, data=gold)
        enter(page)
        page.wait_for_timeout(500)
        first = calls(page, 'schedule')
        check(first and first[-1]['list'] == [], 'bildirimler kapalıyken telefona boş liste gidiyor (eski alarmlar silinir)')
        page.click('#menu-btn')
        page.click('#menu [data-tab="ayarlar"]')
        page.wait_for_timeout(400)
        check('telefonun bildirimleri' in page.text_content('#notify-card'), 'bildirim açıklaması Android’e göre')
        page.click('#notify-card [data-change="notify-on"]')
        page.wait_for_timeout(1700)
        check(len(calls(page, 'requestNotify')) == 1, 'bildirimler açılınca telefondan izin isteniyor')
        lst = calls(page, 'schedule')[-1]['list']
        todo = [r for r in lst if r['id'].startswith('todo-')]
        check(todo and todo[0]['tab'] == 'yapilacak' and todo[0]['at'] > time.time() * 1000 and todo[0]['title'] and todo[0]['body'],
              f'hatırlatmalar telefona gönderildi ({len(lst)} adet)')
        page.evaluate('window.__notifyGrant = false')
        page.click('#notify-card [data-change="notify-on"]')
        page.wait_for_timeout(300)
        page.click('#notify-card [data-change="notify-on"]')
        check('izni verilmedi' in toast(page), 'izin verilmezse ne yapılacağı söyleniyor')
        page.evaluate("window.LCGoTab('kasa')")
        page.wait_for_timeout(500)
        check(page.locator('#tabbar [data-tab="kasa"][aria-current="page"]').count() == 1, 'bildirime dokununca ilgili sekme açılıyor')
        page.wait_for_timeout(800)
        hg = calls(page, 'httpGet')
        check(hg and hg[0]['url'] == 'https://finans.truncgil.com/v4/today.json', 'kurlar telefon üzerinden isteniyor')
        rates = page.evaluate("JSON.parse(localStorage.getItem('lc.rates.v1') || 'null')")
        check(rates and rates['XAU'] == 5730.15 and rates['USD'] == 42.25, f'altın ve döviz kuru alındı ({rates})')
        page.click('.goal-row[data-id="g-altin"]')
        page.wait_for_selector('#gm-rate')
        rate_text = page.text_content('#gm-rate')
        check('5.730' in rate_text, f'altın hedefinde bugünkü kur yazıyor ({rate_text.split("·")[0].strip()})')
        page.fill('#gm-units', '2,5')
        page.wait_for_timeout(200)
        check(page.input_value('#f-amount') in ('14325,38', '14325,37'), f'2,5 gramın TL karşılığı kurdan dolduruldu ({page.input_value("#f-amount")})')
        ctx.close()

        on = json.loads(json.dumps(seed))
        on.setdefault('settings', {})['notify'] = {'on': True}
        ctx, page = new_page(browser, data=on)
        page.wait_for_timeout(700)
        check(len(calls(page, 'requestNotify')) == 1, 'bildirimler açık gelen veride izin açılışta bir kez isteniyor')
        page.reload()
        page.wait_for_timeout(700)
        check(len(calls(page, 'requestNotify')) == 0, 'sonraki açılışlarda yeniden sorulmuyor')
        ctx.close()

        print('9) 5.4: kur alarmı telefona gidiyor, uygulama kapalıyken çalanı öğreniyor')
        ctx, page = new_page(browser)
        page.wait_for_timeout(700)
        page.evaluate("window.LCGoTab('doviz')")
        page.wait_for_timeout(600)
        check('42,25' in page.text_content('#fx-list'), 'Döviz sekmesi kurları telefon üzerinden aldı')
        page.click('[data-action="fx-alarm-new"]')
        page.fill('#fxa-v', '43')
        page.click('[data-action="fxa-save"]')
        page.wait_for_timeout(300)
        sent = calls(page, 'setFxAlerts')
        check(sent and sent[-1]['list'] and sent[-1]['list'][0]['code'] == 'USD' and sent[-1]['list'][0]['v'] == 43 and sent[-1]['list'][0]['op'] == 'ge', 'alarm telefona gönderildi (kapalıyken de bakılsın)')
        aid = sent[-1]['list'][0]['id']
        check('telefona bildirim' in page.text_content('#fx-alarms'), 'Android’e göre açıklama')
        page.evaluate(f"window.__fxFired = JSON.stringify({{ '{aid}': Date.now() - 60000 }})")
        page.evaluate('window.LCNativeHidden(true)')
        page.wait_for_timeout(100)
        page.evaluate('window.LCNativeHidden(false)')
        page.wait_for_timeout(600)
        al = page.evaluate("JSON.parse(localStorage.getItem('duzenim.data.v1')).fx.alarms")
        check(al[0]['firedAt'] and 'Çaldı' in page.text_content('#fx-alarms'), 'kapalıyken çalan alarm uygulamada işaretlendi')
        check(calls(page, 'setFxAlerts')[-1]['list'] == [], 'çalan alarm telefondaki listeden çıktı')
        ctx.close()
        browser.close()
finally:
    server.terminate()

if errors:
    print('\nTarayıcı hataları:')
    for e in errors:
        print('  ', e)
    sys.exit(1)
print('\nAndroid testleri tamam, tarayıcı hatası yok.')
