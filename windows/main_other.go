//go:build !windows

package main

import (
	"errors"
	"fmt"
	"log"
	"os"
	"os/signal"
	"strings"
	"syscall"
)

// 윈도우가 아닌 곳에서는 창 없이 서버만 띄운다 (개발과 시험용)
type devPlatform struct{}

func (devPlatform) Pick(folder bool) ([]string, error) {
	if p := os.Getenv("APPSHELF_PICK"); p != "" {
		return strings.Split(p, "|"), nil
	}
	return nil, errors.New("not supported")
}
func (devPlatform) OpenURL(u string) error { fmt.Println("open", u); return nil }
func (devPlatform) Reveal(p string) error  { fmt.Println("reveal", p); return nil }
func (devPlatform) OpenFirewall() error    { return nil }

func main() {
	dir := os.Getenv("APPSHELF_DATA")
	if dir == "" {
		log.Fatal("APPSHELF_DATA를 정해 주세요")
	}
	sh, url, err := boot(dir, devPlatform{})
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(url)
	c := make(chan os.Signal, 1)
	signal.Notify(c, os.Interrupt, syscall.SIGTERM)
	<-c
	sh.Stop()
}
