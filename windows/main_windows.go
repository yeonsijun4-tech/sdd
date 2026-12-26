package main

import (
	"errors"
	"log"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"syscall"
	"unsafe"

	webview2 "github.com/jchv/go-webview2"
	"github.com/jchv/go-webview2/pkg/edge"
	"github.com/jchv/go-webview2/webviewloader"
	"golang.org/x/sys/windows"
	"golang.org/x/sys/windows/registry"
)

var (
	user32   = windows.NewLazySystemDLL("user32.dll")
	dwmapi   = windows.NewLazySystemDLL("dwmapi.dll")
	ole32    = windows.NewLazySystemDLL("ole32.dll")
	findWin  = user32.NewProc("FindWindowW")
	showWin  = user32.NewProc("ShowWindow")
	foreWin  = user32.NewProc("SetForegroundWindow")
	dpiSys   = user32.NewProc("GetDpiForSystem")
	metrics  = user32.NewProc("GetSystemMetrics")
	setAttr  = dwmapi.NewProc("DwmSetWindowAttribute")
	coCreate = ole32.NewProc("CoCreateInstance")
)

func main() {
	title := windows.StringToUTF16Ptr(appTitle)

	// 이미 켜져 있으면 그 창을 앞으로 가져오고 끝낸다
	_, err := windows.CreateMutex(nil, false, windows.StringToUTF16Ptr(`Local\AppShelf-single-instance`))
	if errors.Is(err, windows.ERROR_ALREADY_EXISTS) {
		if h, _, _ := findWin.Call(0, uintptr(unsafe.Pointer(title))); h != 0 {
			showWin.Call(h, 9) // SW_RESTORE
			foreWin.Call(h)
		}
		return
	}

	base, err := windows.KnownFolderPath(windows.FOLDERID_LocalAppData, 0)
	if err != nil {
		fail("앱 데이터 폴더를 찾지 못했습니다.\n\n" + err.Error())
	}
	dir := filepath.Join(base, "AppShelf")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		fail("앱 데이터 폴더를 만들지 못했습니다.\n\n" + err.Error())
	}
	if f, err := os.Create(filepath.Join(dir, "log.txt")); err == nil {
		log.SetOutput(f)
	}

	p := &winPlatform{}
	shelf, url, err := boot(dir, p)
	if err != nil {
		log.Print(err)
		fail("시작하지 못했습니다.\n\n" + err.Error())
	}
	defer shelf.Stop()

	webviewloader.Dir = dir
	ver, err := webviewloader.GetInstalledVersion()
	log.Printf("webview2 %q %v", ver, err)
	if ver == "" {
		// 창을 그리는 데 필요한 WebView2가 없으면 기본 브라우저로 대신한다
		_ = p.OpenURL(url)
		box("관리 화면을 브라우저에서 열었습니다.\n\n이 창을 닫으면 공유가 멈춥니다.", windows.MB_ICONINFORMATION)
		return
	}

	scale := 1.0
	if d, _, _ := dpiSys.Call(); d >= 96 {
		scale = float64(d) / 96
	}
	sw, _, _ := metrics.Call(0)
	sh, _, _ := metrics.Call(1)
	w := min(int(1040*scale), int(sw)*9/10)
	h := min(int(720*scale), int(sh)*85/100)
	edge.OnFatal = func(msg string) {
		_ = p.OpenURL(url)
		box("창을 만들지 못해 관리 화면을 브라우저에서 열었습니다.\n\n이 창을 닫으면 공유가 멈춥니다.\n\n"+msg, windows.MB_ICONINFORMATION)
	}
	wv := webview2.NewWithOptions(webview2.WebViewOptions{
		AutoFocus: true,
		DataPath:  filepath.Join(dir, "webview"),
		WindowOptions: webview2.WindowOptions{
			Title: appTitle, Width: uint(w), Height: uint(h), IconId: 1, Center: true,
		},
	})
	if wv == nil {
		_ = p.OpenURL(url)
		box("관리 화면을 브라우저에서 열었습니다.\n\n이 창을 닫으면 공유가 멈춥니다.", windows.MB_ICONINFORMATION)
		return
	}
	p.hwnd = uintptr(wv.Window())
	if darkMode() {
		on := int32(1)
		setAttr.Call(p.hwnd, 20, uintptr(unsafe.Pointer(&on)), 4) // DWMWA_USE_IMMERSIVE_DARK_MODE
	}
	wv.SetSize(int(760*scale), int(520*scale), webview2.HintMin)
	wv.Navigate(url)
	wv.Run()
}

func darkMode() bool {
	k, err := registry.OpenKey(registry.CURRENT_USER, `Software\Microsoft\Windows\CurrentVersion\Themes\Personalize`, registry.QUERY_VALUE)
	if err != nil {
		return false
	}
	defer k.Close()
	v, _, err := k.GetIntegerValue("AppsUseLightTheme")
	return err == nil && v == 0
}

func box(msg string, flags uint32) {
	_, _ = windows.MessageBox(0, windows.StringToUTF16Ptr(msg), windows.StringToUTF16Ptr(appTitle), flags|windows.MB_SETFOREGROUND)
}

func fail(msg string) {
	box(msg, windows.MB_ICONERROR)
	os.Exit(1)
}

type winPlatform struct{ hwnd uintptr }

func (*winPlatform) OpenURL(u string) error {
	return windows.ShellExecute(0, windows.StringToUTF16Ptr("open"), windows.StringToUTF16Ptr(u), nil, nil, windows.SW_SHOWNORMAL)
}

func (*winPlatform) Reveal(p string) error {
	c := exec.Command("explorer.exe")
	c.SysProcAttr = &syscall.SysProcAttr{CmdLine: `explorer.exe /select,"` + p + `"`}
	return c.Start()
}

func (*winPlatform) OpenFirewall() error {
	return exec.Command("control.exe", "/name", "Microsoft.WindowsFirewall", "/page", "pageConfigureApps").Start()
}

// ---------- 파일/폴더 고르기 창 (IFileOpenDialog) ----------

type comObj struct{ vtbl *[64]uintptr }

func (o *comObj) call(i int, args ...uintptr) error {
	r, _, _ := syscall.SyscallN(o.vtbl[i], append([]uintptr{uintptr(unsafe.Pointer(o))}, args...)...)
	if int32(r) < 0 {
		return syscall.Errno(uint32(r))
	}
	return nil
}

type filterSpec struct{ name, spec *uint16 }

func (p *winPlatform) Pick(folder bool) ([]string, error) {
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	if err := windows.CoInitializeEx(0, windows.COINIT_APARTMENTTHREADED|windows.COINIT_DISABLE_OLE1DDE); err != nil && err != syscall.Errno(1) {
		return nil, err
	}
	defer windows.CoUninitialize()

	clsid := windows.GUID{Data1: 0xDC1C5A9C, Data2: 0xE88A, Data3: 0x4dde, Data4: [8]byte{0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7}}
	iid := windows.GUID{Data1: 0xd57c7288, Data2: 0xd4ad, Data3: 0x4768, Data4: [8]byte{0xbe, 0x02, 0x9d, 0x96, 0x95, 0x32, 0xd9, 0x60}}
	var d *comObj
	if r, _, _ := coCreate.Call(uintptr(unsafe.Pointer(&clsid)), 0, 1, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&d))); int32(r) < 0 {
		return nil, syscall.Errno(uint32(r))
	}
	defer d.call(2) // Release

	var opts uint32
	if err := d.call(10, uintptr(unsafe.Pointer(&opts))); err != nil {
		return nil, err
	}
	opts |= 0x40 | 0x1000 // 파일 시스템에 있는 것만, 실제로 있는 것만
	title := "선반에 올릴 파일 고르기"
	if folder {
		opts |= 0x20
		title = "선반에 올릴 앱 폴더 고르기"
	} else {
		opts |= 0x200 // 여러 개 고르기
		specs := []filterSpec{
			{windows.StringToUTF16Ptr("앱 파일"), windows.StringToUTF16Ptr("*.html;*.htm;*.zip;*.ipa;*.apk;*.aab;*.exe;*.msi;*.msix;*.dmg")},
			{windows.StringToUTF16Ptr("모든 파일"), windows.StringToUTF16Ptr("*.*")},
		}
		if err := d.call(4, uintptr(len(specs)), uintptr(unsafe.Pointer(&specs[0]))); err != nil {
			return nil, err
		}
	}
	if err := d.call(9, uintptr(opts)); err != nil {
		return nil, err
	}
	_ = d.call(17, uintptr(unsafe.Pointer(windows.StringToUTF16Ptr(title))))
	if err := d.call(3, p.hwnd); err != nil {
		if err == syscall.Errno(0x800704C7) { // 취소
			return nil, nil
		}
		return nil, err
	}
	var arr *comObj
	if err := d.call(27, uintptr(unsafe.Pointer(&arr))); err != nil {
		return nil, err
	}
	defer arr.call(2)
	var n uint32
	if err := arr.call(7, uintptr(unsafe.Pointer(&n))); err != nil {
		return nil, err
	}
	var out []string
	for i := uint32(0); i < n; i++ {
		var item *comObj
		if err := arr.call(8, uintptr(i), uintptr(unsafe.Pointer(&item))); err != nil {
			return nil, err
		}
		var s *uint16
		err := item.call(5, 0x80058000, uintptr(unsafe.Pointer(&s))) // SIGDN_FILESYSPATH
		item.call(2)
		if err != nil {
			return nil, err
		}
		out = append(out, windows.UTF16PtrToString(s))
		windows.CoTaskMemFree(unsafe.Pointer(s))
	}
	return out, nil
}
