"""APK'ya giren index.html'e Android yazı tiplerini ekler (iPhone sürümüne dokunmaz)."""
import pathlib
import sys

html_path, css_path = (pathlib.Path(p) for p in sys.argv[1:3])
html = html_path.read_text(encoding='utf-8')
css = css_path.read_text(encoding='utf-8')
if '</head>' not in html:
    sys.exit('index.html içinde </head> bulunamadı')
html = html.replace('</head>', f'<style id="lc-android-fonts">\n{css}</style>\n</head>', 1)
html_path.write_text(html, encoding='utf-8')
print('yazı tipleri eklendi')
