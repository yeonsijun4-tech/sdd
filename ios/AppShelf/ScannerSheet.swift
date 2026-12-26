import AVFoundation
import SwiftUI

struct ScannerSheet: View {
    @EnvironmentObject private var model: ShelfModel
    @Environment(\.dismiss) private var dismiss
    var onDone: () -> Void

    @State private var allowed: Bool?
    @State private var message = "PC 창에 보이는 QR 코드를 비춰 주세요"
    @State private var busy = false

    var body: some View {
        ZStack(alignment: .bottom) {
            Color.black.ignoresSafeArea()
            if allowed == true {
                CameraView { text in found(text) }.ignoresSafeArea()
            } else if allowed == false {
                VStack(spacing: 16) {
                    Text("카메라를 쓸 수 없습니다. 설정에서 앱 선반의 카메라를 켜거나, 주소를 직접 입력해 주세요.")
                        .multilineTextAlignment(.center)
                    Button("설정 열기") {
                        if let u = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(u) }
                    }
                    .buttonStyle(FilledButton(wide: false))
                }
                .foregroundColor(.white)
                .padding(32)
                .frame(maxHeight: .infinity)
            }
            HStack(spacing: 12) {
                if busy { ProgressView().tint(Theme.tagInk) }
                Text(message).font(.headline)
            }
            .foregroundColor(Theme.tagInk)
            .padding(.horizontal, 18)
            .padding(.vertical, 14)
            .background(Theme.tag, in: RoundedRectangle(cornerRadius: 4))
            .padding(24)
        }
        .overlay(alignment: .topTrailing) {
            Button("닫기") { dismiss() }
                .font(.headline)
                .foregroundColor(.white)
                .padding(12)
                .background(.black.opacity(0.5), in: Capsule())
                .padding(16)
        }
        .task { allowed = await AVCaptureDevice.requestAccess(for: .video) }
    }

    private func found(_ text: String) {
        guard !busy else { return }
        busy = true
        message = "연결하는 중입니다"
        Task {
            do {
                try await model.join(scanned: text)
                UINotificationFeedbackGenerator().notificationOccurred(.success)
                dismiss()
                onDone()
            } catch {
                message = error.localizedDescription
                try? await Task.sleep(nanoseconds: 1_800_000_000)
                busy = false
            }
        }
    }
}

private struct CameraView: UIViewControllerRepresentable {
    var onFound: (String) -> Void
    func makeUIViewController(context: Context) -> CameraController { CameraController() }
    func updateUIViewController(_ c: CameraController, context: Context) { c.onFound = onFound }
}

private final class CameraController: UIViewController, AVCaptureMetadataOutputObjectsDelegate {
    var onFound: ((String) -> Void)?
    private let capture = AVCaptureSession()
    private let queue = DispatchQueue(label: "camera")
    private var preview: AVCaptureVideoPreviewLayer?

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = .black
        guard let cam = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: cam), capture.canAddInput(input) else { return }
        capture.addInput(input)
        let out = AVCaptureMetadataOutput()
        guard capture.canAddOutput(out) else { return }
        capture.addOutput(out)
        out.setMetadataObjectsDelegate(self, queue: .main)
        if out.availableMetadataObjectTypes.contains(.qr) { out.metadataObjectTypes = [.qr] }
        let p = AVCaptureVideoPreviewLayer(session: capture)
        p.videoGravity = .resizeAspectFill
        view.layer.addSublayer(p)
        preview = p
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        preview?.frame = view.bounds
    }

    override func viewWillAppear(_ animated: Bool) {
        super.viewWillAppear(animated)
        let s = capture
        queue.async { if !s.inputs.isEmpty { s.startRunning() } }
    }

    override func viewDidDisappear(_ animated: Bool) {
        super.viewDidDisappear(animated)
        let s = capture
        queue.async { s.stopRunning() }
    }

    func metadataOutput(_ output: AVCaptureMetadataOutput, didOutput objects: [AVMetadataObject], from connection: AVCaptureConnection) {
        if let q = objects.first as? AVMetadataMachineReadableCodeObject, let t = q.stringValue { onFound?(t) }
    }
}
