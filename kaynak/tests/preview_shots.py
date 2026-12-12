"""Önizleme görselleri: örnek verilerle kaydırılmış Ders ekranları."""
import json
import pathlib
import subprocess
import sys
import time

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT / 'shots'
PORT = 8766
URL = f'http://localhost:{PORT}/index.html'
UA = ('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 '
      '(KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1')

server = subprocess.Popen([sys.executable, '-m', 'http.server', str(PORT), '-d', str(ROOT / 'dist')],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1.0)
seed = json.loads((ROOT / 'tests' / 'seed.json').read_text(encoding='utf-8'))


def open_page(browser, theme):
    seed['settings']['theme'] = theme
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True,
                              has_touch=True, user_agent=UA, locale='tr-TR', timezone_id='Europe/Istanbul')
    ctx.add_init_script("Object.defineProperty(navigator, 'standalone', { get: () => true });")
    ctx.add_init_script(f"localStorage.setItem('duzenim.data.v1', {json.dumps(json.dumps(seed))});")
    page = ctx.new_page()
    page.goto(URL)
    page.click('[data-tab="ders"]')
    return ctx, page


def scroll_to(page, selector, offset=12):
    page.evaluate(f"""window.scrollTo(0, document.querySelector({json.dumps(selector)}).getBoundingClientRect().top + window.scrollY - {offset})""")
    page.wait_for_timeout(250)


try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx, page = open_page(browser, 'onyx')
        scroll_to(page, '#timer + .card')
        page.screenshot(path=str(SHOTS / 'pv-hafta.png'))
        scroll_to(page, '.course-row', 90)
        page.screenshot(path=str(SHOTS / 'pv-dersler.png'))
        ctx.close()
        ctx, page = open_page(browser, 'ivory')
        page.click('.course-row')
        page.screenshot(path=str(SHOTS / 'pv-ivory-sayfa.png'))
        ctx.close()
        browser.close()
finally:
    server.terminate()
print('önizleme görüntüleri hazır')
