"""Life Calculator ana ekran simgeleri: assets/logo-lc.png içindeki LC monogramından üretilir."""
import pathlib
import sys

import numpy as np
from PIL import Image, ImageFilter

root = pathlib.Path(__file__).parent
out_dir = pathlib.Path(sys.argv[1])
logo = Image.open(root / 'assets' / 'logo-lc.png').convert('RGB')

# Monogramın sınırları (koyu zeminden belirgin şekilde parlak pikseller)
lum = np.asarray(logo).astype(int).mean(axis=2)
ys, xs = np.where(lum > 45)
cx = (xs.min() + xs.max()) / 2
cy = (ys.min() + ys.max()) / 2
mono_w = xs.max() - xs.min()


def crop(fill):
    """Monogram genişliği karenin `fill` oranı kadar olacak şekilde kare kırp."""
    side = mono_w / fill
    box = (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)
    assert box[0] >= 0 and box[1] >= 0 and box[2] <= logo.width and box[3] <= logo.height, 'kırpma görselin dışına taşıyor'
    return logo.crop(tuple(round(v) for v in box))


def save(img, px, name):
    small = img.resize((px, px), Image.LANCZOS)
    if px <= 192:
        small = small.filter(ImageFilter.UnsharpMask(radius=0.8, percent=55, threshold=2))
    small.save(out_dir / name, optimize=True)


icon = crop(0.66)        # iPhone simgesi: köşeler yuvarlansa da harfler rahat sığar
maskable = crop(0.54)    # Android'in daire/kare maskeleri için daha geniş boşluk
save(icon, 180, 'icon-180.png')
save(icon, 192, 'icon-192.png')
save(icon, 512, 'icon-512.png')
save(maskable, 512, 'icon-maskable-512.png')
print('simgeler hazır')
