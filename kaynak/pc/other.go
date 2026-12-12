//go:build !windows

package main

// Windows dışındaki sistemler: yalnız sınama ve geliştirme için (pencere ve simge yok, olaylar günlüğe yazılır).

import (
	"fmt"
	"os"
	"path/filepath"
	"sync"
)

var (
	logMu     sync.Mutex
	quitCh    = make(chan struct{})
	quitOnce  sync.Once
	autostart bool
)

func platformInit() {}

func dataDirectory() string {
	if d := os.Getenv("LC_DATA_DIR"); d != "" {
		return d
	}
	h, _ := os.UserHomeDir()
	return filepath.Join(h, ".local", "share", "life-calculator")
}

func logLine(format string, a ...any) {
	logMu.Lock()
	defer logMu.Unlock()
	f, err := os.OpenFile(filepath.Join(dataDirectory(), "olaylar.log"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return
	}
	defer f.Close()
	fmt.Fprintf(f, format+"\n", a...)
}

// Sınamada açık bir pencere varmış gibi davranmak için veri klasörüne "sahte-pencere" dosyası konur
func focusExisting(quick bool) bool {
	if _, err := os.Stat(filepath.Join(dataDirectory(), "sahte-pencere")); err == nil {
		logLine("öne getir: quick=%v", quick)
		return true
	}
	return false
}

func runSpecial(o options) bool                    { return false }
func installIfNeeded(o options) bool               { return false }
func allowForeground(pid int)                      {}
func messageBox(title, text string, isErr bool)    { logLine("mesaj: %s", text) }
func launchWindow(dataDir, url string, quick bool) { logLine("pencere: %s quick=%v", url, quick) }
func closeWindows()                                { logLine("pencereler kapandı") }
func openURL(u string) error                       { logLine("adres: %s", u); return nil }
func openFile(p string) error                      { logLine("dosya: %s", p); return nil }
func makeShortcuts() error                         { logLine("kısayollar"); return nil }
func autostartOn() bool                            { return autostart }
func setAutostart(on bool) error                   { autostart = on; logLine("başlangıç: %v", on); return nil }
func trayNotify(title, body, tab string)           { logLine("bildirim: %s | %s | %s", title, body, tab) }
func quitApp()                                     { quitOnce.Do(func() { close(quitCh) }) }
func runTray(app *App)                             { <-quitCh }
