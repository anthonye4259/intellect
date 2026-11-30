import SwiftUI

private enum AppTab: Hashable {
    case analyze
    case saved
    case profile
}

struct AppRootView: View {
    @EnvironmentObject private var store: IntelligenceStore
    @Environment(\.scenePhase) private var scenePhase
    @State private var selectedTab: AppTab = .analyze
    @State private var draft = ""
    @State private var sourceURL: URL?

    var body: some View {
        TabView(selection: $selectedTab) {
            NavigationStack {
                AnalyzeView(draft: $draft, sourceURL: $sourceURL)
            }
            .tabItem { Label("Analyze", systemImage: "diamond") }
            .tag(AppTab.analyze)

            NavigationStack {
                SavedSignalsView()
            }
            .tabItem { Label("Saved", systemImage: "bookmark") }
            .tag(AppTab.saved)

            NavigationStack {
                ProfileView()
            }
            .tabItem { Label("You", systemImage: "person.crop.circle") }
            .tag(AppTab.profile)
        }
        .tint(Color.brown)
        .onChange(of: scenePhase) { phase in
            guard phase == .active else { return }
            acceptPendingInput()
        }
        .onAppear { acceptPendingInput() }
    }

    private func acceptPendingInput() {
        guard let input = store.pendingInput ?? store.consumePendingInput() else { return }
        draft = input.text
        sourceURL = input.sourceURL
        store.pendingInput = nil
        selectedTab = .analyze
    }
}

private struct PreviewRoot: View {
    var body: some View { AppRootView().environmentObject(IntelligenceStore(defaults: .standard)) }
}

struct AppRootView_Previews: PreviewProvider {
    static var previews: some View { PreviewRoot() }
}
