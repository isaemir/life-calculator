"""Android paketi için simgeleri ve yazı tiplerini üretir (android/res ve android/fonts)."""
import pathlib
import subprocess
import sys

import numpy as np
from PIL import Image, ImageFilter

root = pathlib.Path(__file__).parent
res = root / 'android' / 'res'
fonts = root / 'android' / 'fonts'

# ---------- Simgeler ----------
logo = Image.open(root / 'assets' / 'logo-lc.png').convert('RGB')
lum = np.asarray(logo).astype(int).mean(axis=2)
ys, xs = np.where(lum > 45)
cx, cy = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2
mono_w = xs.max() - xs.min()
# Kırpma görselin dışına taşarsa zemini aynı koyu renkle genişlet
PAD = 400
bg = tuple(int(v) for v in np.asarray(logo)[4, 4])
canvas = Image.new('RGB', (logo.width + 2 * PAD, logo.height + 2 * PAD), bg)
canvas.paste(logo, (PAD, PAD))


def crop(fill):
    side = mono_w / fill
    box = (cx - side / 2 + PAD, cy - side / 2 + PAD, cx + side / 2 + PAD, cy + side / 2 + PAD)
    return canvas.crop(tuple(round(v) for v in box))


def sized(img, px):
    out = img.resize((px, px), Image.LANCZOS)
    if px <= 192:
        out = out.filter(ImageFilter.UnsharpMask(radius=0.8, percent=50, threshold=2))
    return out


DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
legacy = crop(0.66)        # Android 7 ve eski başlatıcılar: kare simge
layer = crop(0.44)         # Uyarlanabilir simge: 108 dp katmanın görünen 72 dp'si ≈ iPhone simgesi
mono_src = np.asarray(layer.convert('L')).astype(float)
for name, k in DENS.items():
    d = res / f'mipmap-{name}'
    d.mkdir(parents=True, exist_ok=True)
    sized(legacy, round(48 * k)).save(d / 'ic_launcher.png', optimize=True)
    fg_px = round(108 * k)
    sized(layer, fg_px).save(d / 'ic_launcher_foreground.png', optimize=True)
    # Tema rengine boyanan tek renkli simge (Android 13+): harfler beyaz, zemin şeffaf
    alpha = np.clip((mono_src - 28) * 2.2, 0, 255).astype(np.uint8)
    m = Image.new('RGBA', layer.size, (255, 255, 255, 0))
    m.putalpha(Image.fromarray(alpha))
    m.resize((fg_px, fg_px), Image.LANCZOS).save(d / 'ic_launcher_monochrome.png', optimize=True)

# Bildirim simgesi (durum çubuğu): yalnız beyaz harfler, 24 dp
stat_src = np.asarray(crop(0.94).convert('L')).astype(float)
stat_alpha = Image.fromarray(np.clip((stat_src - 16) * 12, 0, 255).astype(np.uint8))  # harflerin gölgeli yerleri de dolu
stat_alpha = stat_alpha.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))   # küçük boşlukları kapat
for name, k in DENS.items():
    d = res / f'drawable-{name}'
    d.mkdir(parents=True, exist_ok=True)
    px = round(24 * k)
    a = stat_alpha.resize((px, px), Image.LANCZOS)
    a = a.point(lambda v: min(255, int(v * 1.25)))  # ince çizgiler küçükte kaybolmasın
    st = Image.new('RGBA', (px, px), (255, 255, 255, 0))
    st.putalpha(a)
    st.save(d / 'ic_stat_lc.png', optimize=True)

# ---------- Yazı tipleri (yalnız Android'de kullanılır; iPhone kendi yazılarını kullanır) ----------
fonts.mkdir(parents=True, exist_ok=True)
UNICODES = ('U+0000-017F,U+0192,U+02C6-02DC,U+0300-0308,U+0327,U+2000-206F,U+20A0-20CF,'
            'U+2100-2122,U+2190-21FF,U+2212-2215,U+2260-2265,U+25A0-25FF')
jobs = [
    ('/usr/share/fonts/opentype/inter/Inter-Regular.otf', 'lc-sans-400.woff'),
    ('/usr/share/fonts/opentype/inter/Inter-Medium.otf', 'lc-sans-500.woff'),
    ('/usr/share/fonts/opentype/inter/Inter-SemiBold.otf', 'lc-sans-600.woff'),
    ('/usr/share/fonts/opentype/inter/Inter-Bold.otf', 'lc-sans-700.woff'),
    ('/usr/share/fonts/truetype/google-fonts/ofl/gelasio/Gelasio[wght].ttf', 'lc-serif.woff'),
]
for src, out in jobs:
    subprocess.run([sys.executable, '-m', 'fontTools.subset', src, f'--unicodes={UNICODES}',
                    '--layout-features=*', '--flavor=woff', '--no-hinting', '--name-IDs=*',
                    '--name-languages=*', f'--output-file={fonts / out}'], check=True)
css = ['/* Life Calculator Android yazı tipleri: Inter ve Gelasio (SIL Open Font License 1.1) */']
for w in (400, 500, 600, 700):
    css.append(f"@font-face{{font-family:'LC Android Sans';src:url('fonts/lc-sans-{w}.woff') format('woff');"
               f"font-weight:{w};font-style:normal;font-display:block}}")
css.append("@font-face{font-family:'LC Android Serif';src:url('fonts/lc-serif.woff') format('woff');"
           "font-weight:400 700;font-style:normal;font-display:block}")
# Uygulamanın yazı değişkenlerini Android yazı tiplerine bağla (index.html'deki ana stilden sonra gelir)
css.append(":root{--sans:'LC Android Sans',Roboto,system-ui,sans-serif;--serif:'LC Android Serif',Georgia,serif}")
(fonts / 'android-fonts.css').write_text('\n'.join(css) + '\n', encoding='utf-8')
for f in sorted(fonts.iterdir()):
    print(f'{f.name:24} {f.stat().st_size:>8} bayt')
print('android simgeleri ve yazı tipleri hazır')
