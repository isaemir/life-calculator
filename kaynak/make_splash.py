"""iPhone açılış görsellerini (apple-touch-startup-image) üretir.
dist/index.html JavaScript kapalıyken yalnız ilk kare (hazır açılış ekranı) görünür; her iPhone boyutunda
onun ekran görüntüsü alınır. Böylece açılış görseli, uygulamanın ilk karesiyle birebir aynı olur.
Kullanım: python3 make_splash.py  (önce build.py çalışmış olmalı; çıktı src/splash/)"""
import pathlib
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).parent
OUT = ROOT / 'src' / 'splash'
# (genişlik, yükseklik, piksel oranı): iPhone dikey ekranları (pt)
DEVICES = [
    (320, 568, 2), (375, 667, 2), (414, 736, 3), (375, 812, 3), (414, 896, 2), (414, 896, 3),
    (390, 844, 3), (428, 926, 3), (393, 852, 3), (430, 932, 3), (402, 874, 3), (440, 956, 3), (420, 912, 3),
]

def name(w, h, r):
    return f'splash-{w * r}x{h * r}.png'

def links():
    return '\n'.join(
        f'<link rel="apple-touch-startup-image" media="(device-width: {w}px) and (device-height: {h}px) and (-webkit-device-pixel-ratio: {r}) and (orientation: portrait)" href="splash/{name(w, h, r)}">'
        for w, h, r in DEVICES)

def main():
    OUT.mkdir(parents=True, exist_ok=True)
    port = 8831
    srv = subprocess.Popen([sys.executable, '-m', 'http.server', str(port), '-d', str(ROOT / 'dist')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(0.7)
    try:
        with sync_playwright() as p:
            b = p.chromium.launch()
            for w, h, r in DEVICES:
                ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=r, java_script_enabled=False, is_mobile=True)
                page = ctx.new_page()
                page.goto(f'http://localhost:{port}/index.html')
                page.wait_for_timeout(600)
                page.screenshot(path=str(OUT / name(w, h, r)))
                ctx.close()
            b.close()
    finally:
        srv.terminate()
    from PIL import Image
    for f in sorted(OUT.glob('*.png')):
        im = Image.open(f).convert('RGB')
        # 256 renk + titreşim: koyu zemin ve altın geçişte fark edilmez, dosya yarı yarıya küçülür
        im.quantize(colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG).save(f, optimize=True)
        print(f'{f.name:28} {f.stat().st_size:>8} bayt')

if __name__ == '__main__':
    main()
