import AppIntents

struct AnalyzeTextIntent: AppIntent {
    static let title: LocalizedStringResource = "Analyze with Intellect"
    static let description = IntentDescription("Open Intellect with text from another shortcut or app.")
    static let openAppWhenRun = true

    @Parameter(title: "Text", inputConnectionBehavior: .connectToPreviousIntentResult)
    var text: String

    @Parameter(title: "Source URL")
    var sourceURL: URL?

    static var parameterSummary: some ParameterSummary {
        Summary("Analyze \(\.$text)")
    }

    func perform() async throws -> some IntentResult {
        await MainActor.run {
            IntelligenceStore().setPendingInput(PendingInput(text: text, sourceURL: sourceURL, createdAt: .now))
        }
        return .result()
    }
}

struct OpenSavedIntelligenceIntent: AppIntent {
    static let title: LocalizedStringResource = "Open saved intelligence"
    static let openAppWhenRun = true
    func perform() async throws -> some IntentResult { .result() }
}

struct IntellectShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: AnalyzeTextIntent(),
            phrases: ["Analyze this with \(.applicationName)", "What matters here with \(.applicationName)"],
            shortTitle: "Analyze text",
            systemImageName: "diamond"
        )
        AppShortcut(
            intent: OpenSavedIntelligenceIntent(),
            phrases: ["Open my signals in \(.applicationName)"],
            shortTitle: "Saved signals",
            systemImageName: "bookmark"
        )
    }
}
