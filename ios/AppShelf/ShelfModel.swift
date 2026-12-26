import Foundation
import SwiftUI

@MainActor
final class ShelfModel: ObservableObject {
    enum Status: Equatable {
        case loading, online
        case offline(String)
    }

    @Published private(set) var pc: SavedPC?
    @Published private(set) var apps: [ShelfApp] = []
    @Published private(set) var status: Status = .loading
    @Published private(set) var secure = false
    /// 접속 코드가 바뀌어 다시 입력해야 할 때
    @Published var needsCode = false
    /// 앱 하나를 가리키는 QR을 찍었을 때 바로 열 앱
    @Published var pendingOpen: String?

    let client = ShelfClient()
    let discovery = Discovery()

    private var retryTLSAfter = Date.distantPast
    private var icons: [String: UIImage] = [:]

    init() {
        Downloads.clear()
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-startFresh") { try? FileManager.default.removeItem(at: Self.file) }
        #endif
        pc = Self.load()
    }

    // MARK: 저장

    private static var file: URL {
        let dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir.appendingPathComponent("pc.json")
    }

    private static func load() -> SavedPC? {
        (try? Data(contentsOf: file)).flatMap { try? JSONDecoder().decode(SavedPC.self, from: $0) }
    }

    private func save() {
        var url = Self.file
        guard let pc, let data = try? JSONEncoder().encode(pc) else {
            try? FileManager.default.removeItem(at: url)
            return
        }
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        var v = URLResourceValues()
        v.isExcludedFromBackup = true
        try? url.setResourceValues(v)
    }

    // MARK: 연결

    func adopt(_ new: SavedPC, name: String? = nil) {
        var n = new
        n.name = name ?? (pc?.id == new.id ? pc?.name : nil) ?? new.name
        pc = n
        apps = []
        icons = [:]
        status = .loading
        secure = false
        retryTLSAfter = .distantPast
        needsCode = false
        save()
    }

    func disconnect() {
        pc = nil
        apps = []
        icons = [:]
        status = .loading
        save()
    }

    /// 카메라로 찍은 QR 코드로 연결한다
    func join(scanned text: String) async throws {
        guard let u = URLComponents(string: text), u.scheme == "http" || u.scheme == "https", let host = u.host else {
            throw ShelfError(message: "앱 선반의 QR 코드가 아닙니다.")
        }
        let parts = u.path.split(separator: "/").map(String.init)
        guard parts.count >= 2, parts[0] == "j" else { throw ShelfError(message: "앱 선반의 QR 코드가 아닙니다.") }
        let new = try await client.join(host: host, port: u.port ?? 80, token: parts[1])
        adopt(new)
        if parts.count > 2 { pendingOpen = parts[2] }
    }

    func join(host: String, port: Int, code: String, name: String?) async throws {
        adopt(try await client.join(host: host, port: port, code: code), name: name)
    }

    // MARK: 새로 고침

    func refresh() async {
        guard let current = pc else { return }
        do {
            let r = try await fetch(current)
            guard pc?.id == current.id, !Task.isCancelled else { return }
            if pc?.name != r.pc { pc?.name = r.pc; save() }
            if apps != r.apps { apps = r.apps }
            secure = r.secure
            status = .online
        } catch is CancellationError {
            return
        } catch let e as ShelfError where e.message == ShelfError.signedOut.message {
            status = .offline(e.message)
            needsCode = true
        } catch {
            if await followMovedPC(current) { return await refresh() }
            status = .offline(error.localizedDescription)
        }
    }

    /// 보안 연결이 켜져 있으면 https를 쓰고, 안 되면 http로 돌아간다
    private func fetch(_ pc: SavedPC) async throws -> ShelfResponse {
        if secure, let r = try? await client.shelf(pc, tls: true) { return r }
        let r = try await client.shelf(pc, tls: false)
        if r.https, pc.rootCert != nil, Date() > retryTLSAfter {
            if let s = try? await client.shelf(pc, tls: true) { return s }
            retryTLSAfter = Date().addingTimeInterval(60)
        }
        return r
    }

    /// 공유기가 PC에 다른 주소를 준 경우 새 주소로 따라간다
    private func followMovedPC(_ old: SavedPC) async -> Bool {
        guard let f = discovery.found.first(where: { $0.id == old.id }), f.host != old.host || f.port != old.port,
              await client.proves(f, is: old), pc == old else { return false }
        pc?.host = f.host
        pc?.port = f.port
        secure = false
        save()
        return true
    }

    func icon(for app: ShelfApp) async -> UIImage? {
        guard let path = app.icon, let pc else { return nil }
        let key = app.id + path
        if let i = icons[key] { return i }
        guard let data = await client.icon(path, pc: pc, tls: secure), let i = UIImage(data: data) else { return nil }
        icons[key] = i
        return i
    }
}
