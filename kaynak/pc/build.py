"""Life Calculator Windows programını hazırlar: web dosyaları, simge, Windows kaynakları (.syso) ve derleme."""
import os
import pathlib
import shutil
import struct
import subprocess
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PC = pathlib.Path(__file__).resolve().parent
ROOT = PC.parent
DIST = ROOT / 'dist'
OUT = ROOT / 'dist-pc'
VERSION = (1, 1, 0, 0)

# ---------- 1) Web uygulaması ----------
www = PC / 'www'
shutil.rmtree(www, ignore_errors=True)
(www / 'fonts').mkdir(parents=True)
for f in ['index.html', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png']:
    shutil.copy(DIST / f, www / f)
for f in (ROOT / 'android' / 'fonts').iterdir():
    shutil.copy(f, www / 'fonts' / f.name)

# ---------- 2) Simge (.ico) ----------
logo = Image.open(ROOT / 'assets' / 'logo-lc.png').convert('RGB')
lum = np.asarray(logo).astype(int).mean(axis=2)
ys, xs = np.where(lum > 45)
cx, cy, mono_w = (xs.min() + xs.max()) / 2, (ys.min() + ys.max()) / 2, xs.max() - xs.min()


def crop(fill):
    side = mono_w / fill
    return logo.crop(tuple(round(v) for v in (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)))


def rounded(img, px, radius=0.2):
    big = img.resize((px * 4, px * 4), Image.LANCZOS)
    mask = Image.new('L', big.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big.width - 1, big.height - 1), radius=int(big.width * radius), fill=255)
    out = Image.new('RGBA', big.size, (0, 0, 0, 0))
    out.paste(big, (0, 0), mask)
    out = out.resize((px, px), Image.LANCZOS)
    if px <= 48:
        out = out.filter(ImageFilter.UnsharpMask(radius=0.6, percent=60, threshold=1))
    return out


def bmp_frame(img):
    # 32 bit BGRA, alttan üste; ardından saydamlık maskesi (eski bileşenler için)
    w, h = img.size
    px = np.asarray(img.convert('RGBA'))[::-1]
    bgra = px[:, :, [2, 1, 0, 3]].tobytes()
    row = ((w + 31) // 32) * 4
    mask = bytearray(row * h)
    for y in range(h):
        for x in range(w):
            if px[y, x, 3] == 0:
                mask[y * row + x // 8] |= 0x80 >> (x % 8)
    head = struct.pack('<IiiHHIIiiII', 40, w, h * 2, 1, 32, 0, len(bgra) + len(mask), 0, 0, 0, 0)
    return head + bgra + bytes(mask)


def png_frame(img):
    import io
    buf = io.BytesIO()
    img.save(buf, format='PNG', optimize=True)
    return buf.getvalue()


sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
blobs = []
for s in sizes:
    img = rounded(crop(0.84 if s <= 32 else 0.66), s)
    blobs.append(bmp_frame(img) if s <= 48 else png_frame(img))
ico = struct.pack('<HHH', 0, 1, len(sizes))
offset = 6 + 16 * len(sizes)
for s, b in zip(sizes, blobs):
    ico += struct.pack('<BBBBHHII', s % 256, s % 256, 0, 0, 1, 32, len(b), offset)
    offset += len(b)
(PC / 'lc.ico').write_bytes(ico + b''.join(blobs))

# ---------- 3) Windows kaynakları: simge, sürüm bilgisi, manifest ----------
LANG = 0x0409
RT_ICON, RT_GROUP_ICON, RT_VERSION, RT_MANIFEST = 3, 14, 16, 24


def ico_resources(ico):
    _, _, count = struct.unpack_from('<HHH', ico, 0)
    res, grp = [], struct.pack('<HHH', 0, 1, count)
    for i in range(count):
        w, h, colors, rsv, planes, bpp, size, offset = struct.unpack_from('<BBBBHHII', ico, 6 + 16 * i)
        data = ico[offset:offset + size]
        res.append((RT_ICON, i + 1, LANG, data))
        grp += struct.pack('<BBBBHHIH', w, h, colors, 0, 1, 32, len(data), i + 1)
    res.append((RT_GROUP_ICON, 1, LANG, grp))
    return res


def pad4(b):
    return b + b'\0' * ((4 - len(b) % 4) % 4)


def vs_node(key, value=b'', value_len=None, typ=1, children=()):
    k = (key + '\0').encode('utf-16-le')
    body = pad4(struct.pack('<HHH', 0, 0, 0) + k)[6:]
    body += value
    if children:
        body = pad4(struct.pack('<HHH', 0, 0, 0) + body)[6:]
        for c in children:
            body += pad4(c)
    length = 6 + len(body)
    return struct.pack('<HHH', length, len(value) if value_len is None else value_len, typ) + body


def vs_string(key, text):
    v = (text + '\0').encode('utf-16-le')
    return vs_node(key, v, value_len=len(text) + 1, typ=1)


ms, ls = (VERSION[0] << 16) | VERSION[1], (VERSION[2] << 16) | VERSION[3]
fixed = struct.pack('<13I', 0xFEEF04BD, 0x00010000, ms, ls, ms, ls, 0x3F, 0, 0x40004, 1, 0, 0, 0)
ver_text = '.'.join(map(str, VERSION))
strings = [vs_string(k, v) for k, v in [
    ('CompanyName', 'isaemir'), ('FileDescription', 'Life Calculator'), ('FileVersion', ver_text),
    ('InternalName', 'LifeCalculator'), ('LegalCopyright', 'isaemir'), ('OriginalFilename', 'Life Calculator.exe'),
    ('ProductName', 'Life Calculator'), ('ProductVersion', ver_text)]]
string_table = vs_node('041F04B0', children=strings)
string_info = vs_node('StringFileInfo', children=[string_table])
var_info = vs_node('VarFileInfo', children=[vs_node('Translation', struct.pack('<HH', 0x041F, 0x04B0), value_len=4, typ=0)])
version_res = vs_node('VS_VERSION_INFO', fixed, value_len=len(fixed), typ=0, children=[string_info, var_info])

manifest = b'''<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <assemblyIdentity type="win32" name="isaemir.LifeCalculator" version="1.0.0.0" processorArchitecture="amd64"/>
  <description>Life Calculator</description>
  <dependency><dependentAssembly><assemblyIdentity type="win32" name="Microsoft.Windows.Common-Controls" version="6.0.0.0" processorArchitecture="*" publicKeyToken="6595b64144ccf1df" language="*"/></dependentAssembly></dependency>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1"><application><supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/></application></compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3"><windowsSettings>
    <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/pm</dpiAware>
    <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
  </windowsSettings></application>
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3"><security><requestedPrivileges><requestedExecutionLevel level="asInvoker" uiAccess="false"/></requestedPrivileges></security></trustInfo>
</assembly>
'''

resources = ico_resources((PC / 'lc.ico').read_bytes()) + [(RT_VERSION, 1, LANG, version_res), (RT_MANIFEST, 1, LANG, manifest)]


def rsrc_section(res):
    types = sorted({r[0] for r in res})
    names = {t: sorted({r[1] for r in res if r[0] == t}) for t in types}
    langs = {(t, n): sorted({r[2] for r in res if r[0] == t and r[1] == n}) for t in types for n in names[t]}
    data = {(r[0], r[1], r[2]): r[3] for r in res}
    off = 16 + 8 * len(types)
    name_off, lang_off, entry_off, data_off = {}, {}, {}, {}
    for t in types:
        name_off[t] = off
        off += 16 + 8 * len(names[t])
    for t in types:
        for n in names[t]:
            lang_off[(t, n)] = off
            off += 16 + 8 * len(langs[(t, n)])
    keys = [(t, n, l) for t in types for n in names[t] for l in langs[(t, n)]]
    for k in keys:
        entry_off[k] = off
        off += 16
    for k in keys:
        off = (off + 7) & ~7
        data_off[k] = off
        off += len(data[k])
    buf = bytearray(off)

    def directory(o, entries):
        struct.pack_into('<IIHHHH', buf, o, 0, 0, 0, 0, 0, len(entries))
        for i, (ident, target) in enumerate(entries):
            struct.pack_into('<II', buf, o + 16 + 8 * i, ident, target)

    directory(0, [(t, 0x80000000 | name_off[t]) for t in types])
    for t in types:
        directory(name_off[t], [(n, 0x80000000 | lang_off[(t, n)]) for n in names[t]])
        for n in names[t]:
            directory(lang_off[(t, n)], [(l, entry_off[(t, n, l)]) for l in langs[(t, n)]])
    relocs = []
    for k in keys:
        struct.pack_into('<IIII', buf, entry_off[k], data_off[k], len(data[k]), 0, 0)
        relocs.append(entry_off[k])
        buf[data_off[k]:data_off[k] + len(data[k])] = data[k]
    return bytes(buf), relocs


def coff(section, relocs):
    data_ptr = 20 + 40
    reloc_ptr = data_ptr + len(section)
    sym_ptr = reloc_ptr + 10 * len(relocs)
    fh = struct.pack('<HHIIIHH', 0x8664, 1, 0, sym_ptr, 1, 0, 0)
    sh = struct.pack('<8sIIIIIIHHI', b'.rsrc\0\0\0', 0, 0, len(section), data_ptr, reloc_ptr, 0, len(relocs), 0, 0x40000040)
    rel = b''.join(struct.pack('<IIH', o, 0, 0x0003) for o in relocs)  # IMAGE_REL_AMD64_ADDR32NB
    sym = struct.pack('<8sIhHBB', b'.rsrc\0\0\0', 0, 1, 0, 3, 0)
    return fh + sh + section + rel + sym + struct.pack('<I', 4)


section, relocs = rsrc_section(resources)
(PC / 'rsrc_windows_amd64.syso').write_bytes(coff(section, relocs))

# ---------- 4) Derleme ----------
OUT.mkdir(exist_ok=True)
env = dict(os.environ, GOOS='windows', GOARCH='amd64', CGO_ENABLED='0', GOFLAGS='-mod=mod')
exe = OUT / 'Life Calculator.exe'
subprocess.run(['go', 'build', '-trimpath', '-ldflags', '-H windowsgui -s -w', '-o', str(exe), '.'], cwd=PC, env=env, check=True)
if '--linux' in sys.argv:
    lenv = dict(os.environ, CGO_ENABLED='0', GOFLAGS='-mod=mod')
    subprocess.run(['go', 'build', '-trimpath', '-o', '/tmp/lc-pc-linux', '.'], cwd=PC, env=lenv, check=True)
print(f'{exe.name}: {exe.stat().st_size // 1024} KB')
