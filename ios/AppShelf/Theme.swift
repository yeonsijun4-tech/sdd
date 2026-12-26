import SwiftUI

/// PC 창과 같은 색을 쓴다
enum Theme {
    static let wall = Color("Wall")
    static let panel = Color("Panel")
    static let ink = Color("Ink")
    static let soft = Color("Soft")
    static let edge = Color("Edge")
    static let onEdge = Color("OnEdge")
    static let warn = Color("Warn")
    static let tag = Color(red: 1, green: 0.824, blue: 0.247)
    static let tagInk = Color(red: 0.071, green: 0.141, blue: 0.118)

    private static let tints: [Color] = [
        tag,
        Color(red: 0.561, green: 0.827, blue: 0.741),
        Color(red: 0.965, green: 0.651, blue: 0.698),
        Color(red: 0.663, green: 0.780, blue: 0.961),
        Color(red: 0.953, green: 0.698, blue: 0.478),
        Color(red: 0.788, green: 0.722, blue: 0.937),
    ]

    /// PC 창과 iPhone에서 같은 앱이 같은 색으로 보이도록 같은 식으로 고른다
    static func tint(_ id: String) -> Color {
        let h = id.unicodeScalars.reduce(UInt32(7)) { ($0 &* 31) &+ $1.value }
        return tints[Int(h % UInt32(tints.count))]
    }
}

struct FilledButton: ButtonStyle {
    var wide = true
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundColor(Theme.onEdge)
            .frame(maxWidth: wide ? .infinity : nil, minHeight: 50)
            .padding(.horizontal, 18)
            .background(Theme.edge, in: RoundedRectangle(cornerRadius: 8))
            .opacity(configuration.isPressed ? 0.75 : 1)
    }
}

struct LineButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .foregroundColor(Theme.edge)
            .frame(maxWidth: .infinity, minHeight: 50)
            .background(RoundedRectangle(cornerRadius: 8).strokeBorder(Theme.edge, lineWidth: 1.5))
            .contentShape(Rectangle())
            .opacity(configuration.isPressed ? 0.6 : 1)
    }
}

/// 선반 판. 아이콘이 이 위에 올라선다.
struct ShelfEdge: View {
    var body: some View { Rectangle().fill(Theme.edge).frame(height: 6) }
}

struct Notice: View {
    var text: String
    var body: some View {
        Text(text)
            .font(.subheadline.weight(.semibold))
            .foregroundColor(Theme.tagInk)
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, 16)
            .padding(.vertical, 12)
            .background(Theme.tag, in: RoundedRectangle(cornerRadius: 4))
    }
}
