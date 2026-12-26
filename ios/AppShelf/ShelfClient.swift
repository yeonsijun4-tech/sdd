import CryptoKit
import Foundation
import Security

/// PC에서 받아 둔 루트 인증서로만 https 연결을 확인한다.
/// 기기 전체에 인증서를 설치하지 않아도 되고, 다른 앱이나 Safari에는 영향이 없다.
enum PinnedTrust {
    static func accepts(_ trust: SecTrust, rootCert: Data?) -> Bool {
        guard let rootCert, let root = SecCertificateCreateWithData(nil, rootCert as CFData) else { return false }
        SecTrustSetAnchorCertificates(trust, [root] as CFArray)
        SecTrustSetAnchorCertificatesOnly(trust, true)
        return SecTrustEvaluateWithError(trust, nil)
    }

    static func answer(_ challenge: URLAuthenticationChallenge, host: String?, rootCert: Data?) -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        let space = challenge.protectionSpace
        guard space.authenticationMethod == NSURLAuthenticationMethodServerTrust, let trust = space.serverTrust, space.host == host else {
            return (.performDefaultHandling, nil)
        }
        return accepts(trust, rootCert: rootCert) ? (.useCredential, URLCredential(trust: trust)) : (.performDefaultHandling, nil)
    }
}

/// PC의 앱 선반과 주고받는 요청
final class ShelfClient: NSObject, URLSessionDelegate {
    static let cookieName = "appshelf"

    private let lock = NSLock()
    private var pinned: (host: String, cert: Data?) = ("", nil)

    private lazy var session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.httpShouldSetCookies = false
        c.httpCookieAcceptPolicy = .never
        c.timeoutIntervalForRequest = 6
        c.timeoutIntervalForResource = 60 * 30
        c.waitsForConnectivity = false
        c.connectionProxyDictionary = [:]
        c.httpAdditionalHeaders = ["User-Agent": "AppShelf-iOS/1.0 (iPhone)", "Accept": "application/json"]
        return URLSession(configuration: c, delegate: self, delegateQueue: nil)
    }()

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge, completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        lock.lock()
        let p = pinned
        lock.unlock()
        let (d, c) = PinnedTrust.answer(challenge, host: p.host, rootCert: p.cert)
        completionHandler(d, c)
    }

    private func pin(_ pc: SavedPC) {
        lock.lock()
        pinned = (pc.host, pc.rootCert)
        lock.unlock()
    }

    private func request(_ url: URL?, session token: String? = nil) throws -> URLRequest {
        guard let url else { throw ShelfError(message: "주소가 올바르지 않습니다.") }
        var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        if let token { r.setValue("\(Self.cookieName)=\(token)", forHTTPHeaderField: "Cookie") }
        return r
    }

    private func send(_ r: URLRequest) async throws -> (Data, HTTPURLResponse) {
        do {
            let (data, res) = try await session.data(for: r)
            guard let http = res as? HTTPURLResponse else { throw ShelfError.unreachable }
            return (data, http)
        } catch is CancellationError {
            throw CancellationError()
        } catch let e as URLError where e.code == .cancelled {
            throw CancellationError()
        } catch {
            throw ShelfError.unreachable
        }
    }

    // MARK: 연결

    /// QR 코드 주소로 연결한다
    func join(host: String, port: Int, token: String) async throws -> SavedPC {
        try await pair(try request(URL(string: "http://\(host):\(port)/j/\(token)")), host: host, port: port)
    }

    /// 숫자 6자리 코드로 연결한다
    func join(host: String, port: Int, code: String) async throws -> SavedPC {
        var r = try request(URL(string: "http://\(host):\(port)/__shelf/pin"))
        r.httpMethod = "POST"
        r.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        r.httpBody = Data("pin=\(code.filter(\.isNumber))&to=/".utf8)
        return try await pair(r, host: host, port: port)
    }

    private func pair(_ r: URLRequest, host: String, port: Int) async throws -> SavedPC {
        let (data, res) = try await send(r)
        guard let body = try? JSONDecoder().decode(JoinResponse.self, from: data) else {
            throw ShelfError(message: "앱 선반이 아니거나 오래된 버전입니다. PC에서 1.1 이상을 실행해 주세요.")
        }
        guard res.statusCode == 200, body.ok, let id = body.id, let url = r.url else {
            throw ShelfError(message: body.error ?? "연결하지 못했습니다.")
        }
        let headers = res.allHeaderFields.reduce(into: [String: String]()) { out, kv in
            if let k = kv.key as? String, let v = kv.value as? String { out[k] = v }
        }
        guard let token = HTTPCookie.cookies(withResponseHeaderFields: headers, for: url).first(where: { $0.name == Self.cookieName })?.value else {
            throw ShelfError(message: "연결하지 못했습니다. 다시 시도해 주세요.")
        }
        let cert = try? await rootCert(host: host, port: port)
        return SavedPC(id: id, name: "PC", host: host, port: port, session: token, rootCert: cert)
    }

    private func rootCert(host: String, port: Int) async throws -> Data? {
        let (data, res) = try await send(try request(URL(string: "http://\(host):\(port)/appshelf.cer")))
        guard res.statusCode == 200, SecCertificateCreateWithData(nil, data as CFData) != nil else { return nil }
        return data
    }

    /// 주소가 바뀐 PC가 우리가 알던 그 PC인지 확인한다. 확인되기 전에는 연결 정보를 보내지 않는다.
    func proves(_ found: FoundPC, is pc: SavedPC) async -> Bool {
        let nonce = UUID().uuidString.replacingOccurrences(of: "-", with: "")
        guard let r = try? request(URL(string: "http://\(found.host):\(found.port)/__shelf/prove?nonce=\(nonce)")),
              let (data, res) = try? await send(r), res.statusCode == 200,
              let body = try? JSONDecoder().decode([String: String].self, from: data), let proof = body["proof"] else { return false }
        let mac = HMAC<SHA256>.authenticationCode(for: Data("prove|\(nonce)".utf8), using: SymmetricKey(data: Data(pc.session.utf8)))
        return mac.map { String(format: "%02x", $0) }.joined() == proof
    }

    // MARK: 선반

    func shelf(_ pc: SavedPC, tls: Bool) async throws -> ShelfResponse {
        pin(pc)
        let (data, res) = try await send(try request(pc.url("/apps.json", tls: tls), session: pc.session))
        if res.statusCode == 401 { throw ShelfError.signedOut }
        guard res.statusCode == 200, let body = try? JSONDecoder().decode(ShelfResponse.self, from: data) else { throw ShelfError.unreachable }
        return body
    }

    func icon(_ path: String, pc: SavedPC, tls: Bool) async -> Data? {
        pin(pc)
        guard let r = try? request(pc.url(path, tls: tls), session: pc.session), let (data, res) = try? await send(r), res.statusCode == 200 else { return nil }
        return data
    }

    /// 파일을 받아 임시 폴더에 원래 이름으로 저장한다
    func download(_ path: String, pc: SavedPC, tls: Bool) async throws -> URL {
        pin(pc)
        let r = try request(pc.url(path, tls: tls), session: pc.session)
        let tmp: URL, res: URLResponse
        do {
            (tmp, res) = try await session.download(for: r)
        } catch {
            throw ShelfError(message: "파일을 받지 못했습니다. PC와 연결되어 있는지 확인해 주세요.")
        }
        guard (res as? HTTPURLResponse)?.statusCode == 200 else { throw ShelfError(message: "PC에 파일이 없습니다. 원본이 옮겨졌을 수 있습니다.") }
        return try Downloads.move(tmp, name: res.suggestedFilename ?? "download")
    }
}

enum Downloads {
    static func freshFolder() throws -> URL {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("downloads/\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func safeName(_ name: String) -> String {
        let n = (name as NSString).lastPathComponent
        return n.isEmpty || n == "/" || n.hasPrefix(".") ? "download" : n
    }

    static func move(_ file: URL, name: String) throws -> URL {
        let to = try freshFolder().appendingPathComponent(safeName(name))
        try FileManager.default.moveItem(at: file, to: to)
        return to
    }

    /// 앱을 켤 때 지난번에 받아 둔 임시 파일을 비운다
    static func clear() {
        try? FileManager.default.removeItem(at: FileManager.default.temporaryDirectory.appendingPathComponent("downloads", isDirectory: true))
    }
}
