//go:build windows

package main

import (
	"bytes"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
	"unsafe"
)

func init() { runtime.LockOSThread() } // pencere ve simge döngüsü ana iş parçacığında

var (
	user32   = syscall.NewLazyDLL("user32.dll")
	shell32  = syscall.NewLazyDLL("shell32.dll")
	ole32    = syscall.NewLazyDLL("ole32.dll")
	kernel32 = syscall.NewLazyDLL("kernel32.dll")
	advapi32 = syscall.NewLazyDLL("advapi32.dll")

	pMessageBoxW              = user32.NewProc("MessageBoxW")
	pRegisterClassExW         = user32.NewProc("RegisterClassExW")
	pCreateWindowExW          = user32.NewProc("CreateWindowExW")
	pDefWindowProcW           = user32.NewProc("DefWindowProcW")
	pGetMessageW              = user32.NewProc("GetMessageW")
	pTranslateMessage         = user32.NewProc("TranslateMessage")
	pDispatchMessageW         = user32.NewProc("DispatchMessageW")
	pPostMessageW             = user32.NewProc("PostMessageW")
	pPostQuitMessage          = user32.NewProc("PostQuitMessage")
	pCreatePopupMenu          = user32.NewProc("CreatePopupMenu")
	pAppendMenuW              = user32.NewProc("AppendMenuW")
	pTrackPopupMenu           = user32.NewProc("TrackPopupMenu")
	pDestroyMenu              = user32.NewProc("DestroyMenu")
	pSetForegroundWindow      = user32.NewProc("SetForegroundWindow")
	pAllowSetForegroundWindow = user32.NewProc("AllowSetForegroundWindow")
	pGetCursorPos             = user32.NewProc("GetCursorPos")
	pLoadImageW               = user32.NewProc("LoadImageW")
	pGetSystemMetrics         = user32.NewProc("GetSystemMetrics")
	pSystemParametersInfoW    = user32.NewProc("SystemParametersInfoW")
	pGetDpiForSystem          = user32.NewProc("GetDpiForSystem")
	pRegisterHotKey           = user32.NewProc("RegisterHotKey")
	pRegisterWindowMessageW   = user32.NewProc("RegisterWindowMessageW")
	pEnumWindows              = user32.NewProc("EnumWindows")
	pGetClassNameW            = user32.NewProc("GetClassNameW")
	pGetWindowTextW           = user32.NewProc("GetWindowTextW")
	pIsWindowVisible          = user32.NewProc("IsWindowVisible")
	pIsIconic                 = user32.NewProc("IsIconic")
	pShowWindow               = user32.NewProc("ShowWindow")
	pShellNotifyIconW         = shell32.NewProc("Shell_NotifyIconW")
	pShellExecuteW            = shell32.NewProc("ShellExecuteW")
	pSHGetKnownFolderPath     = shell32.NewProc("SHGetKnownFolderPath")
	pCoInitializeEx           = ole32.NewProc("CoInitializeEx")
	pCoUninitialize           = ole32.NewProc("CoUninitialize")
	pCoCreateInstance         = ole32.NewProc("CoCreateInstance")
	pCoTaskMemFree            = ole32.NewProc("CoTaskMemFree")
	pGetModuleHandleW         = kernel32.NewProc("GetModuleHandleW")
	pRegCreateKeyExW          = advapi32.NewProc("RegCreateKeyExW")
	pRegSetValueExW           = advapi32.NewProc("RegSetValueExW")
	pRegDeleteKeyW            = advapi32.NewProc("RegDeleteKeyW")
	pRegCloseKey              = advapi32.NewProc("RegCloseKey")
)

func platformInit() {}

func wstr(s string) []uint16 {
	u, _ := syscall.UTF16FromString(s)
	return u
}
func wptr(u []uint16) uintptr { return uintptr(unsafe.Pointer(&u[0])) }

func copyW(dst []uint16, s string) {
	u := wstr(s)
	if len(u) > len(dst) {
		u = u[:len(dst)]
		u[len(u)-1] = 0
	}
	copy(dst, u)
}

func showMessage(title, text string, flags uintptr) uintptr {
	t, c := wstr(text), wstr(title)
	r, _, _ := pMessageBoxW.Call(0, wptr(t), wptr(c), flags|0x10000) // MB_SETFOREGROUND
	runtime.KeepAlive(t)
	runtime.KeepAlive(c)
	return r
}

func messageBox(title, text string, isErr bool) {
	flags := uintptr(0x40) // MB_ICONINFORMATION
	if isErr {
		flags = 0x10 // MB_ICONERROR
	}
	showMessage(title, text, flags)
}

// Evet/Hayır sorusu; defaultNo ise Enter "Hayır" olur.
func askYesNo(title, text string, defaultNo bool) bool {
	flags := uintptr(0x4 | 0x20) // MB_YESNO | MB_ICONQUESTION
	if defaultNo {
		flags |= 0x100 // MB_DEFBUTTON2
	}
	return showMessage(title, text, flags) == 6 // IDYES
}

/* ---------- Klasörler ---------- */

type guid struct {
	Data1        uint32
	Data2, Data3 uint16
	Data4        [8]byte
}

var (
	folderDesktop  = guid{0xB4BFCC3A, 0xDB2C, 0x424C, [8]byte{0xB0, 0x29, 0x7F, 0xE9, 0x9A, 0x87, 0xC6, 0x41}}
	folderPrograms = guid{0xA77F5D77, 0x2E2B, 0x44C3, [8]byte{0xA6, 0xA2, 0xAB, 0xA6, 0x01, 0x05, 0x4A, 0x51}}
	folderStartup  = guid{0xB97D20BB, 0xF46A, 0x4C97, [8]byte{0xBA, 0x10, 0x5E, 0x36, 0x08, 0x43, 0x08, 0x54}}
	clsidShellLink = guid{0x00021401, 0, 0, [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidShellLinkW  = guid{0x000214F9, 0, 0, [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
	iidPersistFile = guid{0x0000010B, 0, 0, [8]byte{0xC0, 0, 0, 0, 0, 0, 0, 0x46}}
)

func knownFolder(id *guid) (string, error) {
	var p *uint16
	hr, _, _ := pSHGetKnownFolderPath.Call(uintptr(unsafe.Pointer(id)), 0, 0, uintptr(unsafe.Pointer(&p)))
	if hr != 0 || p == nil {
		return "", fmt.Errorf("klasör bulunamadı (%x)", hr)
	}
	defer pCoTaskMemFree.Call(uintptr(unsafe.Pointer(p)))
	n := 0
	for *(*uint16)(unsafe.Add(unsafe.Pointer(p), n*2)) != 0 {
		n++
	}
	return syscall.UTF16ToString(unsafe.Slice(p, n)), nil
}

func localAppData() string {
	if d := os.Getenv("LOCALAPPDATA"); d != "" {
		return d
	}
	h, _ := os.UserHomeDir()
	return filepath.Join(h, "AppData", "Local")
}
func dataDirectory() string { return filepath.Join(localAppData(), appName) }
func installDir() string    { return filepath.Join(localAppData(), "Programs", appName) }
func installedExe() string  { return filepath.Join(installDir(), appName+".exe") }
func iconPath() string      { return filepath.Join(installDir(), "lc.ico") }

/* ---------- Kısayollar (COM IShellLinkW) ---------- */

// COM nesnesi: ilk alanı yöntem tablosunu gösterir (Windows'un belleğinde durur).
type comObject struct{ vtbl *[32]uintptr }

func (o *comObject) call(index int, args ...uintptr) uintptr {
	r, _, _ := syscall.SyscallN(o.vtbl[index], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	return r
}

func createShortcut(lnk, target, args, desc string) error {
	done := make(chan error, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		hr, _, _ := pCoInitializeEx.Call(0, 2) // COINIT_APARTMENTTHREADED
		if hr == 0 || hr == 1 {
			defer pCoUninitialize.Call()
		}
		var sl *comObject
		hr, _, _ = pCoCreateInstance.Call(uintptr(unsafe.Pointer(&clsidShellLink)), 0, 1, uintptr(unsafe.Pointer(&iidShellLinkW)), uintptr(unsafe.Pointer(&sl)))
		if hr != 0 || sl == nil {
			done <- fmt.Errorf("kısayol oluşturulamadı (%x)", hr)
			return
		}
		defer sl.call(2) // Release
		t, a, w, d, ic := wstr(target), wstr(args), wstr(filepath.Dir(target)), wstr(desc), wstr(iconPath())
		sl.call(20, wptr(t))     // SetPath
		sl.call(11, wptr(a))     // SetArguments
		sl.call(9, wptr(w))      // SetWorkingDirectory
		sl.call(7, wptr(d))      // SetDescription
		sl.call(17, wptr(ic), 0) // SetIconLocation
		var pf *comObject
		if hr := sl.call(0, uintptr(unsafe.Pointer(&iidPersistFile)), uintptr(unsafe.Pointer(&pf))); hr != 0 || pf == nil {
			done <- fmt.Errorf("kısayol kaydedilemedi (%x)", hr)
			return
		}
		defer pf.call(2)
		p := wstr(lnk)
		hr2 := pf.call(6, wptr(p), 1) // Save
		runtime.KeepAlive(t)
		runtime.KeepAlive(a)
		runtime.KeepAlive(w)
		runtime.KeepAlive(d)
		runtime.KeepAlive(ic)
		runtime.KeepAlive(p)
		if hr2 != 0 {
			done <- fmt.Errorf("kısayol kaydedilemedi (%x)", hr2)
			return
		}
		done <- nil
	}()
	select {
	case err := <-done:
		return err
	case <-time.After(10 * time.Second):
		return errors.New("kısayol zaman aşımı")
	}
}

const shortcutDesc = "Kasa, ajanda, kalori, ders ve daha fazlası"

func shortcutPaths() []string {
	var out []string
	for _, id := range []*guid{&folderDesktop, &folderPrograms} {
		if d, err := knownFolder(id); err == nil {
			out = append(out, filepath.Join(d, appName+".lnk"))
		}
	}
	return out
}

func makeShortcuts() error {
	_ = os.WriteFile(iconPath(), iconICO, 0o644)
	var errs []string
	for _, p := range shortcutPaths() {
		if err := createShortcut(p, installedExe(), "", shortcutDesc); err != nil {
			errs = append(errs, err.Error())
		}
	}
	if len(errs) > 0 {
		return errors.New(strings.Join(errs, "; "))
	}
	return nil
}

func startupLink() string {
	d, err := knownFolder(&folderStartup)
	if err != nil {
		return ""
	}
	return filepath.Join(d, appName+".lnk")
}

func autostartOn() bool {
	p := startupLink()
	if p == "" {
		return false
	}
	_, err := os.Stat(p)
	return err == nil
}

func setAutostart(on bool) error {
	p := startupLink()
	if p == "" {
		return errors.New("Başlangıç klasörü bulunamadı")
	}
	if !on {
		err := os.Remove(p)
		if errors.Is(err, os.ErrNotExist) {
			return nil
		}
		return err
	}
	return createShortcut(p, installedExe(), "--background", "Life Calculator (arka planda)")
}

/* ---------- Kurulum: programı kendi klasörüne kopyalar, simgeleri oluşturur ---------- */

func sameFile(a, b string) bool {
	ha, ea := fileHash(a)
	hb, eb := fileHash(b)
	return ea == nil && eb == nil && bytes.Equal(ha, hb)
}

func fileHash(p string) ([]byte, error) {
	f, err := os.Open(p)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return nil, err
	}
	return h.Sum(nil), nil
}

func selfPath() string {
	self, err := os.Executable()
	if err != nil {
		return ""
	}
	if s, err := filepath.EvalSymlinks(self); err == nil {
		self = s
	}
	return filepath.Clean(self)
}

func installIfNeeded(o options) bool {
	self := selfPath()
	if self == "" {
		return false
	}
	if strings.EqualFold(self, filepath.Clean(installedExe())) {
		if _, err := os.Stat(iconPath()); err != nil {
			_ = os.WriteFile(iconPath(), iconICO, 0o644)
		}
		registerUninstall()
		return false
	}
	_, statErr := os.Stat(installedExe())
	first := statErr != nil
	changed := first || !sameFile(self, installedExe())
	if changed {
		quitRunning(dataDirectory())
		_ = os.MkdirAll(installDir(), 0o755)
		var cerr error
		for i := 0; i < 30; i++ {
			if cerr = copyFile(self, installedExe()); cerr == nil {
				break
			}
			time.Sleep(200 * time.Millisecond)
		}
		if cerr != nil {
			messageBox(appName, "Program kurulamadı: "+cerr.Error(), true)
			return true
		}
	}
	_ = os.WriteFile(iconPath(), iconICO, 0o644)
	_ = makeShortcuts()
	args := []string{}
	if o.mode == "quick" {
		args = append(args, "--quick")
	}
	if first {
		args = append(args, "--installed")
	} else if changed {
		args = append(args, "--updated")
	}
	cmd := exec.Command(installedExe(), args...)
	cmd.Dir = installDir()
	if err := cmd.Start(); err != nil {
		messageBox(appName, "Program başlatılamadı: "+err.Error(), true)
	}
	return true
}

func copyFile(src, dst string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	tmp := dst + ".yeni"
	out, err := os.Create(tmp)
	if err != nil {
		return err
	}
	if _, err := io.Copy(out, in); err != nil {
		out.Close()
		return err
	}
	if err := out.Close(); err != nil {
		return err
	}
	_ = os.Remove(dst + ".eski")
	if _, err := os.Stat(dst); err == nil {
		if err := os.Rename(dst, dst+".eski"); err != nil { // çalışan program dosyası da yeniden adlandırılabilir
			return err
		}
	}
	return os.Rename(tmp, dst)
}

/* ---------- Windows "Yüklü uygulamalar" kaydı ve kaldırma ---------- */

const (
	hkeyCurrentUser = 0x80000001
	uninstallKey    = `Software\Microsoft\Windows\CurrentVersion\Uninstall\LifeCalculator`
)

func registerUninstall() {
	k := wstr(uninstallKey)
	var key uintptr
	r, _, _ := pRegCreateKeyExW.Call(hkeyCurrentUser, wptr(k), 0, 0, 0, 0x20006 /*KEY_WRITE*/, 0, uintptr(unsafe.Pointer(&key)), 0)
	runtime.KeepAlive(k)
	if r != 0 {
		return
	}
	defer pRegCloseKey.Call(key)
	exe := installedExe()
	size := uint32(0)
	if st, err := os.Stat(exe); err == nil {
		size = uint32(st.Size() / 1024)
	}
	setStr := func(name, val string) {
		n, v := wstr(name), wstr(val)
		pRegSetValueExW.Call(key, wptr(n), 0, 1 /*REG_SZ*/, wptr(v), uintptr(len(v)*2))
		runtime.KeepAlive(n)
		runtime.KeepAlive(v)
	}
	setNum := func(name string, val uint32) {
		n := wstr(name)
		pRegSetValueExW.Call(key, wptr(n), 0, 4 /*REG_DWORD*/, uintptr(unsafe.Pointer(&val)), 4)
		runtime.KeepAlive(n)
	}
	setStr("DisplayName", appName)
	setStr("DisplayIcon", exe+",0")
	setStr("DisplayVersion", version)
	setStr("Publisher", "isaemir")
	setStr("InstallLocation", installDir())
	setStr("UninstallString", `"`+exe+`" --uninstall`)
	setNum("NoModify", 1)
	setNum("NoRepair", 1)
	setNum("EstimatedSize", size)
}

func runSpecial(o options) bool {
	switch {
	case o.uninstall:
		uninstall()
		return true
	case o.uninstallFinish:
		uninstallFinish(o.purge)
		return true
	}
	return false
}

func uninstall() {
	if !askYesNo(appName, "Life Calculator bu bilgisayardan kaldırılsın mı?", false) {
		return
	}
	purge := askYesNo(appName, "Bu bilgisayardaki Life Calculator kayıtların da silinsin mi?\n\n"+
		"Evet: bu bilgisayardaki tüm kayıtlar silinir. Eşitleme ya da yedek yoksa geri getirilemez.\n"+
		"Hayır: kayıtlar kalır; programı yeniden kurarsan kaldığın yerden devam edersin.", true)
	quitRunning(dataDirectory())
	for _, p := range shortcutPaths() {
		_ = os.Remove(p)
	}
	if p := startupLink(); p != "" {
		_ = os.Remove(p)
	}
	k := wstr(uninstallKey)
	pRegDeleteKeyW.Call(hkeyCurrentUser, wptr(k))
	runtime.KeepAlive(k)
	// Çalışan program dosyası kendini silemez: geçici bir kopyası kapanmasını bekleyip klasörü siler
	tmp := filepath.Join(os.TempDir(), "Life Calculator kaldir.exe")
	if err := copyPlain(selfPath(), tmp); err != nil {
		messageBox(appName, "Program klasörü silinemedi: "+installDir(), true)
		return
	}
	args := []string{"--uninstall-finish"}
	if purge {
		args = append(args, "--purge")
	}
	cmd := exec.Command(tmp, args...)
	cmd.Dir = os.TempDir()
	if err := cmd.Start(); err != nil {
		messageBox(appName, "Program klasörü silinemedi: "+installDir(), true)
	}
}

func copyPlain(src, dst string) error {
	b, err := os.ReadFile(src)
	if err != nil {
		return err
	}
	return os.WriteFile(dst, b, 0o755)
}

func removeWithRetry(dir string, wait time.Duration) bool {
	deadline := time.Now().Add(wait)
	for {
		if err := os.RemoveAll(dir); err == nil {
			return true
		}
		if time.Now().After(deadline) {
			return false
		}
		time.Sleep(300 * time.Millisecond)
	}
}

func uninstallFinish(purge bool) {
	time.Sleep(700 * time.Millisecond)
	ok := removeWithRetry(installDir(), 20*time.Second)
	if purge {
		ok = removeWithRetry(dataDirectory(), 20*time.Second) && ok
	}
	if ok {
		messageBox(appName, "Life Calculator kaldırıldı.", false)
	} else {
		messageBox(appName, "Bazı dosyalar silinemedi. Bilgisayarı yeniden başlatınca şu klasörleri silebilirsin:\n"+installDir()+"\n"+dataDirectory(), true)
	}
}

/* ---------- Tarayıcı penceresi (Microsoft Edge uygulama penceresi) ---------- */

const (
	mainTitle  = "Life Calculator\u200b"                 // sunucu sayfa başlığına görünmez bir işaret ekler
	quickTitle = "Hızlı harcama · Life Calculator\u200b" // hızlı ekleme penceresi
)

var (
	browserMu  sync.Mutex
	browserCmd *exec.Cmd
	quitting   atomic.Bool

	enumMu     sync.Mutex
	enumTitles map[string]bool
	enumFound  []uintptr
	enumProc   = syscall.NewCallback(func(hwnd, _ uintptr) uintptr {
		var cls [64]uint16
		n, _, _ := pGetClassNameW.Call(hwnd, uintptr(unsafe.Pointer(&cls[0])), uintptr(len(cls)))
		if n == 0 || syscall.UTF16ToString(cls[:n]) != "Chrome_WidgetWin_1" {
			return 1
		}
		if v, _, _ := pIsWindowVisible.Call(hwnd); v == 0 {
			return 1
		}
		var t [256]uint16
		n, _, _ = pGetWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&t[0])), uintptr(len(t)))
		if enumTitles[syscall.UTF16ToString(t[:n])] {
			enumFound = append(enumFound, hwnd)
		}
		return 1
	})
)

func findBrowser() string {
	pf86, pf, la := os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramFiles"), localAppData()
	cands := []string{
		filepath.Join(pf86, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(pf, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(la, `Microsoft\Edge\Application\msedge.exe`),
		filepath.Join(pf, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(pf86, `Google\Chrome\Application\chrome.exe`),
		filepath.Join(la, `Google\Chrome\Application\chrome.exe`),
	}
	for _, c := range cands {
		if st, err := os.Stat(c); err == nil && !st.IsDir() {
			return c
		}
	}
	return ""
}

func findAppWindows(titles ...string) []uintptr {
	enumMu.Lock()
	defer enumMu.Unlock()
	enumTitles, enumFound = map[string]bool{}, nil
	for _, t := range titles {
		enumTitles[t] = true
	}
	pEnumWindows.Call(enumProc, 0)
	return append([]uintptr(nil), enumFound...)
}

// Açık pencere varsa öne getirir (yeni pencere açmak yerine).
func focusExisting(quick bool) bool {
	title := mainTitle
	if quick {
		title = quickTitle
	}
	wins := findAppWindows(title)
	if len(wins) == 0 {
		return false
	}
	h := wins[0]
	if r, _, _ := pIsIconic.Call(h); r != 0 {
		pShowWindow.Call(h, 9) // SW_RESTORE
	}
	pSetForegroundWindow.Call(h)
	return true
}

// İkinci açılış, çalışan programın penceresini öne getirebilsin diye izin verir.
func allowForeground(pid int) {
	if pid > 0 {
		pAllowSetForegroundWindow.Call(uintptr(pid))
	}
}

// Ekranın kullanılabilir alanı (DPI'dan bağımsız birimle).
func workAreaDIP() (int, int) {
	var r struct{ left, top, right, bottom int32 }
	if ok, _, _ := pSystemParametersInfoW.Call(0x30 /*SPI_GETWORKAREA*/, 0, uintptr(unsafe.Pointer(&r)), 0); ok == 0 {
		return 1366, 728
	}
	dpi := 96
	if pGetDpiForSystem.Find() == nil {
		if d, _, _ := pGetDpiForSystem.Call(); d > 0 {
			dpi = int(d)
		}
	}
	return int(r.right-r.left) * 96 / dpi, int(r.bottom-r.top) * 96 / dpi
}

func launchWindow(dataDir, url string, quick bool) {
	b := findBrowser()
	if b == "" {
		_ = openURL(url)
		return
	}
	ww, wh := workAreaDIP()
	w, h := min(1280, ww-60), min(860, wh-40)
	if quick {
		w, h = min(460, ww-40), min(620, wh-40)
	}
	args := []string{
		"--app=" + url,
		"--user-data-dir=" + filepath.Join(dataDir, "Tarayici"),
		fmt.Sprintf("--window-size=%d,%d", max(w, 360), max(h, 480)),
		"--no-first-run", "--no-default-browser-check", "--disable-sync", "--disable-background-mode",
		"--hide-crash-restore-bubble", "--lang=tr",
	}
	cmd := exec.Command(b, args...)
	if err := cmd.Start(); err != nil {
		_ = openURL(url)
		return
	}
	browserMu.Lock()
	isMain := browserCmd == nil
	if isMain {
		browserCmd = cmd
	}
	browserMu.Unlock()
	started := time.Now()
	go func() {
		_ = cmd.Wait()
		if !isMain {
			return
		}
		browserMu.Lock()
		browserCmd = nil
		browserMu.Unlock()
		// Pencere ilk kez kapanınca simgenin saatin yanında beklediğini bir kez söyle
		if !quick && !quitting.Load() && time.Since(started) > 5*time.Second {
			flag := filepath.Join(dataDir, "ilk-kapanis")
			if _, err := os.Stat(flag); err != nil {
				_ = os.WriteFile(flag, []byte("1"), 0o644)
				trayNotify(appName, "Saatin yanında çalışmaya devam ediyor. Kapatmak için simgeye sağ tıklayıp Çıkış'ı seç.", "")
			}
		}
	}()
}

// Çıkışta pencereleri düzgünce kapatır (zorla kapatılan Edge sonra "geri yükle" sorar).
func closeWindows() {
	quitting.Store(true)
	for _, h := range findAppWindows(mainTitle, quickTitle) {
		pPostMessageW.Call(h, 0x0010 /*WM_CLOSE*/, 0, 0)
	}
	deadline := time.Now().Add(3 * time.Second)
	for time.Now().Before(deadline) {
		browserMu.Lock()
		alive := browserCmd != nil
		browserMu.Unlock()
		if !alive {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

func shellOpen(target string) error {
	verb, file := wstr("open"), wstr(target)
	r, _, _ := pShellExecuteW.Call(0, wptr(verb), wptr(file), 0, 0, 1)
	runtime.KeepAlive(verb)
	runtime.KeepAlive(file)
	if r <= 32 {
		return fmt.Errorf("açılamadı (%d)", r)
	}
	return nil
}
func openURL(u string) error  { return shellOpen(u) }
func openFile(p string) error { return shellOpen(p) }

/* ---------- Saatin yanındaki simge, menü, bildirimler ve kısayol tuşu ---------- */

const (
	wmApp          = 0x8000
	wmTray         = wmApp + 1
	wmShowBalloon  = wmApp + 2
	wmQuitApp      = wmApp + 3
	wmHotkey       = 0x0312
	wmLButtonUp    = 0x0202
	wmRButtonUp    = 0x0205
	wmLButtonDbl   = 0x0203
	ninBalloonUser = 0x0405
	nimAdd         = 0
	nimModify      = 1
	nimDelete      = 2
	nifMessage     = 0x1
	nifIcon        = 0x2
	nifTip         = 0x4
	nifInfo        = 0x10
	niifUser       = 0x4
	niifLargeIcon  = 0x20
)

type wndClassEx struct {
	cbSize        uint32
	style         uint32
	lpfnWndProc   uintptr
	cbClsExtra    int32
	cbWndExtra    int32
	hInstance     uintptr
	hIcon         uintptr
	hCursor       uintptr
	hbrBackground uintptr
	lpszMenuName  *uint16
	lpszClassName *uint16
	hIconSm       uintptr
}

type winMsg struct {
	hwnd     uintptr
	message  uint32
	wParam   uintptr
	lParam   uintptr
	time     uint32
	ptX, ptY int32
	lPrivate uint32
}

type notifyIconData struct {
	cbSize           uint32
	hWnd             uintptr
	uID              uint32
	uFlags           uint32
	uCallbackMessage uint32
	hIcon            uintptr
	szTip            [128]uint16
	dwState          uint32
	dwStateMask      uint32
	szInfo           [256]uint16
	uVersion         uint32
	szInfoTitle      [64]uint16
	dwInfoFlags      uint32
	guidItem         [16]byte
	hBalloonIcon     uintptr
}

type balloon struct{ title, body, tab string }

var (
	trayApp      *App
	trayHwnd     uintptr
	trayIconS    uintptr
	trayIconL    uintptr
	trayMu       sync.Mutex
	trayQueue    []balloon
	lastBalloon  balloon
	taskbarMsg   uintptr
	trayReady    = make(chan struct{})
	trayCallback = syscall.NewCallback(trayProc)
)

// Simge programın kendi içinden yüklenir (kaynak no 1); olmazsa dosyadan.
func loadIcon(big bool) uintptr {
	metric, size := uintptr(49), uintptr(16) // SM_CXSMICON
	if big {
		metric, size = 11, 32 // SM_CXICON
	}
	if s, _, _ := pGetSystemMetrics.Call(metric); s > 0 {
		size = s
	}
	hInst, _, _ := pGetModuleHandleW.Call(0)
	if h, _, _ := pLoadImageW.Call(hInst, 1, 1 /*IMAGE_ICON*/, size, size, 0); h != 0 {
		return h
	}
	p := wstr(filepath.Join(dataDirectory(), "lc.ico"))
	h, _, _ := pLoadImageW.Call(0, wptr(p), 1, size, size, 0x10 /*LR_LOADFROMFILE*/)
	runtime.KeepAlive(p)
	return h
}

func trayData() notifyIconData {
	var nid notifyIconData
	nid.cbSize = uint32(unsafe.Sizeof(nid))
	nid.hWnd = trayHwnd
	nid.uID = 1
	return nid
}

func addTrayIcon() {
	nid := trayData()
	nid.uFlags = nifMessage | nifIcon | nifTip
	nid.uCallbackMessage = wmTray
	nid.hIcon = trayIconS
	copyW(nid.szTip[:], appName)
	pShellNotifyIconW.Call(nimAdd, uintptr(unsafe.Pointer(&nid)))
}

func removeTrayIcon() {
	nid := trayData()
	pShellNotifyIconW.Call(nimDelete, uintptr(unsafe.Pointer(&nid)))
}

func showNextBalloon() {
	trayMu.Lock()
	if len(trayQueue) == 0 {
		trayMu.Unlock()
		return
	}
	b := trayQueue[0]
	trayQueue = trayQueue[1:]
	lastBalloon = b
	more := len(trayQueue) > 0
	trayMu.Unlock()
	nid := trayData()
	nid.uFlags = nifInfo
	copyW(nid.szInfoTitle[:], b.title)
	copyW(nid.szInfo[:], b.body)
	nid.dwInfoFlags = niifUser | niifLargeIcon
	nid.hBalloonIcon = trayIconL
	pShellNotifyIconW.Call(nimModify, uintptr(unsafe.Pointer(&nid)))
	if more {
		go func() { time.Sleep(6 * time.Second); pPostMessageW.Call(trayHwnd, wmShowBalloon, 0, 0) }()
	}
}

func trayNotify(title, body, tab string) {
	trayMu.Lock()
	trayQueue = append(trayQueue, balloon{title, body, tab})
	trayMu.Unlock()
	select {
	case <-trayReady:
		pPostMessageW.Call(trayHwnd, wmShowBalloon, 0, 0)
	default:
	}
}

func quitApp() {
	select {
	case <-trayReady:
		pPostMessageW.Call(trayHwnd, wmQuitApp, 0, 0)
	default:
		os.Exit(0)
	}
}

func showTrayMenu(hwnd uintptr) {
	m, _, _ := pCreatePopupMenu.Call()
	if m == 0 {
		return
	}
	defer pDestroyMenu.Call(m)
	add := func(flags uintptr, id uintptr, text string) {
		t := wstr(text)
		pAppendMenuW.Call(m, flags, id, wptr(t))
		runtime.KeepAlive(t)
	}
	add(0, 1, "Aç")
	add(0, 2, "Hızlı harcama\tCtrl+Alt+H")
	add(0x800, 0, "") // MF_SEPARATOR
	auto := uintptr(0)
	if autostartOn() {
		auto = 0x8 // MF_CHECKED
	}
	add(auto, 3, "Windows açılınca başlasın")
	add(0x800, 0, "")
	add(0, 4, "Çıkış")
	var pt struct{ x, y int32 }
	pGetCursorPos.Call(uintptr(unsafe.Pointer(&pt)))
	pSetForegroundWindow.Call(hwnd)
	cmd, _, _ := pTrackPopupMenu.Call(m, 0x100|0x2|0x20 /*RETURNCMD|RIGHTBUTTON|BOTTOMALIGN*/, uintptr(pt.x), uintptr(pt.y), 0, hwnd, 0)
	pPostMessageW.Call(hwnd, 0, 0, 0)
	switch cmd {
	case 1:
		trayApp.openWindow("main", "")
	case 2:
		trayApp.openWindow("quick", "")
	case 3:
		_ = setAutostart(!autostartOn())
	case 4:
		removeTrayIcon()
		pPostQuitMessage.Call(0)
	}
}

func trayProc(hwnd, msg, wparam, lparam uintptr) uintptr {
	switch {
	case msg == wmTray:
		switch lparam & 0xFFFF {
		case wmLButtonUp, wmLButtonDbl:
			trayApp.openWindow("main", "")
		case wmRButtonUp:
			showTrayMenu(hwnd)
		case ninBalloonUser:
			trayMu.Lock()
			tab := lastBalloon.tab
			trayMu.Unlock()
			trayApp.openWindow("main", tab)
		}
		return 0
	case msg == wmHotkey:
		trayApp.openWindow("quick", "")
		return 0
	case msg == wmShowBalloon:
		showNextBalloon()
		return 0
	case msg == wmQuitApp:
		removeTrayIcon()
		pPostQuitMessage.Call(0)
		return 0
	case taskbarMsg != 0 && msg == taskbarMsg:
		addTrayIcon() // Gezgin yeniden başlayınca simgeyi geri koy
		return 0
	}
	r, _, _ := pDefWindowProcW.Call(hwnd, msg, wparam, lparam)
	return r
}

func runTray(app *App) {
	trayApp = app
	hInst, _, _ := pGetModuleHandleW.Call(0)
	cls := wstr("LifeCalculatorTray")
	var wc wndClassEx
	wc.cbSize = uint32(unsafe.Sizeof(wc))
	wc.lpfnWndProc = trayCallback
	wc.hInstance = hInst
	wc.lpszClassName = &cls[0]
	pRegisterClassExW.Call(uintptr(unsafe.Pointer(&wc)))
	title := wstr(appName)
	trayHwnd, _, _ = pCreateWindowExW.Call(0, wptr(cls), wptr(title), 0, 0, 0, 0, 0, 0, 0, hInst, 0)
	runtime.KeepAlive(cls)
	runtime.KeepAlive(title)
	if trayHwnd == 0 {
		select {} // simge olmadan da sunucu çalışmaya devam eder
	}
	tb := wstr("TaskbarCreated")
	taskbarMsg, _, _ = pRegisterWindowMessageW.Call(wptr(tb))
	runtime.KeepAlive(tb)
	trayIconS = loadIcon(false)
	trayIconL = loadIcon(true)
	addTrayIcon()
	pRegisterHotKey.Call(trayHwnd, 1, 0x2|0x1|0x4000 /*CTRL|ALT|NOREPEAT*/, 'H')
	close(trayReady)
	trayMu.Lock()
	pending := len(trayQueue) > 0
	trayMu.Unlock()
	if pending {
		pPostMessageW.Call(trayHwnd, wmShowBalloon, 0, 0)
	}
	var m winMsg
	for {
		r, _, _ := pGetMessageW.Call(uintptr(unsafe.Pointer(&m)), 0, 0, 0)
		if int32(r) <= 0 {
			break
		}
		pTranslateMessage.Call(uintptr(unsafe.Pointer(&m)))
		pDispatchMessageW.Call(uintptr(unsafe.Pointer(&m)))
	}
}
