"""src/ altındaki parçaları dist/ altında yayına hazır dosyalara dönüştürür."""
import hashlib
import pathlib
import shutil
import subprocess
import sys

root = pathlib.Path(__file__).parent
src = root / 'src'
dist = root / 'dist'
dist.mkdir(exist_ok=True)

html = (src / 'index.template.html').read_text(encoding='utf-8')
parts = {
    '/*__CSS__*/': ''.join((src / f).read_text(encoding='utf-8') for f in ('fonts.css', 'style.css', 'style-ext.css', 'style-plus.css')),
    '/*__CORE__*/': (src / 'core.js').read_text(encoding='utf-8'),
    '/*__CAL__*/': (src / 'cal.js').read_text(encoding='utf-8'),
    '/*__STUDY__*/': (src / 'study.js').read_text(encoding='utf-8'),
    '/*__XLSX__*/': (src / 'xlsx.js').read_text(encoding='utf-8'),
    '/*__LIFE__*/': (src / 'life.js').read_text(encoding='utf-8'),
    '/*__PARA__*/': (src / 'para.js').read_text(encoding='utf-8'),
    '/*__PLUS__*/': (src / 'plus.js').read_text(encoding='utf-8'),
    '/*__SYNC__*/': (src / 'sync.js').read_text(encoding='utf-8'),
    '/*__APP__*/': "/* Life Calculator - ekranlar */\n(function () {\n  'use strict';\n"
        + '\n'.join(f.read_text(encoding='utf-8') for f in sorted((src / 'app').glob('*.js')))
        + '})();\n',
}
for marker, content in parts.items():
    assert '</script' not in content.lower() or marker == '/*__CSS__*/', f'{marker} içinde </script var'
    assert marker in html, marker
    html = html.replace(marker, content)
(dist / 'index.html').write_text(html, encoding='utf-8')

shutil.copy(src / 'manifest.webmanifest', dist / 'manifest.webmanifest')
# iPhone açılış görselleri (make_splash.py ile üretilir, src/splash/ altında durur)
(dist / 'splash').mkdir(exist_ok=True)
for f in sorted((src / 'splash').glob('*.png')):
    shutil.copy(f, dist / 'splash' / f.name)
subprocess.run([sys.executable, str(root / 'make_icons.py'), str(dist)], check=True)

version = hashlib.sha1(html.encode('utf-8')).hexdigest()[:10]
sw = (src / 'sw.js').read_text(encoding='utf-8').replace('__VERSION__', version)
(dist / 'sw.js').write_text(sw, encoding='utf-8')

for f in sorted(dist.iterdir()):
    if f.is_file():
        print(f'{f.name:24} {f.stat().st_size:>8} bayt')
print('açılış görselleri', len(list((dist / 'splash').glob('*.png'))))
print('sürüm', version)
