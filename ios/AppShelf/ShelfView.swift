import SwiftUI

/// PC에 올려 둔 앱 목록
struct ShelfView: View {
    @EnvironmentObject private var model: ShelfModel
    @Environment(\.scenePhase) private var phase

    @State private var opened: ShelfApp?
    @State private var changing = false
    @State private var leaving = false
    @State private var receiving: String?
    @State private var shared: SharedFile?
    @State private var failure: String?

    var body: some View {
        ScrollView {
            VStack(spacing: 0) {
                header
                VStack(spacing: 0) {
                    if case let .offline(message) = model.status { Notice(text: message).padding(.top, 18) }
                    ForEach(model.apps) { app in
                        AppRow(app: app, receiving: receiving == app.id) { tap(app) }
                    }
                    if model.apps.isEmpty { empty }
                }
                .padding(.horizontal, 20)
                .padding(.bottom, 40)
            }
            .frame(maxWidth: 620)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.wall.ignoresSafeArea())
        .foregroundColor(Theme.ink)
        .refreshable { await model.refresh() }
        .task(id: "\(phase == .active)\(model.pc?.id ?? "")\(opened == nil)") {
            // 화면을 보고 있을 때만 몇 초마다 확인한다
            guard phase == .active, opened == nil else { return }
            while !Task.isCancelled {
                await model.refresh()
                openPending()
                try? await Task.sleep(nanoseconds: 4_000_000_000)
            }
        }
        .fullScreenCover(item: $opened) { app in
            if let pc = model.pc, let url = app.href.flatMap(URL.init) {
                WebAppScreen(app: app, url: url, pc: pc)
            }
        }
        .sheet(isPresented: $changing) { ConnectView(asSheet: true) }
        .sheet(isPresented: $model.needsCode) {
            if let pc = model.pc { CodeSheet(host: pc.host, port: pc.port, name: pc.name, message: "PC에서 코드가 바뀌었습니다. 새 숫자 6자리를 입력해 주세요.") }
        }
        .sheet(item: $shared) { ShareSheet(url: $0.url) }
        .alert("받지 못했습니다", isPresented: .init(get: { failure != nil }, set: { if !$0 { failure = nil } })) {
            Button("확인", role: .cancel) {}
        } message: { Text(failure ?? "") }
        .confirmationDialog("이 PC와 연결을 끊을까요?", isPresented: $leaving, titleVisibility: .visible) {
            Button("연결 끊기", role: .destructive) { model.disconnect() }
            Button("취소", role: .cancel) {}
        }
    }

    private var header: some View {
        HStack(alignment: .top) {
            VStack(alignment: .leading, spacing: 4) {
                Text(model.pc?.name ?? "").font(.system(size: 30, weight: .heavy)).kerning(-0.5).lineLimit(2)
                Text(statusLine).font(.subheadline).foregroundColor(Theme.soft).accessibilityIdentifier("status")
            }
            Spacer()
            Menu {
                Button("다른 PC 연결") { changing = true }
                Button("연결 끊기", role: .destructive) { leaving = true }
            } label: {
                Image(systemName: "ellipsis").font(.system(size: 18, weight: .bold)).frame(width: 44, height: 44).contentShape(Rectangle())
            }
            .accessibilityLabel("더 보기")
        }
        .padding(.horizontal, 20)
        .padding(.top, 20)
        .padding(.bottom, 18)
        .background(Theme.panel.ignoresSafeArea(edges: .top).padding(.horizontal, -400).padding(.top, -600))
    }

    private var statusLine: String {
        switch model.status {
        case .loading: return "연결하는 중입니다"
        case .offline: return "연결 끊김"
        case .online: return model.secure ? "연결됨, 보안 연결 사용 중" : "연결됨"
        }
    }

    @ViewBuilder private var empty: some View {
        if model.status == .online {
            VStack(alignment: .leading, spacing: 8) {
                Text("아직 올린 앱이 없습니다").font(.system(size: 22, weight: .bold))
                Text("PC의 앱 선반 창에 앱을 끌어다 놓으면 여기에 바로 나타납니다.").foregroundColor(Theme.soft)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.vertical, 56)
        } else if model.status == .loading {
            ProgressView().padding(.vertical, 56)
        }
    }

    private func openPending() {
        guard let id = model.pendingOpen, let app = model.apps.first(where: { $0.id == id }) else { return }
        model.pendingOpen = nil
        if app.opensInApp, app.problem == nil { opened = app }
    }

    private func tap(_ app: ShelfApp) {
        if app.opensInApp {
            opened = app
            return
        }
        guard let path = app.downloadPath, let pc = model.pc, receiving == nil else { return }
        receiving = app.id
        Task {
            do {
                shared = SharedFile(url: try await model.client.download(path, pc: pc, tls: model.secure))
            } catch {
                failure = error.localizedDescription
            }
            receiving = nil
        }
    }
}

private struct AppRow: View {
    @EnvironmentObject private var model: ShelfModel
    let app: ShelfApp
    let receiving: Bool
    let action: () -> Void
    @State private var image: UIImage?

    private var usable: Bool { app.opensInApp ? app.problem == nil && app.href != nil : app.downloadPath != nil }

    var body: some View {
        VStack(spacing: 0) {
            Button(action: action) {
                HStack(alignment: .bottom, spacing: 16) {
                    icon
                    VStack(alignment: .leading, spacing: 2) {
                        Text(app.name).font(.system(size: 18, weight: .bold)).kerning(-0.2).opacity(usable ? 1 : 0.55)
                        Text(app.detail).font(.subheadline).foregroundColor(Theme.soft)
                        if let p = app.problem {
                            Text(p).font(.footnote.weight(.semibold)).foregroundColor(Theme.warn)
                        } else if app.kind == "ipa" {
                            Text("파일로 받아 설치 도구로 여세요.").font(.footnote).foregroundColor(Theme.soft)
                        }
                    }
                    .multilineTextAlignment(.leading)
                    .fixedSize(horizontal: false, vertical: true)
                    .frame(maxWidth: .infinity, minHeight: 68, alignment: .leading)
                    if usable {
                        Group {
                            if receiving { ProgressView().tint(Theme.onEdge) } else { Text(app.opensInApp ? "열기" : "받기") }
                        }
                        .font(.subheadline.weight(.bold))
                        .foregroundColor(Theme.onEdge)
                        .frame(minWidth: 30)
                        .padding(.horizontal, 15)
                        .padding(.vertical, 9)
                        .background(Theme.edge, in: RoundedRectangle(cornerRadius: 8))
                        .frame(minHeight: 68)
                    }
                }
                .padding(.top, 22)
                .contentShape(Rectangle())
            }
            .buttonStyle(.plain)
            .disabled(!usable)
            .accessibilityIdentifier("app-\(app.name)")
            ShelfEdge()
        }
        .task(id: app.icon) { image = await model.icon(for: app) }
    }

    private var icon: some View {
        ZStack {
            if let image {
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Theme.tint(app.id)
                Text(app.name.prefix(1).uppercased()).font(.system(size: 30, weight: .heavy)).foregroundColor(Theme.tagInk)
            }
        }
        .frame(width: 68, height: 68)
        .clipShape(IconShape())
        .opacity(usable ? 1 : 0.55)
        .accessibilityHidden(true)
    }
}

/// 아래쪽이 거의 각진 아이콘. 선반 위에 서 있는 것처럼 보인다.
private struct IconShape: Shape {
    func path(in r: CGRect) -> Path {
        let top: CGFloat = 16, bottom: CGFloat = 4
        var p = Path()
        p.move(to: CGPoint(x: r.minX, y: r.midY))
        p.addArc(tangent1End: CGPoint(x: r.minX, y: r.minY), tangent2End: CGPoint(x: r.midX, y: r.minY), radius: top)
        p.addArc(tangent1End: CGPoint(x: r.maxX, y: r.minY), tangent2End: CGPoint(x: r.maxX, y: r.midY), radius: top)
        p.addArc(tangent1End: CGPoint(x: r.maxX, y: r.maxY), tangent2End: CGPoint(x: r.midX, y: r.maxY), radius: bottom)
        p.addArc(tangent1End: CGPoint(x: r.minX, y: r.maxY), tangent2End: CGPoint(x: r.minX, y: r.midY), radius: bottom)
        p.closeSubpath()
        return p
    }
}

struct SharedFile: Identifiable {
    let url: URL
    var id: URL { url }
}

struct ShareSheet: UIViewControllerRepresentable {
    let url: URL
    func makeUIViewController(context: Context) -> UIActivityViewController { UIActivityViewController(activityItems: [url], applicationActivities: nil) }
    func updateUIViewController(_ c: UIActivityViewController, context: Context) {}
}
