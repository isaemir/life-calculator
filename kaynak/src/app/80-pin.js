  /* ---------- PIN ---------- */
  async function hashPin(salt, pin) {
    const txt = `${salt}:${pin}`;
    if (window.crypto && crypto.subtle && window.isSecureContext) {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
      return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'f' + (h >>> 0).toString(16);
  }
  function randHex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map(b => b.toString(16).padStart(2, '0')).join(''); }
  function randDigits(n) { const a = new Uint32Array(n); crypto.getRandomValues(a); return Array.from(a).map(x => x % 10).join(''); }

  function pinPadHtml(title, sub) {
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
    return `<div class="pin-title">${esc(title)}</div><div class="pin-sub">${esc(sub || '')}</div>
      <div class="dots">${'<span></span>'.repeat(4)}</div>
      <div class="keypad">${keys.map(k => {
        if (k === '') return '<span></span>';
        if (k === 'del') return `<button type="button" class="key fn" data-key="del" aria-label="Sil">${icon('backspace', 26)}</button>`;
        return `<button type="button" class="key" data-key="${k}">${k}</button>`;
      }).join('')}</div>`;
  }
  function attachPinPad(root, onComplete) {
    let val = '';
    let busy = false;
    const paint = () => root.querySelectorAll('.dots span').forEach((d, i) => d.classList.toggle('on', i < val.length));
    root.addEventListener('click', ev => {
      const k = ev.target.closest('[data-key]');
      if (!k || busy) return;
      if (k.dataset.key === 'del') val = val.slice(0, -1);
      else if (val.length < 4) val += k.dataset.key;
      paint();
      if (val.length === 4) {
        busy = true;
        const v = val;
        setTimeout(async () => {
          const again = await onComplete(v);
          busy = false;
          if (again) { val = ''; paint(); }
        }, 120);
      }
    });
    return {
      shake() { const d = root.querySelector('.dots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); },
      setSub(t) { root.querySelector('.pin-sub').textContent = t; },
    };
  }
  function showLock() {
    if (!state.data.settings.pin) return;
    showIntro('lock');
  }
  function unlock() { exitIntro(); }
  async function forgotPin() {
    const code = await askInput({ title: 'Kurtarma kodu', text: 'PIN koyarken verilen 8 haneli kurtarma kodunu yaz.', placeholder: '1234 5678', inputmode: 'numeric' });
    if (code == null) return;
    const p = state.data.settings.pin;
    const digits = code.replace(/\D/g, '');
    if (p && p.recoveryHash && await hashPin(p.recoverySalt, digits) === p.recoveryHash) {
      state.data.settings.pin = null;
      persist();
      unlock();
      render();
      toast("PIN kaldırıldı. İstersen Ayarlar'dan yenisini koy");
    } else {
      toast('Kurtarma kodu yanlış', 'bad');
    }
  }
  function openPinSetup(isChange) {
    let first = null;
    openSheet(sheetHead(isChange ? "PIN'i değiştir" : 'PIN koy') + `<div class="pin-wrap">${pinPadHtml('Yeni PIN', '4 haneli bir PIN seç')}</div>`, sheet => {
      const pad = attachPinPad(sheet.querySelector('.pin-wrap'), async v => {
        if (!first) { first = v; pad.setSub("Aynı PIN'i tekrar gir"); return true; }
        if (v !== first) { first = null; pad.shake(); pad.setSub("PIN'ler eşleşmedi, baştan gir"); return true; }
        const salt = randHex(16);
        const recoverySalt = randHex(16);
        const code = randDigits(8);
        state.data.settings.pin = { salt, hash: await hashPin(salt, v), recoverySalt, recoveryHash: await hashPin(recoverySalt, code) };
        persist();
        showRecovery(code);
        return false;
      });
    });
  }
  function showRecovery(code) {
    const sheet = $('.sheet');
    if (!sheet) return;
    sheet.innerHTML = `<div class="sheet-head"><h2>PIN hazır</h2></div>
      <p class="hint">PIN'i unutursan uygulamayı bu kurtarma koduyla açarsın. Bir yere not et (ör. Notlar uygulamasına). Bu kod bir daha gösterilmeyecek.</p>
      <div class="recovery">${code.slice(0, 4)} ${code.slice(4)}</div>
      <button class="btn primary block" data-action="close-sheet-render">Not aldım</button>`;
  }
  function verifyPinThen(title, next) {
    openSheet(sheetHead(title) + `<div class="pin-wrap">${pinPadHtml('Mevcut PIN', "Önce şu anki PIN'ini gir")}</div>`, sheet => {
      const pad = attachPinPad(sheet.querySelector('.pin-wrap'), async v => {
        const p = state.data.settings.pin;
        if (p && await hashPin(p.salt, v) === p.hash) { next(); return false; }
        pad.shake();
        pad.setSub('PIN yanlış');
        return true;
      });
    });
  }
