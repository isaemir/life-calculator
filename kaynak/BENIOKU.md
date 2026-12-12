# Life Calculator · kaynak kod

Bu klasör, depodaki yayında olan `index.html`'in kaynağıdır. GitHub Pages yalnız depo kökündeki
`index.html`'i yayınlar; buradaki dosyalar yedek ve denetim içindir. `.github/workflows/guncelle.yml`
her yüklemede birim testlerini çalıştırır ve kökteki `index.html`'in bu kaynaktan aynen üretildiğini
doğrular. Aynı iş, depo köküne yüklenen güncelleme zip'ini de açıp yayına alır (iPhone'dan yükleme için).

| Klasör / dosya | İçinde ne var |
| --- | --- |
| `src/` | Uygulama: hesap modülleri (`core.js`, `para.js`, `plus.js`…), ekranlar (`src/app/*.js`), stiller |
| `build.py` | `src/`'yi birleştirip `dist/index.html`, `sw.js` ve simgeleri üretir |
| `tests/` | Birim testleri (`node tests/para.test.js` gibi) ve tarayıcı testleri (Playwright) |
| `pc/` | Windows programının (Go) kaynağı; `python3 pc/build.py` ile derlenir |
| `assets/` | Logo |
| `make_*.py` | Simge, açılış görseli ve Android görsellerini üreten yardımcılar |

Android uygulamasının kaynağı depo kökündeki `android/` klasöründedir; APK'yı
`.github/workflows/android.yml` üretir.

## Derleme

```
python3 -m pip install pillow numpy
python3 build.py          # dist/ klasörünü üretir
for f in tests/*.test.js; do node "$f"; done
```

Gizli anahtarlar (Android imza anahtarı, eşitleme anahtarı, Gemini anahtarı) bu klasörde ve depoda
**yoktur**: imza anahtarı yalnız GitHub'daki `LC_SIGNING` sırrında, diğerleri yalnız cihazlarda durur.
