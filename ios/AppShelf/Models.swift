import Foundation

/// 한 번 연결해 둔 PC
struct SavedPC: Codable, Equatable {
    var id: String
    var name: String
    var host: String
    var port: Int
    /// 접속 코드를 확인받은 뒤 PC가 준 값. 새 코드를 만들면 무효가 된다.
    var session: String
    /// 보안 연결에 쓰는 PC의 루트 인증서. 이 PC에 연결할 때만 믿는다.
    var rootCert: Data?

    func url(_ path: String, tls: Bool) -> URL? {
        URL(string: "\(tls ? "https" : "http")://\(host):\(port)\(path)")
    }
}

/// 같은 Wi-Fi에서 찾은 PC
struct FoundPC: Identifiable, Equatable {
    var id: String
    var name: String
    var host: String
    var port: Int
}

struct ShelfApp: Codable, Identifiable, Equatable {
    var id: String
    var name: String
    var kind: String
    var icon: String?
    var href: String?
    var detail: String
    var problem: String?
    var file: String?

    var opensInApp: Bool { kind == "web" || kind == "live" }

    /// 파일로 받을 때의 주소
    var downloadPath: String? { kind == "file" ? href : file }
}

struct ShelfResponse: Codable {
    var id: String
    var pc: String
    var https: Bool
    var secure: Bool
    var apps: [ShelfApp]
}

struct JoinResponse: Codable {
    var ok: Bool
    var id: String?
    var error: String?
}

/// 화면에 그대로 보여 줄 수 있는 오류
struct ShelfError: LocalizedError {
    var message: String
    var errorDescription: String? { message }

    static let signedOut = ShelfError(message: "접속 코드가 바뀌었습니다. PC 창에 보이는 새 코드를 입력해 주세요.")
    static let unreachable = ShelfError(message: "PC에 연결할 수 없습니다. PC에서 앱 선반이 켜져 있는지, 같은 Wi-Fi인지 확인해 주세요.")
}
