import SwiftUI

@main
struct IntellectApp: App {
    @StateObject private var store = IntelligenceStore()

    var body: some Scene {
        WindowGroup {
            AppRootView()
                .environmentObject(store)
                .onOpenURL { url in
                    guard url.scheme == "intellect" else { return }
                    if let input = store.consumePendingInput() { store.pendingInput = input }
                }
        }
    }
}
