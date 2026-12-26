import SwiftUI

/// 아직 연결한 PC가 없을 때의 첫 화면
struct ConnectView: View {
    @EnvironmentObject private var model: ShelfModel
    @EnvironmentObject private var discovery: Discovery
    @Environment(\.dismiss) private var dismiss

    /// 다른 PC로 바꾸려고 시트로 열었을 때
    var asSheet = false

    @State private var scanning = false
    @State private var typing = false
    @State private var target: FoundPC?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) {
                header
                VStack(alignment: .leading, spacing: 28) {
                    Button { scanning = true } label: { Label("QR 코드 찍기", systemImage: "qrcode.viewfinder") }
                        .buttonStyle(FilledButton())
                        .accessibilityIdentifier("scan")
                    nearby
                    Button("주소 직접 입력") { typing = true }
                        .font(.body.weight(.semibold))
                        .accessibilityIdentifier("manual")
                }
                .padding(20)
            }
            .frame(maxWidth: 620)
            .frame(maxWidth: .infinity)
        }
        .background(Theme.wall.ignoresSafeArea())
        .foregroundColor(Theme.ink)
        .sheet(isPresented: $scanning) { ScannerSheet { if asSheet { dismiss() } } }
        .sheet(isPresented: $typing) { AddressSheet { if asSheet { dismiss() } } }
        .sheet(item: $target) { pc in CodeSheet(host: pc.host, port: pc.port, name: pc.name) { if asSheet { dismiss() } } }
    }

    private var header: some View {
        VStack(alignment: .leading, spacing: 10) {
            if asSheet {
                Button("취소") { dismiss() }.font(.body.weight(.semibold)).padding(.bottom, 4)
            }
            Text("PC의 앱 선반과\n연결하세요")
                .font(.system(size: 32, weight: .heavy))
                .kerning(-0.6)
            Text("PC에서 앱 선반을 켜면 창에 QR 코드와 숫자 6자리 코드가 보입니다.")
                .foregroundColor(Theme.soft)
        }
        .padding(.horizontal, 20)
        .padding(.top, asSheet ? 20 : 48)
        .padding(.bottom, 26)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Theme.panel.ignoresSafeArea(edges: .top).padding(.horizontal, -400))
    }

    @ViewBuilder private var nearby: some View {
        VStack(alignment: .leading, spacing: 0) {
            Text("같은 Wi-Fi에 있는 PC").font(.headline)
            if discovery.found.isEmpty {
                HStack(spacing: 10) {
                    ProgressView()
                    Text(discovery.denied
                        ? "설정, 개인정보 보호 및 보안, 로컬 네트워크에서 앱 선반을 켜 주세요."
                        : "찾는 중입니다. 보이지 않으면 QR 코드를 찍어 주세요.")
                        .font(.subheadline)
                        .foregroundColor(Theme.soft)
                }
                .padding(.vertical, 18)
            } else {
                ForEach(discovery.found) { pc in
                    Button { target = pc } label: {
                        HStack(alignment: .center) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(pc.name).font(.system(size: 19, weight: .bold))
                                Text(verbatim: "\(pc.host):\(pc.port)").font(.subheadline.monospacedDigit()).foregroundColor(Theme.soft)
                            }
                            Spacer()
                            Text("연결").font(.subheadline.weight(.bold)).foregroundColor(Theme.onEdge)
                                .padding(.horizontal, 15).padding(.vertical, 9)
                                .background(Theme.edge, in: RoundedRectangle(cornerRadius: 8))
                        }
                        .padding(.top, 18)
                        .padding(.bottom, 12)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityIdentifier("found")
                    ShelfEdge()
                }
            }
        }
    }
}

/// 숫자 6자리 코드 입력
struct CodeSheet: View {
    @EnvironmentObject private var model: ShelfModel
    @Environment(\.dismiss) private var dismiss
    let host: String
    let port: Int
    var name: String?
    var message = "PC 창의 노란 표에 적힌 숫자 6자리입니다."
    var onDone: () -> Void = {}

    @State private var code = ""
    @State private var error: String?
    @State private var busy = false
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("접속 코드를 입력하세요").font(.system(size: 24, weight: .heavy))
            Text(message).foregroundColor(Theme.soft)
            VStack(spacing: 0) {
                TextField("000000", text: $code)
                    .keyboardType(.numberPad)
                    .textContentType(.oneTimeCode)
                    .font(.system(size: 34, weight: .heavy).monospacedDigit())
                    .kerning(6)
                    .padding(.horizontal, 16)
                    .padding(.vertical, 14)
                    .background(Theme.panel)
                    .focused($focused)
                    .disabled(busy)
                    .accessibilityIdentifier("code")
                    .accessibilityLabel("접속 코드")
                ShelfEdge()
            }
            if let error { Text(error).font(.subheadline.weight(.semibold)).foregroundColor(Theme.warn).fixedSize(horizontal: false, vertical: true) }
            if busy { ProgressView() }
            Spacer(minLength: 0)
        }
        .padding(24)
        .padding(.top, 8)
        .foregroundColor(Theme.ink)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Theme.wall.ignoresSafeArea())
        .presentationDetents([.medium, .large])
        .presentationDragIndicator(.visible)
        .onAppear { focused = true }
        .onChange(of: code) { v in
            let digits = String(v.filter(\.isNumber).prefix(6))
            if digits != v { code = digits; return }
            if digits.count == 6, !busy { submit() }
        }
    }

    private func submit() {
        busy = true
        error = nil
        Task {
            do {
                try await model.join(host: host, port: port, code: code, name: name)
                dismiss()
                onDone()
            } catch {
                self.error = error.localizedDescription
                code = ""
                focused = true
            }
            busy = false
        }
    }
}

/// 주소를 직접 넣는 화면
struct AddressSheet: View {
    @Environment(\.dismiss) private var dismiss
    var onDone: () -> Void
    @State private var text = ""
    @State private var error: String?
    @State private var parsed: FoundPC?
    @FocusState private var focused: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("PC 주소를 입력하세요").font(.system(size: 24, weight: .heavy))
            Text("PC 창의 QR 코드 아래에 있습니다.").foregroundColor(Theme.soft)
            VStack(spacing: 0) {
                TextField("192.168.0.5:8787", text: $text)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .font(.system(size: 22, weight: .bold).monospacedDigit())
                    .padding(16)
                    .background(Theme.panel)
                    .focused($focused)
                    .submitLabel(.next)
                    .onSubmit(next)
                    .accessibilityIdentifier("address")
                ShelfEdge()
            }
            if let error { Text(error).font(.subheadline.weight(.semibold)).foregroundColor(Theme.warn) }
            Button("다음", action: next).buttonStyle(FilledButton()).disabled(text.isEmpty).accessibilityIdentifier("address-next")
            Spacer(minLength: 0)
        }
        .padding(24)
        .padding(.top, 8)
        .foregroundColor(Theme.ink)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(Theme.wall.ignoresSafeArea())
        .presentationDragIndicator(.visible)
        .onAppear { focused = true }
        .sheet(item: $parsed) { pc in
            CodeSheet(host: pc.host, port: pc.port) { dismiss(); onDone() }
        }
    }

    private func next() {
        var t = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if !t.contains("://") { t = "http://" + t }
        guard let u = URLComponents(string: t), let host = u.host, !host.isEmpty else {
            error = "주소를 이해할 수 없습니다. 예: 192.168.0.5:8787"
            return
        }
        error = nil
        parsed = FoundPC(id: "typed", name: "PC", host: host, port: u.port ?? 8787)
    }
}
