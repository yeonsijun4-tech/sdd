import SwiftUI
import WebKit

struct ConsoleLine: Identifiable, Equatable {
    let id = UUID()
    let time = Date()
    let level: String
    let text: String
    var isError: Bool { level == "error" }
}

@MainActor
final class WebController: NSObject, ObservableObject {
    @Published private(set) var loading = false
    @Published private(set) var progress = 0.0
    @Published private(set) var canGoBack = false
    @Published private(set) var failure: String?
    @Published private(set) var lines: [ConsoleLine] = []
    @Published private(set) var errorCount = 0
    @Published var shared: SharedFile?

    let view: WKWebView
    private let url: URL
    private let pc: SavedPC
    private var watching: [NSKeyValueObservation] = []
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var started = false

    init(url: URL, pc: SavedPC) {
        self.url = url
        self.pc = pc
        let c = WKWebViewConfiguration()
        c.allowsInlineMediaPlayback = true
        c.allowsPictureInPictureMediaPlayback = true
        c.applicationNameForUserAgent = "AppShelf-iOS/1.0"
        c.userContentController.addUserScript(WKUserScript(source: ConsoleScript.source, injectionTime: .atDocumentStart, forMainFrameOnly: false))
        view = WKWebView(frame: .zero, configuration: c)
        super.init()
        c.userContentController.add(MessageRelay(self), name: "shelfConsole")
        view.navigationDelegate = self
        view.uiDelegate = self
        view.allowsBackForwardNavigationGestures = true
        view.isOpaque = false
        view.backgroundColor = .clear
        if #available(iOS 16.4, *) { view.isInspectable = true }
        // KVO는 항상 메인 스레드에서 불린다
        watching = [
            view.observe(\.estimatedProgress) { [weak self] v, _ in MainActor.assumeIsolated { self?.progress = v.estimatedProgress } },
            view.observe(\.isLoading) { [weak self] v, _ in MainActor.assumeIsolated { self?.loading = v.isLoading } },
            view.observe(\.canGoBack) { [weak self] v, _ in MainActor.assumeIsolated { self?.canGoBack = v.canGoBack } },
        ]
    }

    func start() {
        guard !started else { return }
        started = true
        load()
    }

    func stop() {
        view.stopLoading()
        view.loadHTMLString("", baseURL: nil) // 소리나 타이머가 뒤에서 계속 돌지 않게 한다
        view.configuration.userContentController.removeAllScriptMessageHandlers()
    }

    private func load() {
        failure = nil
        var p: [HTTPCookiePropertyKey: Any] = [
            .name: ShelfClient.cookieName, .value: pc.session, .domain: pc.host, .path: "/",
            .expires: Date().addingTimeInterval(180 * 24 * 3600),
        ]
        p[HTTPCookiePropertyKey("HttpOnly")] = "TRUE" // 웹앱의 스크립트가 읽지 못하게 한다
        let request = URLRequest(url: url, cachePolicy: .reloadRevalidatingCacheData)
        guard let cookie = HTTPCookie(properties: p) else { return }
        view.configuration.websiteDataStore.httpCookieStore.setCookie(cookie) { [weak self] in
            self?.view.load(request)
        }
    }

    func reload() {
        clearConsole()
        if failure != nil || view.url == nil || view.url?.scheme == "about" { load() } else { view.reload() }
    }

    // MARK: 콘솔

    func add(_ level: String, _ text: String) {
        lines.append(ConsoleLine(level: level, text: String(text.prefix(20000))))
        if lines.count > 500 { lines.removeFirst(lines.count - 500) }
        if level == "error" { errorCount += 1 }
    }

    func clearConsole() {
        lines = []
        errorCount = 0
    }

    func run(_ code: String) {
        add("input", code)
        view.evaluateJavaScript("window.__shelfShow ? window.__shelfShow(eval(\(Self.quote(code)))) : String(eval(\(Self.quote(code))))") { [weak self] value, error in
            guard let self else { return }
            if let error {
                let m = (error as NSError).userInfo["WKJavaScriptExceptionMessage"] as? String
                self.add("error", m ?? error.localizedDescription)
            } else {
                self.add("result", value.map { "\($0)" } ?? "undefined")
            }
        }
    }

    private static func quote(_ s: String) -> String {
        guard let d = try? JSONEncoder().encode(s), let q = String(data: d, encoding: .utf8) else { return "\"\"" }
        return q
    }
}

/// WKUserContentController가 처리기를 강하게 붙잡기 때문에 중간에 하나를 둔다
private final class MessageRelay: NSObject, WKScriptMessageHandler {
    weak var owner: WebController?
    init(_ o: WebController) { owner = o }
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let b = m.body as? [String: Any], let level = b["level"] as? String, let text = b["text"] as? String else { return }
        owner?.add(level, text)
    }
}

// MARK: 화면 이동

extension WebController: WKNavigationDelegate, WKDownloadDelegate {
    func webView(_ w: WKWebView, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        let host = pc.host, cert = pc.rootCert
        DispatchQueue.global(qos: .userInitiated).async {
            let (d, c) = PinnedTrust.answer(challenge, host: host, rootCert: cert)
            DispatchQueue.main.async { completionHandler(d, c) }
        }
    }

    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.shouldPerformDownload { return decisionHandler(.download) }
        guard let u = action.request.url, let s = u.scheme?.lowercased() else { return decisionHandler(.allow) }
        if ["http", "https", "about", "blob", "data", "file"].contains(s) { return decisionHandler(.allow) }
        // tel:, mailto: 등은 해당 앱으로 넘긴다
        if action.navigationType == .linkActivated { UIApplication.shared.open(u) }
        decisionHandler(.cancel)
    }

    func webView(_ w: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if response.isForMainFrame, let r = response.response as? HTTPURLResponse, r.statusCode == 401, r.url?.host == pc.host {
            failure = ShelfError.signedOut.message
            return decisionHandler(.cancel)
        }
        decisionHandler(response.canShowMIMEType ? .allow : .download)
    }

    func webView(_ w: WKWebView, didStartProvisionalNavigation n: WKNavigation!) { failure = nil }

    func webView(_ w: WKWebView, didFailProvisionalNavigation n: WKNavigation!, withError error: Error) {
        let e = error as NSError
        // 취소되었거나 내려받기로 바뀐 경우는 오류가 아니다
        if e.code == NSURLErrorCancelled || (e.domain == "WebKitErrorDomain" && e.code == 102) { return }
        failure = "PC와 연결되어 있는지, PC에서 앱 선반이 켜져 있는지 확인해 주세요.\n(\(e.localizedDescription))"
    }

    func webViewWebContentProcessDidTerminate(_ w: WKWebView) {
        add("error", "메모리 부족 등으로 웹앱이 종료되어 다시 열었습니다.")
        w.reload()
    }

    func webView(_ w: WKWebView, navigationAction: WKNavigationAction, didBecome d: WKDownload) { d.delegate = self }
    func webView(_ w: WKWebView, navigationResponse: WKNavigationResponse, didBecome d: WKDownload) { d.delegate = self }

    func download(_ d: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename name: String, completionHandler: @escaping (URL?) -> Void) {
        let to = try? Downloads.freshFolder().appendingPathComponent(Downloads.safeName(name))
        downloads[ObjectIdentifier(d)] = to
        completionHandler(to)
    }

    func downloadDidFinish(_ d: WKDownload) {
        if let u = downloads.removeValue(forKey: ObjectIdentifier(d)) { shared = SharedFile(url: u) }
    }

    func download(_ d: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(d))
        add("error", "파일을 받지 못했습니다: \(error.localizedDescription)")
    }
}

// MARK: 대화 상자와 권한

extension WebController: WKUIDelegate {
    private func present(_ a: UIAlertController) -> Bool {
        var top = view.window?.rootViewController
        while let p = top?.presentedViewController { top = p }
        guard let top, view.window != nil else { return false }
        top.present(a, animated: true)
        return true
    }

    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler() })
        if !present(a) { completionHandler() }
    }

    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        a.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(false) })
        a.addAction(UIAlertAction(title: "확인", style: .default) { _ in completionHandler(true) })
        if !present(a) { completionHandler(false) }
    }

    func webView(_ w: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        let a = UIAlertController(title: nil, message: prompt, preferredStyle: .alert)
        a.addTextField { $0.text = defaultText }
        a.addAction(UIAlertAction(title: "취소", style: .cancel) { _ in completionHandler(nil) })
        a.addAction(UIAlertAction(title: "확인", style: .default) { [weak a] _ in completionHandler(a?.textFields?.first?.text ?? "") })
        if !present(a) { completionHandler(nil) }
    }

    /// 새 창으로 여는 링크는 같은 화면에서 연다
    func webView(_ w: WKWebView, createWebViewWith c: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if action.targetFrame == nil, action.request.url != nil { w.load(action.request) }
        return nil
    }

    /// 카메라와 마이크는 내 PC에 있는 웹앱에만 바로 허용한다 (iOS의 앱 권한 확인은 따로 뜬다)
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == pc.host ? .grant : .prompt)
    }

    func webView(_ w: WKWebView, requestDeviceOrientationAndMotionPermissionFor origin: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(origin.host == pc.host ? .grant : .prompt)
    }
}

/// Mac이 없어도 웹앱의 console 출력과 오류를 볼 수 있게 가로챈다
enum ConsoleScript {
    static let source = #"""
    (function () {
      if (window.__shelfShow) return;
      var show = function (v) {
        if (typeof v === "string") return v;
        if (v instanceof Error) return v.name + ": " + v.message + (v.stack ? "\n" + v.stack : "");
        if (typeof Element !== "undefined" && v instanceof Element) return v.outerHTML.slice(0, 400);
        if (typeof v === "function") return "[함수 " + (v.name || "이름 없음") + "]";
        var path = [];
        try {
          var s = JSON.stringify(v, function (k, x) {
            if (typeof x === "bigint") return x + "n";
            if (typeof x === "function") return "[함수]";
            if (typeof x === "object" && x !== null) {
              while (path.length && path[path.length - 1] !== this) path.pop();
              if (path.indexOf(x) >= 0) return "[순환 참조]";
              path.push(x);
            }
            return x;
          }, 1);
          return s === undefined ? String(v) : s;
        } catch (e) { return String(v); }
      };
      Object.defineProperty(window, "__shelfShow", { value: show });
      var send = function (level, args) {
        try { window.webkit.messageHandlers.shelfConsole.postMessage({ level: level, text: Array.prototype.map.call(args, show).join(" ") }); } catch (e) {}
      };
      ["log", "info", "debug", "warn", "error"].forEach(function (k) {
        var old = console[k];
        console[k] = function () { send(k, arguments); return old.apply(console, arguments); };
      });
      window.addEventListener("error", function (e) {
        if (e.message) send("error", [e.message + (e.filename ? "\n" + e.filename + ":" + e.lineno + ":" + e.colno : "")]);
        else if (e.target && (e.target.src || e.target.href)) send("error", ["불러오지 못했습니다: " + (e.target.src || e.target.href)]);
      }, true);
      window.addEventListener("unhandledrejection", function (e) { send("error", ["처리하지 않은 Promise 오류: " + show(e.reason)]); });
    })();
    """#
}
