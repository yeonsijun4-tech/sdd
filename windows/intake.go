package main

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"io/fs"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const maxUnzip = 4 << 30 // zip을 풀 때 허용하는 전체 크기

// userError 는 화면에 그대로 보여 줄 수 있는 오류
type userError string

func (e userError) Error() string { return string(e) }

// 빌드 결과가 흔히 들어 있는 폴더. 프로젝트 폴더를 통째로 골라도 찾아낸다.
var buildDirs = []string{"dist", "build/web", "build", "out", "www", "public", "dist/browser"}

var (
	reTitle    = regexp.MustCompile(`(?is)<title[^>]*>(.*?)</title>`)
	reLink     = regexp.MustCompile(`(?is)<link\s[^>]*>`)
	reAttr     = regexp.MustCompile(`(?is)([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))`)
	reSrcEntry = regexp.MustCompile(`(?i)<script[^>]+src\s*=\s*["']/?(?:src/[^"']+|[^"']+\.(?:tsx?|jsx))["']`)
	reRef      = regexp.MustCompile(`(?i)(?:src|href)\s*=\s*["']([^"'#?]+)["']`)
)

// intake 는 PC에 있는 경로 하나를 보고 무엇인지 알아낸 뒤 선반에 올릴 App을 만든다.
// managed면 path가 앱 데이터 폴더 안의 복사본이라는 뜻이다.
func (s *Store) intake(p, id string, managed bool) (*App, string, error) {
	p = filepath.Clean(p)
	st, err := os.Stat(p)
	if err != nil {
		return nil, "", userError("파일을 열 수 없습니다: " + filepath.Base(p))
	}
	a := &App{ID: id, Path: p, Managed: managed, Added: time.Now()}
	a.Name = strings.TrimSuffix(filepath.Base(p), filepath.Ext(p))
	if st.IsDir() {
		a.Name = filepath.Base(p)
		return a, "", s.asWeb(a, p)
	}
	a.Size = st.Size()
	switch strings.ToLower(filepath.Ext(p)) {
	case ".html", ".htm":
		a.Kind, a.Single, a.Index = KindWeb, true, filepath.Base(p)
		b, err := readHead(p, 4<<20)
		if err != nil {
			return nil, "", err
		}
		a.Name = titleOf(b, a.Name)
		note := ""
		if ref := siblingRef(b, filepath.Dir(p)); ref != "" {
			note = fmt.Sprintf("이 HTML은 옆에 있는 %s 파일을 불러옵니다. 화면이 깨지면 폴더째 올려 주세요.", ref)
		}
		return a, note, nil
	case ".ipa":
		a.Kind = KindIPA
		info, name, icon, err := readIPA(p)
		if err != nil {
			return nil, "", userError("iOS 앱 파일(.ipa)을 읽을 수 없습니다. 파일이 온전한지 확인해 주세요.")
		}
		a.IPA = info
		if name != nil && *name != "" {
			a.Name = *name
		}
		if len(icon) > 0 {
			a.Icon = s.putIcon(id, ".png", icon)
		}
		return a, "", nil
	case ".zip":
		if zipHasIndex(p) {
			dst := s.libraryDir(id)
			dir := filepath.Join(dst, "site")
			if err := unzip(p, dir); err != nil {
				_ = os.RemoveAll(dst)
				return nil, "", err
			}
			a.Path, a.Managed = dir, true
			if err := s.asWeb(a, dir); err != nil {
				_ = os.RemoveAll(dst)
				return nil, "", err
			}
			return a, "", nil
		}
	}
	a.Kind = KindFile
	a.Name = filepath.Base(p)
	return a, "", nil
}

// asWeb 은 폴더에서 웹앱의 시작점을 찾는다
func (s *Store) asWeb(a *App, dir string) error {
	root, idx := findSite(dir)
	if root == "" {
		return userError("이 폴더에는 index.html이 없습니다. 빌드 결과 폴더(dist, build 등)를 골라 주세요.")
	}
	b, err := readHead(filepath.Join(root, idx), 4<<20)
	if err != nil {
		return err
	}
	if bytes.Contains(b, []byte("%PUBLIC_URL%")) || reSrcEntry.Match(b) && exists(filepath.Join(root, "package.json")) {
		return userError("아직 빌드하지 않은 소스 폴더입니다. npm run build를 실행한 뒤 다시 올리거나, 개발 서버 주소로 연결해 주세요.")
	}
	a.Kind, a.Path, a.Index = KindWeb, root, idx
	a.Name = titleOf(b, a.Name)
	if data, ext := findIcon(root, b); len(data) > 0 {
		a.Icon = s.putIcon(a.ID, ext, data)
	}
	return nil
}

func findSite(dir string) (string, string) {
	isProject := exists(filepath.Join(dir, "package.json")) || exists(filepath.Join(dir, "pubspec.yaml"))
	if !isProject {
		if i := indexIn(dir); i != "" {
			return dir, i
		}
	}
	for _, d := range buildDirs {
		sub := filepath.Join(dir, filepath.FromSlash(d))
		if i := indexIn(sub); i != "" {
			return sub, i
		}
	}
	if i := indexIn(dir); i != "" {
		return dir, i
	}
	// zip을 풀었을 때처럼 폴더 하나로 감싸여 있으면 한 단계 들어가 본다
	ents, _ := os.ReadDir(dir)
	var only string
	for _, e := range ents {
		if strings.HasPrefix(e.Name(), ".") || e.Name() == "__MACOSX" {
			continue
		}
		if only != "" || !e.IsDir() {
			return "", ""
		}
		only = e.Name()
	}
	if only != "" {
		return findSite(filepath.Join(dir, only))
	}
	return "", ""
}

func indexIn(dir string) string {
	for _, n := range []string{"index.html", "index.htm"} {
		if st, err := os.Stat(filepath.Join(dir, n)); err == nil && !st.IsDir() {
			return n
		}
	}
	return ""
}

func exists(p string) bool { _, err := os.Stat(p); return err == nil }

func readHead(p string, n int64) ([]byte, error) {
	f, err := os.Open(p)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return io.ReadAll(io.LimitReader(f, n))
}

func titleOf(b []byte, def string) string {
	if m := reTitle.FindSubmatch(b); m != nil {
		t := strings.Join(strings.Fields(html.UnescapeString(string(m[1]))), " ")
		if t != "" {
			if r := []rune(t); len(r) > 60 {
				t = string(r[:60])
			}
			return t
		}
	}
	return def
}

// siblingRef 는 HTML 옆에 실제로 있는 파일을 가리키는 상대 경로를 하나 찾는다
func siblingRef(b []byte, dir string) string {
	for _, m := range reRef.FindAllSubmatch(b, 200) {
		ref := html.UnescapeString(string(m[1]))
		if strings.Contains(ref, ":") || strings.HasPrefix(ref, "//") {
			continue
		}
		ref = strings.TrimPrefix(strings.TrimPrefix(ref, "./"), "/")
		if u, err := url.PathUnescape(ref); err == nil {
			ref = u
		}
		if ref == "" || !filepath.IsLocal(filepath.FromSlash(ref)) {
			continue
		}
		if st, err := os.Stat(filepath.Join(dir, filepath.FromSlash(ref))); err == nil && !st.IsDir() {
			return ref
		}
	}
	return ""
}

func attrs(tag []byte) map[string]string {
	m := map[string]string{}
	for _, a := range reAttr.FindAllSubmatch(tag, -1) {
		v := a[2]
		if len(v) == 0 {
			v = a[3]
		}
		if len(v) == 0 {
			v = a[4]
		}
		m[strings.ToLower(string(a[1]))] = html.UnescapeString(string(v))
	}
	return m
}

// findIcon 은 apple-touch-icon, 매니페스트, favicon 순서로 앱 아이콘을 찾는다
func findIcon(root string, b []byte) ([]byte, string) {
	r, err := os.OpenRoot(root)
	if err != nil {
		return nil, ""
	}
	defer r.Close()
	load := func(ref, base string) ([]byte, string) {
		if ref == "" || strings.Contains(ref, ":") || strings.HasPrefix(ref, "//") {
			return nil, ""
		}
		if i := strings.IndexAny(ref, "?#"); i >= 0 {
			ref = ref[:i]
		}
		if u, err := url.PathUnescape(ref); err == nil {
			ref = u
		}
		if strings.HasPrefix(ref, "/") {
			ref = ref[1:]
		} else {
			ref = path.Join(base, ref)
		}
		ext := strings.ToLower(path.Ext(ref))
		switch ext {
		case ".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico", ".gif":
		default:
			return nil, ""
		}
		f, err := r.Open(filepath.FromSlash(ref))
		if err != nil {
			return nil, ""
		}
		defer f.Close()
		d, err := io.ReadAll(io.LimitReader(f, 4<<20))
		if err != nil {
			return nil, ""
		}
		return d, ext
	}
	var fav string
	var manifest string
	for _, tag := range reLink.FindAll(b, -1) {
		at := attrs(tag)
		rel := " " + strings.ToLower(at["rel"]) + " "
		switch {
		case strings.Contains(rel, " apple-touch-icon"):
			if d, e := load(at["href"], ""); d != nil {
				return d, e
			}
		case strings.Contains(rel, " manifest "):
			manifest = at["href"]
		case strings.Contains(rel, " icon ") && fav == "":
			fav = at["href"]
		}
	}
	if manifest != "" && !strings.Contains(manifest, ":") {
		mp := strings.TrimPrefix(path.Clean("/"+manifest), "/")
		if f, err := r.Open(filepath.FromSlash(mp)); err == nil {
			var m struct {
				Icons []struct{ Src, Sizes string }
			}
			err := json.NewDecoder(io.LimitReader(f, 1<<20)).Decode(&m)
			f.Close()
			if err == nil {
				best, bs := "", -1
				for _, ic := range m.Icons {
					w := 0
					_, _ = fmt.Sscanf(ic.Sizes, "%d", &w)
					if w > bs && w <= 1024 {
						best, bs = ic.Src, w
					}
				}
				if d, e := load(best, path.Dir(mp)); d != nil {
					return d, e
				}
			}
		}
	}
	for _, c := range []string{fav, "/apple-touch-icon.png", "/favicon.svg", "/favicon.png", "/favicon.ico"} {
		if d, e := load(c, ""); d != nil {
			return d, e
		}
	}
	return nil, ""
}

func (s *Store) putIcon(id, ext string, data []byte) string {
	name := id + ext
	if err := os.WriteFile(s.iconPath(name), data, 0o600); err != nil {
		return ""
	}
	return name
}

func zipHasIndex(p string) bool {
	z, err := zip.OpenReader(p)
	if err != nil {
		return false
	}
	defer z.Close()
	for _, f := range z.File {
		n := strings.ToLower(path.Base(strings.ReplaceAll(f.Name, `\`, "/")))
		if n == "index.html" || n == "index.htm" {
			return true
		}
	}
	return false
}

func unzip(p, dir string) error {
	z, err := zip.OpenReader(p)
	if err != nil {
		return userError("zip 파일을 열 수 없습니다.")
	}
	defer z.Close()
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	root, err := os.OpenRoot(dir) // 이 폴더 밖으로는 절대 쓰지 못한다
	if err != nil {
		return err
	}
	defer root.Close()
	var total int64
	for _, f := range z.File {
		name := strings.ReplaceAll(f.Name, `\`, "/")
		rel := filepath.FromSlash(strings.TrimSuffix(name, "/"))
		if rel == "" || strings.HasPrefix(name, "__MACOSX/") {
			continue
		}
		if !filepath.IsLocal(rel) {
			return userError("zip 안에 올바르지 않은 경로가 있어 풀지 않았습니다.")
		}
		if strings.HasSuffix(name, "/") {
			if err := root.MkdirAll(rel, 0o700); err != nil {
				return err
			}
			continue
		}
		if !f.Mode().IsRegular() {
			continue
		}
		if d := filepath.Dir(rel); d != "." {
			if err := root.MkdirAll(d, 0o700); err != nil {
				return err
			}
		}
		n, err := extractOne(root, rel, f, maxUnzip-total)
		if err != nil {
			return err
		}
		total += n
	}
	return nil
}

func extractOne(root *os.Root, rel string, f *zip.File, left int64) (int64, error) {
	r, err := f.Open()
	if err != nil {
		return 0, userError("zip 안의 파일을 읽을 수 없습니다. 암호가 걸려 있는지 확인해 주세요.")
	}
	defer r.Close()
	w, err := root.OpenFile(rel, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600)
	if err != nil {
		return 0, err
	}
	n, err := io.Copy(w, io.LimitReader(r, left+1))
	if cerr := w.Close(); err == nil {
		err = cerr
	}
	if err == nil && n > left {
		err = userError("zip을 풀면 4GB가 넘어서 올리지 않았습니다.")
	}
	return n, err
}

// intakeURL 은 PC에서 돌고 있는 개발 서버를 선반에 올린다. 이 PC의 주소만 받는다.
func intakeURL(raw, id string) (*App, string, error) {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil, "", userError("주소를 입력해 주세요.")
	}
	if regexp.MustCompile(`^\d+$`).MatchString(raw) {
		raw = "localhost:" + raw
	}
	if !strings.Contains(raw, "://") {
		raw = "http://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || (u.Scheme != "http" && u.Scheme != "https") {
		return nil, "", userError("주소를 이해할 수 없습니다. 예: http://localhost:5173")
	}
	switch u.Hostname() {
	case "localhost", "127.0.0.1", "::1", "0.0.0.0":
	default:
		return nil, "", userError("이 PC의 개발 서버만 연결할 수 있습니다. localhost로 시작하는 주소를 넣어 주세요.")
	}
	host := u.Hostname()
	if host == "0.0.0.0" {
		host = "localhost"
	}
	if strings.Contains(host, ":") {
		host = "[" + host + "]"
	}
	if u.Port() != "" {
		host += ":" + u.Port()
	}
	a := &App{ID: id, Kind: KindLive, URL: u.Scheme + "://" + host, Name: host, Added: time.Now()}
	note := ""
	c := &http.Client{Timeout: 3 * time.Second, Transport: liveTransport}
	res, err := c.Get(a.URL)
	if err != nil {
		note = "지금은 이 주소에서 응답이 없습니다. 개발 서버를 켜면 바로 열립니다."
	} else {
		b, _ := io.ReadAll(io.LimitReader(res.Body, 1<<20))
		res.Body.Close()
		a.Name = titleOf(b, a.Name)
	}
	return a, note, nil
}

func missing(a *App) bool {
	if a.Kind == KindLive {
		return false
	}
	_, err := os.Stat(a.Path)
	return errors.Is(err, fs.ErrNotExist)
}
