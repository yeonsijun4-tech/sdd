// Package webviewloader: AppShelf에 맞게 고친 버전입니다.
// 원본은 WebView2Loader.dll을 메모리에서 직접 불러오지만, 이 방식은 백신이
// 오탐하기 쉬워서 앱 데이터 폴더에 파일로 풀어 전체 경로로 불러오도록 바꿨습니다.
package webviewloader

import (
	"bytes"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

// Dir 은 WebView2Loader.dll을 풀어 놓을 폴더입니다. 첫 호출 전에 정해야 합니다.
var Dir string

var (
	once    sync.Once
	dll     *windows.DLL
	loadErr error
)

func load() (*windows.DLL, error) {
	once.Do(func() {
		if Dir == "" {
			loadErr = errors.New("webviewloader.Dir is not set")
			return
		}
		if loadErr = os.MkdirAll(Dir, 0o700); loadErr != nil {
			return
		}
		path := filepath.Join(Dir, "WebView2Loader.dll")
		if cur, err := os.ReadFile(path); err != nil || !bytes.Equal(cur, WebView2Loader) {
			if loadErr = os.WriteFile(path, WebView2Loader, 0o600); loadErr != nil {
				return
			}
		}
		dll, loadErr = windows.LoadDLL(path)
	})
	return dll, loadErr
}

// GetInstalledVersion 은 설치된 WebView2 런타임 버전을 돌려줍니다. 없으면 빈 문자열입니다.
func GetInstalledVersion() (string, error) {
	d, err := load()
	if err != nil {
		return "", err
	}
	p, err := d.FindProc("GetAvailableCoreWebView2BrowserVersionString")
	if err != nil {
		return "", err
	}
	var result *uint16
	hr, _, _ := p.Call(0, uintptr(unsafe.Pointer(&result)))
	defer windows.CoTaskMemFree(unsafe.Pointer(result))
	if uint32(hr) != 0 {
		if hr&0xFFFF == uintptr(windows.ERROR_FILE_NOT_FOUND) {
			return "", nil
		}
		return "", fmt.Errorf("GetAvailableCoreWebView2BrowserVersionString: 0x%X", uint32(hr))
	}
	return windows.UTF16PtrToString(result), nil
}

// CreateCoreWebView2EnvironmentWithOptions 는 같은 이름의 DLL 함수를 호출합니다.
func CreateCoreWebView2EnvironmentWithOptions(browserExecutableFolder, userDataFolder *uint16, environmentOptions uintptr, environmentCompletedHandle uintptr) (uintptr, error) {
	d, err := load()
	if err != nil {
		return 0, err
	}
	p, err := d.FindProc("CreateCoreWebView2EnvironmentWithOptions")
	if err != nil {
		return 0, err
	}
	res, _, _ := p.Call(
		uintptr(unsafe.Pointer(browserExecutableFolder)),
		uintptr(unsafe.Pointer(userDataFolder)),
		environmentOptions,
		environmentCompletedHandle,
	)
	return res, nil
}
