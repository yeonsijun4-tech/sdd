import SwiftUI

@main
struct AppShelfApp: App {
    @StateObject private var model = ShelfModel()

    var body: some Scene {
        WindowGroup {
            Group {
                if model.pc == nil {
                    ConnectView()
                } else {
                    ShelfView()
                }
            }
            .environmentObject(model)
            .environmentObject(model.discovery)
            .tint(Theme.edge)
            .onAppear { model.discovery.start() }
        }
    }
}
