import SwiftUI

struct AnalyzeView: View {
    @EnvironmentObject private var store: IntelligenceStore
    @Binding var draft: String
    @Binding var sourceURL: URL?
    @State private var results: [PersonalSignal] = []
    @State private var showProfile = false

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("SHARE FROM ANYWHERE").font(.caption2.bold()).tracking(1.5).foregroundStyle(.brown)
                    Text(results.isEmpty ? "What should you notice?" : "Here’s what affects you.")
                        .font(.system(size: 38, weight: .medium, design: .serif)).tracking(-1.2)
                    Text(results.isEmpty ? "Paste text or use Share → Intellect from another app." : "Evidence, personal connection, and possible impact stay separate.")
                        .foregroundStyle(.secondary)
                }

                if results.isEmpty {
                    VStack(spacing: 12) {
                        TextEditor(text: $draft)
                            .frame(minHeight: 210)
                            .padding(10)
                            .background(Color.secondary.opacity(0.06), in: RoundedRectangle(cornerRadius: 14))
                            .accessibilityLabel("Text to analyze")
                        Button(action: analyze) {
                            HStack { Text("Find my signal"); Spacer(); Image(systemName: "arrow.right") }
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.primary)
                        .disabled(draft.trimmingCharacters(in: .whitespacesAndNewlines).count < 20)
                        Text("Runs locally by default · no account or AI bill")
                            .font(.caption2).foregroundStyle(.secondary)
                    }
                    .padding()
                    .background(.background, in: RoundedRectangle(cornerRadius: 20))
                    .overlay(RoundedRectangle(cornerRadius: 20).stroke(Color.secondary.opacity(0.15)))
                } else {
                    ForEach(results) { signal in SignalCard(signal: signal) }
                    Button("Analyze something else") { results = []; draft = "" }
                        .frame(maxWidth: .infinity).padding(.top, 4)
                }
            }
            .padding()
        }
        .background(Color(uiColor: .systemGroupedBackground))
        .navigationTitle("Intellect")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(isPresented: $showProfile) { NavigationStack { ProfileView() } }
    }

    private func analyze() {
        guard !store.profile.onboardingText.isEmpty else { showProfile = true; return }
        results = LocalAnalyzer.analyze(text: draft, profile: store.profile, sourceURL: sourceURL)
    }
}

private struct SignalCard: View {
    @EnvironmentObject private var store: IntelligenceStore
    let signal: PersonalSignal

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            HStack { Text(signal.urgency.rawValue.uppercased()).font(.caption2.bold()).foregroundStyle(urgencyColor); Spacer(); Text("\(signal.score)/100").font(.caption2).foregroundStyle(.secondary) }
            Text(signal.title).font(.title3.bold())
            Text("“\(signal.sourceQuote)”").font(.callout).italic().padding().background(Color.secondary.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
            DetailRow(label: "WHY IT NOTICED THIS", text: signal.whyItMatters)
            DetailRow(label: "HOW THIS COULD AFFECT YOU", text: signal.potentialEffect, emphasized: true)
            DetailRow(label: "POSSIBLE NEXT STEP", text: signal.suggestedAction)
            Button(store.signals.contains(where: { $0.id == signal.id }) ? "Saved" : "Save signal") { store.save(signal) }
                .buttonStyle(.bordered).disabled(store.signals.contains(where: { $0.id == signal.id }))
        }
        .padding()
        .background(.background, in: RoundedRectangle(cornerRadius: 20))
        .overlay(RoundedRectangle(cornerRadius: 20).stroke(urgencyColor.opacity(0.35)))
    }

    private var urgencyColor: Color {
        switch signal.urgency { case .now: .red; case .soon: .orange; case .watch: .brown }
    }
}

private struct DetailRow: View {
    let label: String
    let text: String
    var emphasized = false
    var body: some View { VStack(alignment: .leading, spacing: 4) { Text(label).font(.caption2.bold()).tracking(1).foregroundStyle(.brown); Text(text).fontWeight(emphasized ? .semibold : .regular) }.frame(maxWidth: .infinity, alignment: .leading) }
}
