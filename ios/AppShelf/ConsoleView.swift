import SwiftUI

/// 웹앱의 console 출력과 오류
struct ConsoleView: View {
    @ObservedObject var web: WebController
    @Environment(\.dismiss) private var dismiss
    @State private var onlyErrors = false
    @State private var code = ""

    private var shown: [ConsoleLine] { onlyErrors ? web.lines.filter(\.isError) : web.lines }

    var body: some View {
        NavigationStack {
            ScrollViewReader { scroll in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if shown.isEmpty {
                            Text(onlyErrors ? "오류가 없습니다." : "아직 출력이 없습니다. 웹앱에서 console.log로 찍은 내용과 오류가 여기에 나타납니다.")
                                .foregroundColor(Theme.soft)
                                .padding(20)
                        }
                        ForEach(shown) { row($0) }
                    }
                }
                .onAppear { scroll.scrollTo(shown.last?.id, anchor: .bottom) }
                .onChange(of: shown.last?.id) { id in withAnimation { scroll.scrollTo(id, anchor: .bottom) } }
            }
            .background(Theme.wall)
            .safeAreaInset(edge: .bottom) { input }
            .navigationTitle("콘솔")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("닫기") { dismiss() } }
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Toggle("오류만 보기", isOn: $onlyErrors)
                        Button("모두 복사") {
                            UIPasteboard.general.string = shown.map { "[\($0.level)] \($0.text)" }.joined(separator: "\n")
                        }
                        Button("지우기", role: .destructive) { web.clearConsole() }
                    } label: { Image(systemName: "ellipsis.circle") }
                    .accessibilityLabel("더 보기")
                }
            }
        }
        .tint(Theme.edge)
        .presentationDetents([.medium, .large])
    }

    private func row(_ l: ConsoleLine) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 10) {
            Text(mark(l.level)).font(.system(size: 13, weight: .heavy, design: .monospaced)).foregroundColor(color(l.level)).frame(width: 14)
            Text(l.text)
                .font(.system(size: 13, design: .monospaced))
                .foregroundColor(l.isError || l.level == "warn" ? color(l.level) : Theme.ink)
                .textSelection(.enabled)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
        .background(l.isError ? Theme.warn.opacity(0.1) : .clear)
        .overlay(alignment: .bottom) { Rectangle().fill(Theme.panel).frame(height: 1) }
        .accessibilityElement(children: .combine)
    }

    private func mark(_ level: String) -> String {
        switch level {
        case "error": return "!"
        case "warn": return "?"
        case "input": return ">"
        case "result": return "<"
        default: return "-"
        }
    }

    private func color(_ level: String) -> Color {
        switch level {
        case "error", "warn": return Theme.warn
        case "input", "result": return Theme.edge
        default: return Theme.soft
        }
    }

    private var input: some View {
        HStack(spacing: 8) {
            TextField("JavaScript 실행", text: $code)
                .font(.system(size: 15, design: .monospaced))
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .submitLabel(.go)
                .onSubmit(run)
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(Theme.wall, in: RoundedRectangle(cornerRadius: 6))
                .accessibilityIdentifier("js")
            Button("실행", action: run).font(.body.weight(.bold)).disabled(code.isEmpty)
        }
        .padding(12)
        .background(Theme.panel)
    }

    private func run() {
        let c = code.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !c.isEmpty else { return }
        web.run(c)
        code = ""
    }
}
