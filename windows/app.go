// AppShelf (앱 선반): 윈도우 PC에 만들어 둔 앱을 같은 Wi-Fi의 iPhone에서 바로 여는 프로그램
package main

const appTitle = "앱 선반"

// boot 는 저장된 설정을 읽고 서버들을 켠 뒤 PC 창이 열 주소를 돌려준다
func boot(dir string, p Platform) (*Shelf, string, error) {
	st, err := openStore(dir)
	if err != nil {
		return nil, "", err
	}
	certs, err := openCerts(dir)
	if err != nil {
		return nil, "", err
	}
	sh := newShelf(st, certs)
	if err := sh.Start(); err != nil {
		return nil, "", err
	}
	sh.beacon = startBeacon(st)
	ad := &Admin{shelf: sh, os: p}
	url, err := ad.Start()
	return sh, url, err
}
