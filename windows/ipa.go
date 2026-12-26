package main

import (
	"archive/zip"
	"bytes"
	"compress/flate"
	"encoding/binary"
	"errors"
	"image"
	"image/png"
	"io"
	"path"
	"strings"
	"time"

	"howett.net/plist"
)

type IPAInfo struct {
	BundleID string    `json:"bundleId"`
	Version  string    `json:"version"`
	MinOS    string    `json:"minOS,omitempty"`
	Signing  string    `json:"signing"` // adhoc, development, enterprise, appstore, unsigned
	Devices  int       `json:"devices,omitempty"`
	Expires  time.Time `json:"expires"`
}

// problem 은 이 .ipa를 iPhone에 바로 설치할 수 없는 이유. 설치할 수 있으면 빈 문자열
func (i *IPAInfo) problem() string {
	switch {
	case i.Signing == "unsigned":
		return "서명이 없어 바로 설치할 수 없습니다. 파일로 받아 설치 도구로 서명해 주세요."
	case i.Signing == "appstore":
		return "App Store 제출용이라 직접 설치할 수 없습니다. Ad Hoc으로 다시 내보내 주세요."
	case !i.Expires.IsZero() && time.Now().After(i.Expires):
		return "서명이 " + i.Expires.Local().Format("2006. 1. 2.") + "에 만료됐습니다. 다시 서명해 주세요."
	}
	return ""
}

func readIPA(p string) (*IPAInfo, *string, []byte, error) {
	z, err := zip.OpenReader(p)
	if err != nil {
		return nil, nil, nil, err
	}
	defer z.Close()
	files := map[string]*zip.File{}
	root := ""
	for _, f := range z.File {
		n := strings.TrimPrefix(f.Name, "./")
		files[n] = f
		// Payload/이름.app/Info.plist
		if parts := strings.Split(n, "/"); len(parts) == 3 && parts[0] == "Payload" && strings.HasSuffix(parts[1], ".app") && parts[2] == "Info.plist" {
			root = parts[0] + "/" + parts[1] + "/"
		}
	}
	if root == "" {
		return nil, nil, nil, errors.New("no Info.plist")
	}
	b, err := readZip(files[root+"Info.plist"], 8<<20)
	if err != nil {
		return nil, nil, nil, err
	}
	var info map[string]any
	if _, err := plist.Unmarshal(b, &info); err != nil {
		return nil, nil, nil, err
	}
	str := func(m map[string]any, k string) string { v, _ := m[k].(string); return v }
	out := &IPAInfo{BundleID: str(info, "CFBundleIdentifier"), Version: str(info, "CFBundleShortVersionString"), MinOS: str(info, "MinimumOSVersion"), Signing: "unsigned"}
	if out.BundleID == "" {
		return nil, nil, nil, errors.New("no bundle id")
	}
	if out.Version == "" {
		out.Version = str(info, "CFBundleVersion")
	}
	name := str(info, "CFBundleDisplayName")
	if name == "" {
		name = str(info, "CFBundleName")
	}
	if f := files[root+"embedded.mobileprovision"]; f != nil {
		if b, err := readZip(f, 8<<20); err == nil {
			readProvision(b, out)
		}
	}
	return out, &name, ipaIcon(files, root, info), nil
}

func readZip(f *zip.File, max int64) ([]byte, error) {
	r, err := f.Open()
	if err != nil {
		return nil, err
	}
	defer r.Close()
	return io.ReadAll(io.LimitReader(r, max))
}

// readProvision 은 서명 파일(CMS) 안에 그대로 들어 있는 plist만 꺼내 읽는다
func readProvision(b []byte, out *IPAInfo) {
	i := bytes.Index(b, []byte("<?xml"))
	j := bytes.Index(b, []byte("</plist>"))
	if i < 0 || j < i {
		return
	}
	var p struct {
		ProvisionedDevices   []string
		ProvisionsAllDevices bool
		ExpirationDate       time.Time
		Entitlements         map[string]any
	}
	if _, err := plist.Unmarshal(b[i:j+8], &p); err != nil {
		return
	}
	out.Expires = p.ExpirationDate
	out.Devices = len(p.ProvisionedDevices)
	debug, _ := p.Entitlements["get-task-allow"].(bool)
	switch {
	case p.ProvisionsAllDevices:
		out.Signing = "enterprise"
	case out.Devices > 0 && debug:
		out.Signing = "development"
	case out.Devices > 0:
		out.Signing = "adhoc"
	default:
		out.Signing = "appstore"
	}
}

func ipaIcon(files map[string]*zip.File, root string, info map[string]any) []byte {
	var names []string
	for _, k := range []string{"CFBundleIcons", "CFBundleIcons~ipad"} {
		icons, _ := info[k].(map[string]any)
		prim, _ := icons["CFBundlePrimaryIcon"].(map[string]any)
		list, _ := prim["CFBundleIconFiles"].([]any)
		for _, v := range list {
			if s, ok := v.(string); ok {
				names = append(names, s)
			}
		}
	}
	if list, ok := info["CFBundleIconFiles"].([]any); ok {
		for _, v := range list {
			if s, ok := v.(string); ok {
				names = append(names, s)
			}
		}
	}
	names = append(names, "AppIcon")
	var best *zip.File
	for n, f := range files {
		if path.Dir(n)+"/" != root || !strings.HasSuffix(strings.ToLower(n), ".png") {
			continue
		}
		for _, want := range names {
			if strings.HasPrefix(path.Base(n), strings.TrimSuffix(want, ".png")) && (best == nil || f.UncompressedSize64 > best.UncompressedSize64) {
				best = f
			}
		}
	}
	if best == nil {
		return nil
	}
	b, err := readZip(best, 8<<20)
	if err != nil {
		return nil
	}
	if out, err := fixApplePNG(b); err == nil {
		return out
	}
	return nil
}

// fixApplePNG 는 Xcode가 변형한 PNG(CgBI)를 보통 PNG로 되돌린다.
// CgBI는 zlib 머리말이 없고, 색 순서가 BGRA이며, 투명도가 미리 곱해져 있다.
func fixApplePNG(b []byte) ([]byte, error) {
	bad := errors.New("unsupported png")
	if len(b) < 8 || string(b[1:4]) != "PNG" {
		return nil, bad
	}
	var ihdr, idat []byte
	cgbi := false
	for p := 8; p+12 <= len(b); {
		n := int(binary.BigEndian.Uint32(b[p:]))
		if n < 0 || p+12+n > len(b) {
			return nil, bad
		}
		data := b[p+8 : p+8+n]
		switch string(b[p+4 : p+8]) {
		case "CgBI":
			cgbi = true
		case "IHDR":
			ihdr = data
		case "IDAT":
			idat = append(idat, data...)
		}
		p += 12 + n
	}
	if !cgbi {
		if _, err := png.DecodeConfig(bytes.NewReader(b)); err != nil {
			return nil, err
		}
		return b, nil
	}
	if len(ihdr) < 13 || ihdr[8] != 8 || ihdr[12] != 0 {
		return nil, bad
	}
	w, h := int(binary.BigEndian.Uint32(ihdr)), int(binary.BigEndian.Uint32(ihdr[4:]))
	bpp := map[byte]int{2: 3, 6: 4}[ihdr[9]]
	if bpp == 0 || w <= 0 || h <= 0 || w > 4096 || h > 4096 {
		return nil, bad
	}
	stride := w * bpp
	raw, err := io.ReadAll(io.LimitReader(flate.NewReader(bytes.NewReader(idat)), int64(h*(stride+1))))
	if err != nil || len(raw) < h*(stride+1) {
		return nil, bad
	}
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	prev := make([]byte, stride)
	for y := 0; y < h; y++ {
		ft := raw[y*(stride+1)]
		row := raw[y*(stride+1)+1 : (y+1)*(stride+1)]
		for x := range row {
			var a, c int
			if x >= bpp {
				a, c = int(row[x-bpp]), int(prev[x-bpp])
			}
			up := int(prev[x])
			switch ft {
			case 1:
				row[x] += byte(a)
			case 2:
				row[x] += byte(up)
			case 3:
				row[x] += byte((a + up) / 2)
			case 4:
				row[x] += paeth(a, up, c)
			}
		}
		for x := 0; x < w; x++ {
			s := row[x*bpp:]
			al := 255
			if bpp == 4 {
				al = int(s[3])
			}
			d := img.Pix[y*img.Stride+x*4:]
			d[0], d[1], d[2], d[3] = unmul(s[2], al), unmul(s[1], al), unmul(s[0], al), byte(al)
		}
		prev = row
	}
	var out bytes.Buffer
	err = png.Encode(&out, img)
	return out.Bytes(), err
}

func unmul(v byte, a int) byte {
	if a == 0 || a == 255 {
		return v
	}
	return byte(min(255, (int(v)*255+a/2)/a))
}

func paeth(a, b, c int) byte {
	p := a + b - c
	pa, pb, pc := abs(p-a), abs(p-b), abs(p-c)
	if pa <= pb && pa <= pc {
		return byte(a)
	}
	if pb <= pc {
		return byte(b)
	}
	return byte(c)
}

func abs(x int) int {
	if x < 0 {
		return -x
	}
	return x
}
