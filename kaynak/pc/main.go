// Life Calculator - Windows programı.
// Uygulamanın web hâlini kendi içinde taşır, bilgisayarda küçük bir yerel sunucuyla (yalnız 127.0.0.1)
// Microsoft Edge'in uygulama penceresinde açar. Saatin yanında simgesiyle bekler; bildirim, hızlı harcama
// ve Windows'la başlama özelliklerini sağlar. Veriler bilgisayarda, kullanıcının kendi klasöründe durur.
package main

import (
	"bytes"
	"crypto/rand"
	"embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"mime"
	"net"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

const (
	appName   = "Life Calculator"
	version   = "1.1.0"
	port      = 47391
	updateURL = "https://isaemir.github.io/life-calculator/index.html"
)

//go:embed www
var wwwFS embed.FS

//go:embed lc.ico
var iconICO []byte

var (
	versionRe = regexp.MustCompile(`APP_VERSION = '([0-9.]+)'`)
	tabRe     = regexp.MustCompile(`^[a-z]+$`)
)

type reminder struct {
	ID    string `json:"id"`
	At    int64  `json:"at"`
	Title string `json:"title"`
	Body  string `json:"body"`
	Tab   string `json:"tab"`
}

type App struct {
	dataDir string
	token   string
	addr    string

	mu          sync.Mutex
	html        []byte // sunulan index.html (enjeksiyondan önce)
	htmlVersion string
	stamp       int // web hâli her değiştiğinde artar; açık sayfa yenilenmesi gerektiğini anlar
	reminders   []reminder
	fired       map[string]int64
	wake        chan struct{}
	rates       []byte
	ratesAt     time.Time
	kur         []byte // Truncgil'in ham listesi (Döviz sekmesi için)
	kurAt       time.Time
	fx          []fxAlert // kur alarmları (sayfa gönderir)
	fxFired     map[string]int64
	fxWake      chan struct{}
	gotoTab     string // açık pencere öne getirilince geçilecek sekme
}

func main() {
	opts := parseArgs(os.Args[1:])
	platformInit()
	if runSpecial(opts) { // kaldırma
		return
	}
	dataDir := dataDirectory()
	_ = os.MkdirAll(dataDir, 0o755)
	if installIfNeeded(opts) {
		return
	}
	ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		if askRunning(dataDir, opts) {
			return
		}
		messageBox(appName, fmt.Sprintf("%s açılamadı: bilgisayardaki %d numaralı bağlantı noktası başka bir program tarafından kullanılıyor.", appName, port), true)
		return
	}
	app := newApp(dataDir)
	app.writeInstanceFile()
	srv := &http.Server{Handler: app, ReadHeaderTimeout: 10 * time.Second}
	go func() { _ = srv.Serve(ln) }()
	go app.updateLoop()
	go app.notifyLoop()
	go app.fxLoop()
	if !opts.background {
		app.openWindow(opts.mode, opts.tab)
	}
	switch {
	case opts.installed:
		trayNotify("Life Calculator kuruldu", "Masaüstündeki ve Başlat menüsündeki simgeden açabilirsin. Hızlı harcama için Ctrl+Alt+H.", "")
	case opts.updated:
		trayNotify("Life Calculator güncellendi", "Program sürümü "+version, "")
	}
	runTray(app) // çıkışa kadar bekler
	_ = srv.Close()
	closeWindows()
	_ = os.Remove(filepath.Join(dataDir, "instance.json"))
}

type options struct {
	mode            string // main | quick
	tab             string
	background      bool
	noWindow        bool
	installed       bool // ilk kurulumdan hemen sonra
	updated         bool // yeni sürüm kurulduktan sonra
	uninstall       bool
	uninstallFinish bool
	purge           bool
}

func parseArgs(args []string) options {
	o := options{mode: "main"}
	for _, a := range args {
		switch {
		case a == "--quick":
			o.mode = "quick"
		case a == "--background":
			o.background = true
		case a == "--no-window":
			o.background = true
			o.noWindow = true
		case strings.HasPrefix(a, "--tab="):
			o.tab = strings.TrimPrefix(a, "--tab=")
		case a == "--installed":
			o.installed = true
		case a == "--updated":
			o.updated = true
		case a == "--uninstall":
			o.uninstall = true
		case a == "--uninstall-finish":
			o.uninstallFinish = true
		case a == "--purge":
			o.purge = true
		}
	}
	return o
}

func newApp(dataDir string) *App {
	b := make([]byte, 16)
	_, _ = rand.Read(b)
	a := &App{
		dataDir: dataDir,
		token:   hex.EncodeToString(b),
		addr:    fmt.Sprintf("127.0.0.1:%d", port),
		fired:   map[string]int64{},
		wake:    make(chan struct{}, 1),
		fxFired: map[string]int64{},
		fxWake:  make(chan struct{}, 1),
	}
	a.loadHTML()
	a.loadReminders()
	a.loadFx()
	_ = os.WriteFile(filepath.Join(dataDir, "lc.ico"), iconICO, 0o644)
	return a
}

/* ---------- Örnek tek çalışma: ikinci açılış çalışan programa pencere açtırır ---------- */

type instanceFile struct {
	Token string `json:"token"`
	PID   int    `json:"pid"`
}

func (a *App) writeInstanceFile() {
	b, _ := json.Marshal(instanceFile{Token: a.token, PID: os.Getpid()})
	_ = os.WriteFile(filepath.Join(a.dataDir, "instance.json"), b, 0o600)
}

func readInstance(dataDir string) (instanceFile, bool) {
	var f instanceFile
	b, err := os.ReadFile(filepath.Join(dataDir, "instance.json"))
	if err != nil || json.Unmarshal(b, &f) != nil || f.Token == "" {
		return f, false
	}
	return f, true
}

func localCall(dataDir, method, p string, body any) (*http.Response, error) {
	inst, ok := readInstance(dataDir)
	if !ok {
		return nil, errors.New("çalışan program yok")
	}
	var rd io.Reader
	if body != nil {
		b, _ := json.Marshal(body)
		rd = bytes.NewReader(b)
	}
	req, _ := http.NewRequest(method, fmt.Sprintf("http://127.0.0.1:%d%s", port, p), rd)
	req.Header.Set("X-LC-Token", inst.Token)
	req.Header.Set("Content-Type", "application/json")
	c := &http.Client{Timeout: 4 * time.Second}
	return c.Do(req)
}

// Program zaten çalışıyorsa ondan pencere açmasını ister.
func askRunning(dataDir string, o options) bool {
	if o.background {
		return true
	}
	if inst, ok := readInstance(dataDir); ok {
		allowForeground(inst.PID)
	}
	res, err := localCall(dataDir, "POST", "/api/open", map[string]string{"mode": o.mode, "tab": o.tab})
	if err != nil {
		return false
	}
	res.Body.Close()
	return res.StatusCode == 200
}

// Kurulum/güncelleme sırasında eski sürümü kapatır.
func quitRunning(dataDir string) {
	res, err := localCall(dataDir, "POST", "/api/quit", nil)
	if err != nil {
		return
	}
	res.Body.Close()
	for i := 0; i < 40; i++ {
		ln, err := net.Listen("tcp", fmt.Sprintf("127.0.0.1:%d", port))
		if err == nil {
			ln.Close()
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}

/* ---------- Web uygulaması ve kendini güncelleme ---------- */

func htmlVersion(b []byte) string {
	m := versionRe.FindSubmatch(b)
	if m == nil {
		return ""
	}
	return string(m[1])
}

// "5.10" > "5.9"
func newerVersion(a, b string) bool {
	pa, pb := strings.Split(a, "."), strings.Split(b, ".")
	for i := 0; i < len(pa) || i < len(pb); i++ {
		var x, y int
		if i < len(pa) {
			x, _ = strconv.Atoi(pa[i])
		}
		if i < len(pb) {
			y, _ = strconv.Atoi(pb[i])
		}
		if x != y {
			return x > y
		}
	}
	return false
}

func (a *App) cachedHTMLPath() string { return filepath.Join(a.dataDir, "guncel", "index.html") }

func (a *App) loadHTML() {
	embedded, _ := fs.ReadFile(wwwFS, "www/index.html")
	html, ver := embedded, htmlVersion(embedded)
	if b, err := os.ReadFile(a.cachedHTMLPath()); err == nil && validHTML(b) {
		if v := htmlVersion(b); !newerVersion(ver, v) {
			html, ver = b, v
		}
	}
	a.mu.Lock()
	a.html, a.htmlVersion = html, ver
	a.stamp++
	a.mu.Unlock()
}

func validHTML(b []byte) bool {
	return bytes.Contains(b, []byte("<title>Life Calculator</title>")) && htmlVersion(b) != "" && bytes.Contains(b, []byte("</head>"))
}

func (a *App) checkUpdate() bool {
	u := os.Getenv("LC_UPDATE_URL")
	if u == "" {
		u = updateURL
	}
	c := &http.Client{Timeout: 20 * time.Second}
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("Cache-Control", "no-cache")
	req.Header.Set("User-Agent", "LifeCalculator/"+version)
	res, err := c.Do(req)
	if err != nil {
		return false
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return false
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, 20<<20))
	if err != nil || !validHTML(b) {
		return false
	}
	a.mu.Lock()
	cur, curVer := a.html, a.htmlVersion
	a.mu.Unlock()
	v := htmlVersion(b)
	if bytes.Equal(b, cur) || newerVersion(curVer, v) {
		return false
	}
	_ = os.MkdirAll(filepath.Dir(a.cachedHTMLPath()), 0o755)
	if os.WriteFile(a.cachedHTMLPath(), b, 0o644) != nil {
		return false
	}
	a.mu.Lock()
	a.html, a.htmlVersion = b, v
	a.stamp++
	a.mu.Unlock()
	return true
}

func (a *App) updateLoop() {
	first, every := 5*time.Second, 6*time.Hour
	if n, err := strconv.Atoi(os.Getenv("LC_UPDATE_EVERY")); err == nil && n > 0 { // yalnız sınama için
		first, every = time.Duration(n)*time.Second, time.Duration(n)*time.Second
	}
	time.Sleep(first)
	for {
		a.checkUpdate()
		time.Sleep(every)
	}
}

func (a *App) servedHTML(r *http.Request) []byte {
	a.mu.Lock()
	html, stamp := a.html, a.stamp
	a.mu.Unlock()
	cfg, _ := json.Marshal(map[string]any{"token": a.token, "version": version, "autostart": autostartOn(), "stamp": stamp})
	css, _ := fs.ReadFile(wwwFS, "www/fonts/android-fonts.css")
	inject := []byte("<script>window.LCDesktop=" + string(cfg) + ";</script>\n<style id=\"lc-android-fonts\">\n" + string(css) + "</style>\n</head>")
	out := bytes.Replace(html, []byte("</head>"), inject, 1)
	// Görünmez işaret: program kendi penceresini başlığından tanır ve öne getirir
	return bytes.Replace(out, []byte("<title>Life Calculator</title>"), []byte("<title>Life Calculator\u200b</title>"), 1)
}

/* ---------- HTTP ---------- */

func (a *App) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	// DNS yeniden bağlama saldırılarına karşı yalnız kendi adresimiz
	if r.Host != a.addr && r.Host != fmt.Sprintf("localhost:%d", port) {
		http.Error(w, "yasak", http.StatusForbidden)
		return
	}
	w.Header().Set("X-Content-Type-Options", "nosniff")
	if strings.HasPrefix(r.URL.Path, "/api/") {
		a.api(w, r)
		return
	}
	p := r.URL.Path
	if p == "/" || p == "/index.html" || p == "/hizli" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		_, _ = w.Write(a.servedHTML(r))
		return
	}
	name := path.Clean(strings.TrimPrefix(p, "/"))
	if strings.Contains(name, "..") || name == "index.html" {
		http.NotFound(w, r)
		return
	}
	b, err := fs.ReadFile(wwwFS, "www/"+name)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	ct := mime.TypeByExtension(path.Ext(name))
	switch path.Ext(name) {
	case ".webmanifest":
		ct = "application/manifest+json"
	case ".woff":
		ct = "font/woff"
	}
	if ct == "" {
		ct = "application/octet-stream"
	}
	w.Header().Set("Content-Type", ct)
	w.Header().Set("Cache-Control", "max-age=3600")
	_, _ = w.Write(b)
}

func writeJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	_ = json.NewEncoder(w).Encode(v)
}

var safeOpenExt = map[string]bool{".ics": true, ".xlsx": true, ".csv": true, ".json": true, ".zip": true, ".pdf": true, ".png": true, ".jpg": true, ".jpeg": true, ".txt": true}

func (a *App) api(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path == "/api/ping" {
		writeJSON(w, map[string]string{"app": "life-calculator", "version": version})
		return
	}
	if r.Header.Get("X-LC-Token") != a.token {
		http.Error(w, "yasak", http.StatusForbidden)
		return
	}
	if o := r.Header.Get("Origin"); o != "" && o != "http://"+a.addr && o != fmt.Sprintf("http://localhost:%d", port) {
		http.Error(w, "yasak", http.StatusForbidden)
		return
	}
	body, _ := io.ReadAll(io.LimitReader(r.Body, 64<<20))
	switch r.URL.Path {
	case "/api/info":
		a.mu.Lock()
		v, s, g := a.htmlVersion, a.stamp, a.gotoTab
		a.gotoTab = ""
		a.mu.Unlock()
		writeJSON(w, map[string]any{"version": version, "web": v, "stamp": s, "autostart": autostartOn(), "goto": g})
	case "/api/open":
		var o struct{ Mode, Tab string }
		_ = json.Unmarshal(body, &o)
		a.openWindow(o.Mode, o.Tab)
		writeJSON(w, map[string]bool{"ok": true})
	case "/api/schedule":
		var list []reminder
		if json.Unmarshal(body, &list) != nil {
			http.Error(w, "bozuk", http.StatusBadRequest)
			return
		}
		a.setReminders(list)
		writeJSON(w, map[string]int{"count": len(list)})
	case "/api/autostart":
		var o struct{ On bool }
		_ = json.Unmarshal(body, &o)
		err := setAutostart(o.On)
		writeJSON(w, map[string]any{"on": autostartOn(), "error": errString(err)})
	case "/api/shortcuts":
		err := makeShortcuts()
		writeJSON(w, map[string]any{"ok": err == nil, "error": errString(err)})
	case "/api/open-file":
		var o struct{ Name, B64 string }
		if json.Unmarshal(body, &o) != nil {
			http.Error(w, "bozuk", http.StatusBadRequest)
			return
		}
		name := filepath.Base(strings.ReplaceAll(o.Name, "\\", "/"))
		if !safeOpenExt[strings.ToLower(filepath.Ext(name))] {
			http.Error(w, "bu tür açılmaz", http.StatusBadRequest)
			return
		}
		data, err := base64.StdEncoding.DecodeString(o.B64)
		if err != nil {
			http.Error(w, "bozuk", http.StatusBadRequest)
			return
		}
		dir := filepath.Join(a.dataDir, "acilan")
		_ = os.MkdirAll(dir, 0o755)
		p := filepath.Join(dir, name)
		if err := os.WriteFile(p, data, 0o644); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		writeJSON(w, map[string]any{"ok": openFile(p) == nil})
	case "/api/open-url":
		var o struct{ URL string }
		_ = json.Unmarshal(body, &o)
		if !strings.HasPrefix(o.URL, "https://") && !strings.HasPrefix(o.URL, "http://") {
			http.Error(w, "yalnız web adresi", http.StatusBadRequest)
			return
		}
		writeJSON(w, map[string]any{"ok": openURL(o.URL) == nil})
	case "/api/rates":
		b, err := a.getRates()
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(b)
	case "/api/kur":
		b, err := a.getKur()
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadGateway)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(b)
	case "/api/fx-alerts":
		var list []fxAlert
		if json.Unmarshal(body, &list) != nil {
			http.Error(w, "bozuk", http.StatusBadRequest)
			return
		}
		a.setFx(list)
		writeJSON(w, map[string]int{"count": len(list)})
	case "/api/fx-fired":
		a.mu.Lock()
		f := a.fxFired
		a.fxFired = map[string]int64{}
		a.saveFxLocked()
		a.mu.Unlock()
		writeJSON(w, f)
	case "/api/quit":
		writeJSON(w, map[string]bool{"ok": true})
		go func() { time.Sleep(150 * time.Millisecond); quitApp() }()
	default:
		http.NotFound(w, r)
	}
}

func errString(err error) string {
	if err == nil {
		return ""
	}
	return err.Error()
}

/* ---------- Pencere ---------- */

func (a *App) openWindow(mode, tab string) {
	quick := mode == "quick"
	if !tabRe.MatchString(tab) || quick {
		tab = ""
	}
	// Pencere zaten açıksa öne getir; istenen sekmeye sayfa kendisi geçer (/api/info)
	a.mu.Lock()
	a.gotoTab = tab
	a.mu.Unlock()
	if focusExisting(quick) {
		return
	}
	a.mu.Lock()
	a.gotoTab = ""
	a.mu.Unlock()
	u := fmt.Sprintf("http://%s/", a.addr)
	switch {
	case quick:
		u += "hizli?quick=1" // ayrı adres: Edge iki pencerenin boyutunu ayrı hatırlar
	case tab != "":
		u += "?tab=" + tab + "&intro=0"
	}
	launchWindow(a.dataDir, u, quick)
}

/* ---------- Hatırlatmalar ---------- */

func (a *App) remindersPath() string { return filepath.Join(a.dataDir, "hatirlatmalar.json") }

func (a *App) loadReminders() {
	var st struct {
		List  []reminder       `json:"list"`
		Fired map[string]int64 `json:"fired"`
	}
	if b, err := os.ReadFile(a.remindersPath()); err == nil && json.Unmarshal(b, &st) == nil {
		a.reminders = st.List
		if st.Fired != nil {
			a.fired = st.Fired
		}
	}
}

func (a *App) saveRemindersLocked() {
	now := time.Now().UnixMilli()
	for k, at := range a.fired {
		if now-at > 3*24*3600*1000 {
			delete(a.fired, k)
		}
	}
	b, _ := json.Marshal(map[string]any{"list": a.reminders, "fired": a.fired})
	_ = os.WriteFile(a.remindersPath(), b, 0o644)
}

func (a *App) setReminders(list []reminder) {
	clean := make([]reminder, 0, len(list))
	for _, r := range list {
		if r.ID == "" || r.At <= 0 || len(clean) >= 200 {
			continue
		}
		r.Title = trimText(r.Title, 64)
		r.Body = trimText(r.Body, 200)
		clean = append(clean, r)
	}
	sort.Slice(clean, func(i, j int) bool { return clean[i].At < clean[j].At })
	a.mu.Lock()
	a.reminders = clean
	a.saveRemindersLocked()
	a.mu.Unlock()
	select {
	case a.wake <- struct{}{}:
	default:
	}
}

func trimText(s string, n int) string {
	r := []rune(strings.TrimSpace(s))
	if len(r) > n {
		r = r[:n]
	}
	return string(r)
}

// Zamanı gelenleri bildirir; program kapalıyken kaçırılanları en fazla bir saat geriye dönük gösterir.
func (a *App) dueReminders(now int64) []reminder {
	a.mu.Lock()
	defer a.mu.Unlock()
	var due []reminder
	for _, r := range a.reminders {
		if r.At <= now && now-r.At <= 3600*1000 {
			if _, done := a.fired[r.ID]; !done {
				a.fired[r.ID] = r.At
				due = append(due, r)
			}
		}
	}
	if len(due) > 0 {
		a.saveRemindersLocked()
	}
	return due
}

func (a *App) nextWake(now int64) time.Duration {
	a.mu.Lock()
	defer a.mu.Unlock()
	next := int64(0)
	for _, r := range a.reminders {
		if _, done := a.fired[r.ID]; done || r.At <= now {
			continue
		}
		if next == 0 || r.At < next {
			next = r.At
		}
	}
	if next == 0 {
		return 10 * time.Minute
	}
	d := time.Duration(next-now) * time.Millisecond
	if d > 10*time.Minute {
		d = 10 * time.Minute
	}
	if d < 200*time.Millisecond {
		d = 200 * time.Millisecond
	}
	return d
}

func (a *App) notifyLoop() {
	for {
		now := time.Now().UnixMilli()
		for _, r := range a.dueReminders(now) {
			trayNotify(r.Title, r.Body, r.Tab)
		}
		select {
		case <-time.After(a.nextWake(time.Now().UnixMilli())):
		case <-a.wake:
		}
	}
}

/* ---------- Kurlar (gram altın, dolar, euro) ---------- */

func fetchJSON(u string, v any) error {
	c := &http.Client{Timeout: 10 * time.Second}
	req, _ := http.NewRequest("GET", u, nil)
	req.Header.Set("User-Agent", "LifeCalculator/"+version)
	res, err := c.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("http %d", res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(v)
}

func trNum(v any) float64 {
	switch x := v.(type) {
	case float64:
		return x
	case string:
		s := strings.TrimSpace(x)
		if strings.Contains(s, ",") {
			s = strings.ReplaceAll(strings.ReplaceAll(s, ".", ""), ",", ".")
		}
		f, _ := strconv.ParseFloat(s, 64)
		return f
	}
	return 0
}

func (a *App) getRates() ([]byte, error) {
	a.mu.Lock()
	if a.rates != nil && time.Since(a.ratesAt) < 10*time.Minute {
		b := a.rates
		a.mu.Unlock()
		return b, nil
	}
	a.mu.Unlock()
	out := map[string]any{}
	var t map[string]map[string]any
	if err := fetchJSON(envOr("LC_TRUNCGIL_URL", "https://finans.truncgil.com/v4/today.json"), &t); err == nil {
		pick := func(keys ...string) float64 {
			for _, k := range keys {
				if o, ok := t[k]; ok {
					if s := trNum(o["Selling"]); s > 0 {
						return s
					}
					return trNum(o["Buying"])
				}
			}
			return 0
		}
		if usd, eur, xau := pick("USD"), pick("EUR"), pick("GRA", "gram-altin"); usd > 0 && eur > 0 && xau > 0 {
			out = map[string]any{"USD": usd, "EUR": eur, "XAU": xau, "src": "Truncgil"}
		}
	}
	if len(out) == 0 {
		var fx struct {
			Rates map[string]float64 `json:"rates"`
		}
		if err := fetchJSON(envOr("LC_FX_URL", "https://api.frankfurter.dev/v1/latest?base=USD&symbols=TRY,EUR"), &fx); err == nil && fx.Rates["TRY"] > 0 && fx.Rates["EUR"] > 0 {
			out = map[string]any{"USD": fx.Rates["TRY"], "EUR": fx.Rates["TRY"] / fx.Rates["EUR"], "src": "ECB"}
			var g struct {
				Xau struct {
					Price float64 `json:"price"`
				} `json:"xau"`
			}
			if fetchJSON(envOr("LC_GOLD_URL", "https://xaus.com/api/v1/spot?currency=TRY&unit=gram"), &g) == nil && g.Xau.Price > 0 {
				out["XAU"] = g.Xau.Price
			}
		}
	}
	if len(out) == 0 {
		return nil, errors.New("kurlar alınamadı")
	}
	b, _ := json.Marshal(out)
	a.mu.Lock()
	a.rates, a.ratesAt = b, time.Now()
	a.mu.Unlock()
	return b, nil
}

// Sınamada adresleri değiştirebilmek için
func envOr(key, def string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return def
}

/* ---------- Döviz: ham kur listesi ve kur alarmı ---------- */

type fxAlert struct {
	ID   string  `json:"id"`
	Code string  `json:"code"`
	Side string  `json:"side"` // s: satış, b: alış
	Op   string  `json:"op"`   // ge: yükselince, le: düşünce
	V    float64 `json:"v"`
	Text string  `json:"text"`
}

// Truncgil'in listesi; tarayıcı bu siteyi doğrudan okuyamadığı için program alır (45 sn önbellek)
func (a *App) getKur() ([]byte, error) {
	a.mu.Lock()
	if a.kur != nil && time.Since(a.kurAt) < 45*time.Second {
		b := a.kur
		a.mu.Unlock()
		return b, nil
	}
	a.mu.Unlock()
	var t map[string]any
	if err := fetchJSON(envOr("LC_TRUNCGIL_URL", "https://finans.truncgil.com/v4/today.json"), &t); err != nil {
		return nil, err
	}
	if _, ok := t["USD"]; !ok {
		return nil, errors.New("kurlar eksik")
	}
	b, _ := json.Marshal(t)
	a.mu.Lock()
	a.kur, a.kurAt = b, time.Now()
	a.mu.Unlock()
	return b, nil
}

func (a *App) fxPath() string { return filepath.Join(a.dataDir, "kur-alarmlari.json") }

func (a *App) loadFx() {
	var st struct {
		List  []fxAlert        `json:"list"`
		Fired map[string]int64 `json:"fired"`
	}
	if b, err := os.ReadFile(a.fxPath()); err == nil && json.Unmarshal(b, &st) == nil {
		a.fx = st.List
		if st.Fired != nil {
			a.fxFired = st.Fired
		}
	}
}

func (a *App) saveFxLocked() {
	b, _ := json.Marshal(map[string]any{"list": a.fx, "fired": a.fxFired})
	_ = os.WriteFile(a.fxPath(), b, 0o644)
}

func (a *App) setFx(list []fxAlert) {
	clean := make([]fxAlert, 0, len(list))
	for _, x := range list {
		if x.ID == "" || x.Code == "" || x.V <= 0 || len(clean) >= 100 {
			continue
		}
		if x.Side != "b" {
			x.Side = "s"
		}
		if x.Op != "le" {
			x.Op = "ge"
		}
		x.Text = trimText(x.Text, 120)
		clean = append(clean, x)
	}
	a.mu.Lock()
	a.fx = clean
	a.saveFxLocked()
	a.mu.Unlock()
	select {
	case a.fxWake <- struct{}{}:
	default:
	}
}

// Truncgil listesinde bir birimin TL fiyatı (sayfadaki kod adlarıyla)
func kurRate(t map[string]map[string]any, code, side string) float64 {
	key := code
	switch code {
	case "XAU":
		key = "GRA"
	case "BTC":
		key = "DBITCOIN"
	}
	o, ok := t[key]
	if !ok {
		return 0
	}
	b, s := trNum(o["Buying"]), trNum(o["Selling"])
	if s <= 0 {
		s = b
	}
	if b <= 0 {
		b = s
	}
	v := s
	if side == "b" {
		v = b
	}
	if code == "JPY" && v > 0 && v < 0.05 { // kaynak yeni 100 kat küçük veriyor
		v *= 100
	}
	return v
}

func fmtKur(v float64) string {
	d := 2
	if v < 1000 {
		d = 4
	}
	s := strconv.FormatFloat(v, 'f', d, 64)
	return strings.Replace(s, ".", ",", 1)
}

// Seviyeye gelen alarmları bildirir ve çaldı olarak ayırır (sayfa açılınca öğrenir)
func (a *App) checkFx() {
	a.mu.Lock()
	n := len(a.fx)
	a.mu.Unlock()
	if n == 0 {
		return
	}
	b, err := a.getKur()
	if err != nil {
		return
	}
	var t map[string]map[string]any
	if json.Unmarshal(b, &t) != nil {
		return
	}
	now := time.Now().UnixMilli()
	var hits []fxAlert
	var rates []float64
	a.mu.Lock()
	keep := a.fx[:0:0]
	for _, x := range a.fx {
		r := kurRate(t, x.Code, x.Side)
		if r > 0 && ((x.Op == "ge" && r >= x.V) || (x.Op == "le" && r <= x.V)) {
			a.fxFired[x.ID] = now
			hits = append(hits, x)
			rates = append(rates, r)
			continue
		}
		keep = append(keep, x)
	}
	if len(hits) > 0 {
		a.fx = keep
		a.saveFxLocked()
	}
	a.mu.Unlock()
	for i, x := range hits {
		trayNotify("Kur alarmı", x.Text+" · şu an "+fmtKur(rates[i])+" ₺", "doviz")
	}
}

func (a *App) fxLoop() {
	every, first := 5*time.Minute, 20*time.Second
	if n, err := strconv.Atoi(os.Getenv("LC_FX_EVERY")); err == nil && n > 0 { // yalnız sınama için
		every, first = time.Duration(n)*time.Second, time.Second
	}
	time.Sleep(first)
	for {
		a.checkFx()
		select {
		case <-time.After(every):
		case <-a.fxWake:
			time.Sleep(2 * time.Second)
		}
	}
}
