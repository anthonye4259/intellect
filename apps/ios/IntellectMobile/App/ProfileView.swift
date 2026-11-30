import SwiftUI

struct ProfileView: View {
    @EnvironmentObject private var store: IntelligenceStore
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""

    var body: some View {
        Form {
            Section("What matters to you") {
                TextEditor(text: $text).frame(minHeight: 160)
                Text("Describe what you do, care about, and are trying to accomplish.").font(.caption).foregroundStyle(.secondary)
            }
            Section {
                Button("Save profile") { store.saveProfile(text: text); dismiss() }.disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            } footer: {
                Text("Stored locally in the shared Intellect container. Nothing is monitored in the background.")
            }
        }
        .navigationTitle("You")
        .onAppear { text = store.profile.onboardingText }
    }
}
