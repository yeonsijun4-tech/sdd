module appshelf

go 1.26

require (
	github.com/jchv/go-webview2 v0.0.0
	github.com/skip2/go-qrcode v0.0.0
	golang.org/x/sys v0.0.0
	howett.net/plist v0.0.0
)

replace (
	github.com/jchv/go-webview2 => ./third_party/go-webview2
	github.com/skip2/go-qrcode => ./third_party/go-qrcode
	golang.org/x/sys => ./third_party/sys
	howett.net/plist => ./third_party/go-plist
)
