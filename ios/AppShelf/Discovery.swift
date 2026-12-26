import Foundation
import Network

/// 같은 Wi-Fi에서 앱 선반을 켜 둔 PC를 찾는다 (Bonjour)
@MainActor
final class Discovery: ObservableObject {
    @Published private(set) var found: [FoundPC] = []
    /// 설정에서 로컬 네트워크 접근이 꺼져 있는 것으로 보일 때
    @Published private(set) var denied = false

    private var browser: NWBrowser?

    func start() {
        guard browser == nil else { return }
        let b = NWBrowser(for: .bonjourWithTXTRecord(type: "_appshelf._tcp", domain: nil), using: .tcp)
        b.stateUpdateHandler = { [weak self] state in
            Task { @MainActor in
                guard let self else { return }
                switch state {
                case .ready:
                    self.denied = false
                case .waiting:
                    self.denied = true
                case .failed:
                    self.browser?.cancel()
                    self.browser = nil
                    try? await Task.sleep(nanoseconds: 2_000_000_000)
                    self.start()
                default:
                    break
                }
            }
        }
        b.browseResultsChangedHandler = { [weak self] results, _ in
            let list = results.compactMap(Self.parse)
            Task { @MainActor in self?.found = Self.unique(list) }
        }
        b.start(queue: .main)
        browser = b
    }

    func stop() {
        browser?.cancel()
        browser = nil
    }

    nonisolated private static func parse(_ r: NWBrowser.Result) -> FoundPC? {
        guard case let .bonjour(txt) = r.metadata,
              let id = txt["id"], let host = txt["ip"], IPv4Address(host) != nil,
              let port = txt["port"].flatMap(Int.init), (1...65535).contains(port) else { return nil }
        return FoundPC(id: id, name: txt["name"] ?? "PC", host: host, port: port)
    }

    nonisolated private static func unique(_ list: [FoundPC]) -> [FoundPC] {
        var seen = Set<String>()
        return list.sorted { ($0.name, $0.host) < ($1.name, $1.host) }.filter { seen.insert($0.id).inserted }
    }
}
