import SwiftUI
import WebKit

/// 웹앱 하나를 전체 화면으로 연다
struct WebAppScreen: View {
    let app: ShelfApp
    @StateObject private var web: WebController
    @Environment(\.dismiss) private var dismiss
    @State private var menu = false
    @State private var console = false

    init(app: ShelfApp, url: URL, pc: SavedPC) {
        self.app = app
        _web = StateObject(wrappedValue: WebController(url: url, pc: pc))
    }

    var body: some View {
        ZStack {
            Theme.wall.ignoresSafeArea()
            WebContainer(view: web.view).ignoresSafeArea()
            if let f = web.failure { failed(f) }
            FloatingHandle(errors: web.errorCount) { menu = true }
        }
        .overlay(alignment: .top) {
            if web.loading { ProgressView(value: web.progress).progressViewStyle(.linear).tint(Theme.edge) }
        }
        .confirmationDialog(app.name, isPresented: $menu, titleVisibility: .visible) {
            Button("선반으로 돌아가기") { dismiss() }
            Button("새로 고침") { web.reload() }
            if web.canGoBack { Button("이전 페이지") { web.view.goBack() } }
            Button(web.errorCount > 0 ? "콘솔 보기 (오류 \(web.errorCount)개)" : "콘솔 보기") { console = true }
            Button("취소", role: .cancel) {}
        }
        .sheet(isPresented: $console) { ConsoleView(web: web) }
        .sheet(item: $web.shared) { ShareSheet(url: $0.url) }
        .onAppear { web.start() }
        .onDisappear { web.stop() }
    }

    private func failed(_ message: String) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Text("앱을 열 수 없습니다").font(.system(size: 24, weight: .heavy))
            Text(message).foregroundColor(Theme.soft)
            Button("다시 열기") { web.reload() }.buttonStyle(FilledButton()).padding(.top, 8)
            Button("선반으로 돌아가기") { dismiss() }.buttonStyle(LineButton())
        }
        .foregroundColor(Theme.ink)
        .padding(28)
        .frame(maxWidth: 520, maxHeight: .infinity)
        .frame(maxWidth: .infinity)
        .background(Theme.wall.ignoresSafeArea())
    }
}

private struct WebContainer: UIViewRepresentable {
    let view: WKWebView
    func makeUIView(context: Context) -> WKWebView { view }
    func updateUIView(_ v: WKWebView, context: Context) {}
}

/// 웹앱 위에 떠 있는 작은 손잡이. 가리면 끌어서 옮길 수 있다.
private struct FloatingHandle: View {
    let errors: Int
    let action: () -> Void
    @AppStorage("handleRight") private var right = true
    @AppStorage("handleY") private var y = 0.72
    @State private var drag = CGSize.zero
    @State private var dragging = false

    private let size: CGFloat = 44

    var body: some View {
        GeometryReader { g in
            let x0 = right ? g.size.width - size / 2 - 6 : size / 2 + 6
            let y0 = min(max(g.size.height * y, size), g.size.height - size)
            Image(systemName: "square.stack.3d.up.fill")
                .font(.system(size: 17, weight: .bold))
                .foregroundColor(.white)
                .frame(width: size, height: size)
                .background(Color(red: 0.071, green: 0.141, blue: 0.118).opacity(dragging ? 0.95 : 0.62), in: Circle())
                .overlay(Circle().strokeBorder(.white.opacity(0.35), lineWidth: 1))
                .overlay(alignment: .topTrailing) {
                    if errors > 0 {
                        Text(errors > 99 ? "99" : "\(errors)")
                            .font(.system(size: 11, weight: .heavy))
                            .foregroundColor(Theme.tagInk)
                            .padding(.horizontal, 5)
                            .frame(minWidth: 18, minHeight: 18)
                            .background(Theme.tag, in: Capsule())
                            .offset(x: 4, y: -4)
                    }
                }
                .contentShape(Circle())
                .position(x: x0 + drag.width, y: y0 + drag.height)
                .onTapGesture(perform: action)
                .gesture(
                    DragGesture(minimumDistance: 6)
                        .onChanged { v in dragging = true; drag = v.translation }
                        .onEnded { v in
                            withAnimation(.easeOut(duration: 0.2)) {
                                right = x0 + v.translation.width > g.size.width / 2
                                y = Double(min(max((y0 + v.translation.height) / max(g.size.height, 1), 0.06), 0.94))
                                drag = .zero
                                dragging = false
                            }
                        }
                )
                .accessibilityElement()
                .accessibilityLabel(errors > 0 ? "앱 메뉴, 오류 \(errors)개" : "앱 메뉴")
                .accessibilityAddTraits(.isButton)
                .accessibilityAction(.default, action)
                .accessibilityIdentifier("handle")
        }
    }
}
