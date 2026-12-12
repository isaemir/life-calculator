"""Bilgisayar programının (Go) yerel sunucusu ve içindeki uygulama: Linux derlemesiyle uçtan uca sınama.
Windows'a özgü parçalar (pencere, simge, kısayollar) burada günlük dosyasına yazılan olaylarla izlenir."""
import base64
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright
APP_VER = re.search(r"APP_VERSION = '([^']+)'", (pathlib.Path(__file__).resolve().parent.parent / 'src' / 'app' / '00-base.js').read_text(encoding='utf-8')).group(1)

ROOT = pathlib.Path(__file__).resolve().parent.parent
BIN = '/tmp/lc-pc-linux'
PCV = re.search(r'version\s+= "([0-9.]+)"', (ROOT / 'pc' / 'main.go').read_text(encoding='utf-8')).group(1)   # programın sürümü
PORT = 47391
BASE = f'http://127.0.0.1:{PORT}'
FAKE = 8765
ZW = '​'

fails, passes, errors = [], 0, []


def check(cond, msg):
    global passes
    if cond:
        passes += 1
        print('  ✓', msg)
    else:
        fails.append(msg)
        print('  ✗', msg)


# ---------- Sahte GitHub Pages ve kur sunucusu ----------
dist_html = (ROOT / 'dist' / 'index.html').read_text()
CUR = re.search(r"APP_VERSION = '([0-9.]+)'", dist_html).group(1)     # programın içindeki sürüm
NEWER = CUR + '.1'
VER = lambda v: dist_html.replace(f"APP_VERSION = '{CUR}'", f"APP_VERSION = '{v}'")
served = {'/index.html': (200, VER('4.9')),
          '/today.json': (200, json.dumps({'USD': {'Buying': '42,10', 'Selling': '42,25'}, 'EUR': {'Buying': 48.9, 'Selling': 49.05},
                                           'GRA': {'Buying': '5.712,30', 'Selling': '5.730,15'}}))}


class Fake(BaseHTTPRequestHandler):
    def do_GET(self):
        status, body = served.get(self.path.split('?')[0], (404, 'yok'))
        b = body.encode()
        self.send_response(status)
        self.send_header('Content-Type', 'text/html; charset=utf-8' if self.path.endswith('.html') else 'application/json')
        self.send_header('Content-Length', str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def log_message(self, *a):
        pass


fake = ThreadingHTTPServer(('127.0.0.1', FAKE), Fake)
threading.Thread(target=fake.serve_forever, daemon=True).start()

data_dir = pathlib.Path(tempfile.mkdtemp(prefix='lc-pc-'))
env = dict(os.environ, LC_DATA_DIR=str(data_dir), LC_UPDATE_URL=f'http://127.0.0.1:{FAKE}/index.html',
           LC_TRUNCGIL_URL=f'http://127.0.0.1:{FAKE}/today.json', LC_FX_URL=f'http://127.0.0.1:{FAKE}/yok', LC_GOLD_URL=f'http://127.0.0.1:{FAKE}/yok',
           LC_UPDATE_EVERY='2', LC_FX_EVERY='1')
log_file = data_dir / 'olaylar.log'


def log():
    return log_file.read_text() if log_file.exists() else ''


def wait_for(fn, timeout=6.0, step=0.1):
    end = time.time() + timeout
    while time.time() < end:
        v = fn()
        if v:
            return v
        time.sleep(step)
    return fn()


def req(method, path, body=None, token=None, host=None, origin=None, raw=False):
    data = None if body is None else (body if isinstance(body, bytes) else json.dumps(body).encode())
    r = urllib.request.Request(BASE + path, data=data, method=method)
    if token:
        r.add_header('X-LC-Token', token)
    if host:
        r.add_header('Host', host)
    if origin:
        r.add_header('Origin', origin)
    r.add_header('Content-Type', 'application/json')
    try:
        with urllib.request.urlopen(r, timeout=5) as res:
            b = res.read()
            return res.status, dict(res.headers), (b if raw else b.decode('utf-8', 'replace'))
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode('utf-8', 'replace')


def start(*args):
    p = subprocess.Popen([BIN, *args], env=env)
    ok = wait_for(lambda: (data_dir / 'instance.json').exists(), 6)
    assert ok, 'program açılmadı'
    wait_for(lambda: req('GET', '/api/ping')[0] == 200, 4)
    return p, json.loads((data_dir / 'instance.json').read_text())['token']


def quit_app(p, token):
    req('POST', '/api/quit', {}, token=token)
    try:
        p.wait(timeout=5)
        return True
    except subprocess.TimeoutExpired:
        p.kill()
        return False


proc = None
try:
    print('1) Program açılıyor')
    proc, tok = start()
    check('pencere: http://127.0.0.1:47391/ quick=false' in wait_for(log, 3), 'açılışta ana pencere açıldı')

    print('2) Sayfa, güvenlik ve dosyalar')
    st, h, body = req('GET', '/')
    check(st == 200 and 'window.LCDesktop={' in body and tok in body, 'sayfaya program bilgisi ve anahtar eklendi')
    check(f'<title>Life Calculator{ZW}</title>' in body, 'pencere başlığında görünmez işaret var')
    check('lc-android-fonts' in body and h.get('Cache-Control') == 'no-store', 'yazı tipleri eklendi, sayfa önbelleğe alınmıyor')
    check(req('GET', '/', host=f'kotu.example:{PORT}')[0] == 403, 'başka adla gelen istek reddedildi (DNS yeniden bağlama)')
    check(req('GET', '/hizli?quick=1')[0] == 200, 'hızlı ekleme adresi açılıyor')
    st, h, _ = req('GET', '/icon-192.png', raw=True)
    check(st == 200 and h.get('Content-Type') == 'image/png', 'simge dosyası sunuluyor')
    st, h, _ = req('GET', '/fonts/lc-sans-400.woff', raw=True)
    check(st == 200 and h.get('Content-Type') == 'font/woff', 'yazı tipi dosyası sunuluyor')
    check(req('GET', '/manifest.webmanifest')[1].get('Content-Type') == 'application/manifest+json', 'manifest türü doğru')
    check(req('GET', '/../main.go')[0] == 404 and req('GET', '/www/index.html')[0] == 404, 'klasör dışına çıkılamıyor')

    print('3) Program arayüzü (API)')
    check(req('GET', '/api/ping')[0] == 200, 'ping anahtarsız yanıt veriyor')
    check(req('GET', '/api/info')[0] == 403, 'anahtarsız istek reddedildi')
    check(req('GET', '/api/info', token='yanlis')[0] == 403, 'yanlış anahtar reddedildi')
    check(req('GET', '/api/info', token=tok, origin='https://kotu.example')[0] == 403, 'başka siteden gelen istek reddedildi')
    st, _, b = req('GET', '/api/info', token=tok, origin=BASE)
    info = json.loads(b)
    check(st == 200 and info['web'] == CUR and info['version'] == PCV and info['stamp'] == 1, f'bilgi: {info}')

    now = int(time.time() * 1000)
    rem = [{'id': 'a1', 'at': now + 1200, 'title': 'Su iç', 'body': 'Bugün 1,2 L', 'tab': 'kalori'},
           {'id': 'eski', 'at': now - 2 * 3600 * 1000, 'title': 'Eski', 'body': 'x', 'tab': ''},
           {'id': 'yakin', 'at': now - 20 * 60 * 1000, 'title': 'Kaçırılan', 'body': 'y', 'tab': 'kasa'},
           {'id': '', 'at': now, 'title': 'kimliksiz', 'body': '', 'tab': ''}]
    st, _, b = req('POST', '/api/schedule', rem, token=tok)
    check(st == 200, 'hatırlatmalar alındı')
    check(wait_for(lambda: 'bildirim: Kaçırılan | y | kasa' in log(), 2), 'son bir saatte kaçırılan hatırlatma bildirildi')
    check(wait_for(lambda: 'bildirim: Su iç | Bugün 1,2 L | kalori' in log(), 4), 'zamanı gelen hatırlatma bildirildi')
    time.sleep(0.5)
    check('Eski' not in log() and 'kimliksiz' not in log(), 'çok eski ve kimliksiz hatırlatma bildirilmedi')
    saved = json.loads((data_dir / 'hatirlatmalar.json').read_text())
    check({'a1', 'yakin'} <= set(saved['fired']) and len(saved['list']) == 3, 'hatırlatmalar ve bildirilenler diske yazıldı')
    check(req('POST', '/api/schedule', b'bozuk', token=tok)[0] == 400, 'bozuk hatırlatma listesi reddedildi')

    req('POST', '/api/open', {'mode': 'main', 'tab': 'kasa'}, token=tok)
    req('POST', '/api/open', {'mode': 'quick', 'tab': 'kasa'}, token=tok)
    req('POST', '/api/open', {'mode': 'main', 'tab': '../x'}, token=tok)
    lg = log()
    check('pencere: http://127.0.0.1:47391/?tab=kasa&intro=0 quick=false' in lg, 'istenen sekmeyle pencere açılıyor')
    check('pencere: http://127.0.0.1:47391/hizli?quick=1 quick=true' in lg, 'hızlı ekleme penceresi ayrı adresle açılıyor')
    check('tab=../x' not in lg, 'geçersiz sekme adı yok sayıldı')

    (data_dir / 'sahte-pencere').write_text('1')
    req('POST', '/api/open', {'mode': 'main', 'tab': 'ajanda'}, token=tok)
    g1 = json.loads(req('GET', '/api/info', token=tok)[2])['goto']
    g2 = json.loads(req('GET', '/api/info', token=tok)[2])['goto']
    check('öne getir: quick=false' in log() and g1 == 'ajanda' and g2 == '', 'açık pencere öne getirildi; sekme bir kez bildirildi')
    (data_dir / 'sahte-pencere').unlink()

    ics = base64.b64encode(b'BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n').decode()
    st, _, b = req('POST', '/api/open-file', {'name': '..\\..\\kotu/Sinav.ics', 'b64': ics}, token=tok)
    check(st == 200 and (data_dir / 'acilan' / 'Sinav.ics').exists() and f'dosya: {data_dir}/acilan/Sinav.ics' in log(), 'takvim dosyası güvenli klasöre yazılıp açıldı')
    check(req('POST', '/api/open-file', {'name': 'virus.exe', 'b64': ics}, token=tok)[0] == 400, 'program dosyası açılmıyor')
    check(req('POST', '/api/open-url', {'url': 'file:///etc/passwd'}, token=tok)[0] == 400, 'yalnız web adresleri açılıyor')
    req('POST', '/api/open-url', {'url': 'https://github.com/isaemir'}, token=tok)
    check('adres: https://github.com/isaemir' in log(), 'web adresi varsayılan tarayıcıda açılıyor')
    st, _, b = req('POST', '/api/autostart', {'on': True}, token=tok)
    check(json.loads(b)['on'] is True and 'başlangıç: true' in log(), 'Windows’la başlama açıldı')
    req('POST', '/api/autostart', {'on': False}, token=tok)
    st, _, b = req('GET', '/api/rates', token=tok)
    r = json.loads(b) if st == 200 else {}
    check(st == 200 and r.get('USD') == 42.25 and r.get('EUR') == 49.05 and r.get('XAU') == 5730.15 and r.get('src') == 'Truncgil',
          f'kurlar alındı ve Türkçe sayılar çözüldü ({r})')

    st, _, b = req('GET', '/api/kur', token=tok)
    k = json.loads(b) if st == 200 else {}
    check(st == 200 and k.get('USD', {}).get('Selling') == '42,25' and 'GRA' in k, '5.4: Döviz için ham kur listesi program üzerinden geliyor')
    check(req('GET', '/api/kur')[0] == 403, 'ham kur listesi anahtarsız verilmiyor')
    alarms = [{'id': 'a1', 'code': 'USD', 'side': 's', 'op': 'ge', 'v': 42, 'text': 'ABD Doları satış ≥ 42 ₺'},
              {'id': 'a2', 'code': 'XAU', 'side': 's', 'op': 'le', 'v': 5000, 'text': 'Gram Altın satış ≤ 5.000 ₺'}]
    st, _, b = req('POST', '/api/fx-alerts', alarms, token=tok)
    check(st == 200 and json.loads(b)['count'] == 2, 'kur alarmları programa gönderildi')
    check(req('POST', '/api/fx-alerts', b'bozuk', token=tok)[0] == 400, 'bozuk alarm listesi reddedildi')
    fired = wait_for(lambda: 'bildirim: Kur alarmı | ABD Doları satış ≥ 42 ₺ · şu an 42,2500 ₺ | doviz' in log(), 8)
    check(fired, 'seviyeye gelen kur için bildirim geldi (tıklayınca Döviz açılır)')
    check('Gram Altın' not in log(), 'seviyeye gelmeyen alarm çalmadı')
    st, _, b = req('GET', '/api/fx-fired', token=tok)
    f = json.loads(b) if st == 200 else {}
    check(list(f.keys()) == ['a1'] and json.loads(req('GET', '/api/fx-fired', token=tok)[2]) == {}, 'çalan alarm sayfaya bir kez bildiriliyor')
    saved = json.loads((data_dir / 'kur-alarmlari.json').read_text())
    check([x['id'] for x in saved['list']] == ['a2'], 'çalan alarm listeden çıktı, kalan diske yazıldı')
    req('POST', '/api/fx-alerts', [], token=tok)

    print('4) Tek kopya çalışma')
    p2 = subprocess.run([BIN, '--tab=ders'], env=env, timeout=10)
    check(p2.returncode == 0 and 'pencere: http://127.0.0.1:47391/?tab=ders&intro=0 quick=false' in log(), 'ikinci açılış çalışan programa pencere açtırdı')
    before = log().count('pencere:')
    p3 = subprocess.run([BIN, '--background'], env=env, timeout=10)
    check(p3.returncode == 0 and log().count('pencere:') == before, 'arka planda açılış ikinci pencere açmadı')

    print('5) Program içinde uygulama')
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={'width': 1366, 'height': 860}, locale='tr-TR', timezone_id='Europe/Istanbul')
        ctx.add_init_script("try { localStorage.setItem('lc.seen.v1', '" + APP_VER + "'); } catch (e) {}")
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
        page.on('console', lambda m: m.type == 'error' and errors.append(f'console: {m.text}'))
        page.goto(BASE + '/')
        page.wait_for_selector('#intro', state='hidden', timeout=8000)
        check(page.evaluate('document.title') == f'Life Calculator{ZW}', 'pencere başlığı işaretli')
        check(page.evaluate("document.fonts.check('16px \"LC Android Sans\"')"), 'Inter yazı tipi yüklü')
        check(page.evaluate('!!window.LCDesktop && window.LCDesktop.stamp === 1'), 'uygulama programı tanıyor')
        check(page.locator('.side-logo').is_visible(), 'geniş ekran yan menüsü açık')
        page.click('#tabbar [data-tab="ayarlar"]')
        page.wait_for_selector('#pc-card')
        check('Ctrl' in page.text_content('#pc-card') and PCV in page.text_content('#pc-card'), 'Bilgisayar uygulaması kartı')
        page.click('#pc-card [data-change="pc-autostart"]')
        check(wait_for(lambda: log().count('başlangıç: true') == 2, 3), 'ayarlardan Windows’la başlama açıldı')
        page.click('#notify-card [data-change="notify-on"]')
        page.wait_for_timeout(1800)
        check('"list"' in (data_dir / 'hatirlatmalar.json').read_text(), 'bildirim açılınca hatırlatmalar programa gitti')
        sch = page.evaluate("fetch('/api/rates',{headers:{'X-LC-Token':LCDesktop.token}}).then(r=>r.json())")
        check(sch.get('XAU') == 5730.15, 'sayfa kurları programdan alıyor')

        # açık pencere öne getirilince istenen sekmeye geçer
        (data_dir / 'sahte-pencere').write_text('1')
        req('POST', '/api/open', {'mode': 'main', 'tab': 'ajanda'}, token=tok)
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        check(wait_for(lambda: page.locator('[data-tab="ajanda"][aria-current="page"]').count() > 0, 3), 'öne gelen pencere Ajanda sekmesine geçti')
        (data_dir / 'sahte-pencere').unlink()

        # kendini güncelleme: önce eski ve bozuk sürüm gelmez, sonra yenisi gelir
        time.sleep(2.5)
        check(json.loads(req('GET', '/api/info', token=tok)[2])['web'] == CUR, 'eski sürüm (4.9) yüklenmedi')
        served['/index.html'] = (200, '<html><head><title>Başka</title></head></html>')
        time.sleep(2.5)
        check(json.loads(req('GET', '/api/info', token=tok)[2])['web'] == CUR, 'bozuk sayfa yüklenmedi')
        served['/index.html'] = (200, VER(NEWER))
        upd = wait_for(lambda: json.loads(req('GET', '/api/info', token=tok)[2])['web'] == NEWER, 6)
        check(upd and (data_dir / 'guncel' / 'index.html').exists(), 'yeni sürüm indirildi ve saklandı')
        page.evaluate("window.dispatchEvent(new Event('focus'))")
        page.wait_for_timeout(500)
        t = page.text_content('#toast') or ''
        check(f'Yeni sürüm hazır ({NEWER})' in t, f'açık pencere yenilemeyi öneriyor ({t.strip()})')
        check(f"APP_VERSION = '{NEWER}'" in req('GET', '/')[2], 'yeniden açılan sayfa yeni sürüm')

        # hızlı ekleme penceresi
        # (Edge'in uygulama penceresi doğrudan bu adresle açılır; burada kapatılabilir pencere için window.open)
        with ctx.expect_page() as pinfo:
            page.evaluate("window.open('/hizli?quick=1', '_blank', 'popup,width=460,height=620')")
        quick = pinfo.value
        quick.on('pageerror', lambda e: errors.append(f'hızlı pageerror: {e}'))
        quick.wait_for_selector('#qa')
        quick.wait_for_function("document.title.startsWith('Hızlı')")
        check(quick.evaluate('document.title') == f'Hızlı harcama · Life Calculator{ZW}', 'hızlı ekleme başlığı işaretli')
        quick.fill('#qa', '185,50 benzin')
        quick.press('#qa', 'Enter')
        try:
            quick.wait_for_event('close', timeout=4000)
        except Exception:
            pass
        check(quick.is_closed(), 'kaydedince hızlı ekleme penceresi kapandı')
        exp = page.evaluate("JSON.parse(localStorage.getItem('duzenim.data.v1')).expenses.filter(e => e.amount === 18550)")
        check(len(exp) == 1, 'hızlı eklenen harcama ana verilere yazıldı')
        browser.close()

    print('6) Çıkış ve yeniden açılış')
    check(quit_app(proc, tok), 'program Çıkış ile kapandı')
    check(not (data_dir / 'instance.json').exists() and 'pencereler kapandı' in log(), 'pencereler kapatıldı, kayıt silindi')
    served['/index.html'] = (404, 'yok')
    proc, tok = start('--background')
    info = json.loads(req('GET', '/api/info', token=tok)[2])
    check(info['web'] == NEWER and info['stamp'] == 1, 'yeniden açılınca indirilen sürümle başladı')
    n = log().count('bildirim:')
    time.sleep(1.2)
    check(log().count('bildirim:') == n, 'bildirilmiş hatırlatmalar yeniden açılışta tekrar gelmedi')
    check(quit_app(proc, tok), 'ikinci kez kapandı')
finally:
    if proc and proc.poll() is None:
        proc.kill()
    fake.shutdown()
    shutil.rmtree(data_dir, ignore_errors=True)

for e in errors:
    print('  ! ' + e)
print(f'\n{passes} geçti, {len(fails)} kaldı, {len(errors)} sayfa hatası')
sys.exit(1 if fails or errors else 0)
