import AppKit
import ApplicationServices
import Carbon.HIToolbox

private let productName = "Intellect"

private enum Palette {
    static let paper = NSColor(calibratedRed: 0.976, green: 0.965, blue: 0.941, alpha: 1)
    static let ink = NSColor(calibratedRed: 0.145, green: 0.125, blue: 0.105, alpha: 1)
    static let muted = NSColor(calibratedRed: 0.43, green: 0.39, blue: 0.35, alpha: 1)
    static let accent = NSColor(calibratedRed: 0.57, green: 0.38, blue: 0.20, alpha: 1)
    static let line = NSColor(calibratedWhite: 0.2, alpha: 0.11)
    static let card = NSColor(calibratedRed: 1, green: 0.995, blue: 0.98, alpha: 0.94)
    static let green = NSColor(calibratedRed: 0.29, green: 0.49, blue: 0.31, alpha: 1)
}

private extension NSView {
    func pinEdges(to other: NSView, inset: CGFloat = 0) {
        translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            leadingAnchor.constraint(equalTo: other.leadingAnchor, constant: inset),
            trailingAnchor.constraint(equalTo: other.trailingAnchor, constant: -inset),
            topAnchor.constraint(equalTo: other.topAnchor, constant: inset),
            bottomAnchor.constraint(equalTo: other.bottomAnchor, constant: -inset),
        ])
    }
}

private func label(_ text: String, size: CGFloat, weight: NSFont.Weight = .regular, color: NSColor = Palette.ink) -> NSTextField {
    let field = NSTextField(labelWithString: text)
    field.font = NSFont.systemFont(ofSize: size, weight: weight)
    field.textColor = color
    field.maximumNumberOfLines = 0
    field.lineBreakMode = .byWordWrapping
    return field
}

private func button(_ title: String, target: AnyObject, action: Selector, primary: Bool = false) -> NSButton {
    let control = NSButton(title: title, target: target, action: action)
    control.bezelStyle = .rounded
    control.font = NSFont.systemFont(ofSize: 12, weight: .semibold)
    control.controlSize = .large
    control.contentTintColor = primary ? .white : Palette.ink
    if primary {
        control.wantsLayer = true
        control.layer?.backgroundColor = Palette.ink.cgColor
        control.layer?.cornerRadius = 8
        control.isBordered = false
    }
    return control
}

private final class PaddedTextView: NSScrollView {
    let textView = NSTextView()

    init(placeholder: String, editable: Bool, minimumHeight: CGFloat) {
        super.init(frame: .zero)
        translatesAutoresizingMaskIntoConstraints = false
        drawsBackground = true
        backgroundColor = Palette.card
        borderType = .noBorder
        hasVerticalScroller = true
        wantsLayer = true
        layer?.cornerRadius = 10
        layer?.borderWidth = 1
        layer?.borderColor = Palette.line.cgColor

        textView.isEditable = editable
        textView.isSelectable = true
        textView.drawsBackground = false
        textView.font = NSFont.systemFont(ofSize: 13)
        textView.textColor = Palette.ink
        textView.textContainerInset = NSSize(width: 11, height: 10)
        textView.isRichText = false
        textView.isAutomaticQuoteSubstitutionEnabled = false
        textView.isAutomaticDashSubstitutionEnabled = false
        textView.setAccessibilityLabel(placeholder)
        documentView = textView
        heightAnchor.constraint(greaterThanOrEqualToConstant: minimumHeight).isActive = true
    }

    required init?(coder: NSCoder) { nil }
}

private struct LocalInsight {
    let quote: String
    let connection: String
    let potentialEffect: String
    let suggestedAction: String
    let urgency: String
    let score: Int
}

private enum LocalAnalyzer {
    private static let stopWords: Set<String> = [
        "about", "after", "again", "also", "and", "are", "because", "been", "before", "being", "between", "both", "but", "can", "could", "did", "does", "doing", "for", "from", "had", "has", "have", "here", "how", "into", "its", "just", "more", "most", "not", "now", "only", "other", "our", "out", "over", "same", "should", "some", "such", "than", "that", "the", "their", "them", "then", "there", "these", "they", "this", "those", "through", "too", "under", "very", "was", "were", "what", "when", "where", "which", "while", "who", "why", "will", "with", "would", "you", "your"
    ]

    private static func terms(_ value: String) -> Set<String> {
        Set(value.lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init).filter {
            $0.count > 2 && !stopWords.contains($0)
        })
    }

    private static func sentences(_ value: String) -> [String] {
        value
            .replacingOccurrences(of: "\n", with: " ")
            .split(whereSeparator: { ".!?;".contains($0) })
            .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { $0.count >= 24 }
    }

    static func analyze(text: String, profile: String) -> [LocalInsight] {
        let profileTerms = terms(profile)
        let opportunity = Set(["opportunity", "growth", "customer", "market", "launch", "funding", "hiring", "partner", "revenue", "innovation"])
        let risk = Set(["risk", "deadline", "requirement", "penalty", "decline", "warning", "security", "privacy", "cost", "loss"])

        return sentences(text).map { sentence in
            let sentenceTerms = terms(sentence)
            let overlap = sentenceTerms.intersection(profileTerms)
            let opportunityHits = sentenceTerms.intersection(opportunity)
            let riskHits = sentenceTerms.intersection(risk)
            let score = min(100, overlap.count * 18 + opportunityHits.count * 9 + riskHits.count * 11 + min(12, sentence.count / 45))
            let reason: String
            let effect: String
            let action: String
            if !overlap.isEmpty {
                reason = "Connects to your interests in \(overlap.sorted().prefix(3).joined(separator: ", "))."
            } else if !riskHits.isEmpty {
                reason = "May contain a risk, cost, or obligation worth checking."
            } else if !opportunityHits.isEmpty {
                reason = "May contain a practical opportunity worth exploring."
            } else {
                reason = "Potentially useful context based on the strongest language in the text."
            }
            if !riskHits.isEmpty {
                effect = "This could introduce a cost, deadline, or downside for a current decision. Verify the source before changing plans."
                action = "Compare this with your current plan and check the original evidence."
            } else if !opportunityHits.isEmpty {
                effect = "This could create an option, useful contact, or small experiment connected to your priorities."
                action = "Save it and identify the smallest useful follow-up."
            } else {
                effect = "This may change an assumption or add context to a current priority."
                action = "Keep it only if it changes a decision or next step."
            }
            let urgency = sentence.range(of: #"\b(today|tonight|now|urgent|deadline|expires?)\b"#, options: [.regularExpression, .caseInsensitive]) != nil
                ? "NOW"
                : (!opportunityHits.isEmpty || sentence.range(of: #"\b(soon|this week|launch|announc|change|update)\w*\b"#, options: [.regularExpression, .caseInsensitive]) != nil ? "SOON" : "WATCH")
            return LocalInsight(quote: sentence, connection: reason, potentialEffect: effect, suggestedAction: action, urgency: urgency, score: score)
        }
        .filter { $0.score >= 18 }
        .sorted { $0.score > $1.score }
        .prefix(3)
        .map { $0 }
    }
}

private struct SelectedTextSnapshot {
    let text: String
    let bounds: CGRect?
}

private enum SelectionReader {
    static var isTrusted: Bool { AXIsProcessTrusted() }

    @discardableResult
    static func requestPermission() -> Bool {
        let options = [kAXTrustedCheckOptionPrompt.takeUnretainedValue() as String: true] as CFDictionary
        return AXIsProcessTrustedWithOptions(options)
    }

    static func currentSelection() -> SelectedTextSnapshot? {
        guard isTrusted else { return nil }
        let system = AXUIElementCreateSystemWide()
        var focusedValue: CFTypeRef?
        guard AXUIElementCopyAttributeValue(system, kAXFocusedUIElementAttribute as CFString, &focusedValue) == .success,
              let focusedValue,
              CFGetTypeID(focusedValue) == AXUIElementGetTypeID() else { return nil }
        let focused = unsafeBitCast(focusedValue, to: AXUIElement.self)

        var textValue: CFTypeRef?
        guard AXUIElementCopyAttributeValue(focused, kAXSelectedTextAttribute as CFString, &textValue) == .success,
              let text = textValue as? String,
              !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else { return nil }

        var selectedRange: CFTypeRef?
        var boundsValue: CFTypeRef?
        var bounds: CGRect?
        if AXUIElementCopyAttributeValue(focused, kAXSelectedTextRangeAttribute as CFString, &selectedRange) == .success,
           let selectedRange,
           AXUIElementCopyParameterizedAttributeValue(focused, kAXBoundsForRangeParameterizedAttribute as CFString, selectedRange, &boundsValue) == .success,
           let boundsValue,
           CFGetTypeID(boundsValue) == AXValueGetTypeID() {
            var rectangle = CGRect.zero
            if AXValueGetValue(unsafeBitCast(boundsValue, to: AXValue.self), .cgRect, &rectangle) { bounds = rectangle }
        }
        return SelectedTextSnapshot(text: text, bounds: bounds)
    }
}

private final class SelectionOverlay {
    private var panel: NSPanel?
    private var hideWorkItem: DispatchWorkItem?

    func show(around accessibilityBounds: CGRect?) {
        guard let accessibilityBounds, accessibilityBounds.width > 0, accessibilityBounds.height > 0 else { return }
        hideWorkItem?.cancel()
        panel?.orderOut(nil)

        let desktopTop = NSScreen.screens.map { $0.frame.maxY }.max() ?? NSScreen.main?.frame.height ?? 0
        let frame = NSRect(
            x: accessibilityBounds.minX - 4,
            y: desktopTop - accessibilityBounds.maxY - 4,
            width: accessibilityBounds.width + 8,
            height: accessibilityBounds.height + 8
        )
        let overlay = NSPanel(contentRect: frame, styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: false)
        overlay.backgroundColor = .clear
        overlay.isOpaque = false
        overlay.hasShadow = false
        overlay.level = .floating
        overlay.ignoresMouseEvents = true
        overlay.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        let view = NSView(frame: NSRect(origin: .zero, size: frame.size))
        view.wantsLayer = true
        view.layer?.cornerRadius = 5
        view.layer?.borderWidth = 2
        view.layer?.borderColor = Palette.accent.withAlphaComponent(0.9).cgColor
        view.layer?.backgroundColor = Palette.accent.withAlphaComponent(0.08).cgColor
        overlay.contentView = view
        overlay.orderFrontRegardless()
        panel = overlay

        let work = DispatchWorkItem { [weak self] in self?.panel?.orderOut(nil) }
        hideWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5, execute: work)
    }
}

private final class IntelligenceViewController: NSViewController, NSTextFieldDelegate {
    private let profileKey = "intellect.profile.v1"
    private let profileField = NSTextField()
    private let source = PaddedTextView(placeholder: "Text to analyze", editable: true, minimumHeight: 130)
    private let result = PaddedTextView(placeholder: "Personalized result", editable: false, minimumHeight: 180)
    private let questionField = NSTextField()
    private let modelStatus = label("", size: 9, weight: .semibold, color: Palette.muted)
    private let status = label("READY · EVERYTHING STAYS ON THIS MAC", size: 9, weight: .bold, color: Palette.green)
    private let titleLabel = label("Your intelligence desk.", size: 30, weight: .medium)
    private let subtitle = label("Bring in text from any app, understand it, then ask what it means for you.", size: 13, color: Palette.muted)
    private var chatHistory: [DesktopChatTurn] = []
    private var conversationSource = ""
    private var isRequesting = false
    private var providerPopup: NSPopUpButton?
    private var providerModelField: NSTextField?
    private var providerURLField: NSTextField?
    private var providerKeyField: NSSecureTextField?
    private var providerNote: NSTextField?
    private var providerAccessButton: NSButton?
    var requestClose: (() -> Void)?
    var requestSelection: (() -> Void)?

    override func loadView() {
        let root = NSView()
        root.wantsLayer = true
        root.layer?.backgroundColor = Palette.paper.cgColor
        view = root

        let content = NSStackView()
        content.orientation = .vertical
        content.alignment = .leading
        content.spacing = 14
        root.addSubview(content)
        content.translatesAutoresizingMaskIntoConstraints = false
        NSLayoutConstraint.activate([
            content.leadingAnchor.constraint(equalTo: root.leadingAnchor, constant: 28),
            content.trailingAnchor.constraint(equalTo: root.trailingAnchor, constant: -28),
            content.topAnchor.constraint(equalTo: root.topAnchor, constant: 25),
            content.bottomAnchor.constraint(lessThanOrEqualTo: root.bottomAnchor, constant: -24),
        ])

        let brandRow = NSStackView()
        brandRow.orientation = .horizontal
        brandRow.alignment = .centerY
        brandRow.spacing = 9
        let mark = label("◆", size: 18, weight: .medium, color: Palette.accent)
        let brand = label("INTELLECT", size: 11, weight: .bold)
        let spacer = NSView()
        status.alignment = .right
        brandRow.addArrangedSubview(mark)
        brandRow.addArrangedSubview(brand)
        brandRow.addArrangedSubview(spacer)
        brandRow.addArrangedSubview(status)
        content.addArrangedSubview(brandRow)

        let heading = NSStackView()
        heading.orientation = .vertical
        heading.alignment = .leading
        heading.spacing = 4
        heading.addArrangedSubview(titleLabel)
        heading.addArrangedSubview(subtitle)
        content.addArrangedSubview(heading)

        let profileLabel = label("WHAT MATTERS TO YOU", size: 9, weight: .bold, color: Palette.accent)
        content.addArrangedSubview(profileLabel)
        profileField.placeholderString = "e.g. I’m studying biology, following new research, and working on a project about…"
        profileField.font = NSFont.systemFont(ofSize: 12)
        profileField.isBordered = true
        profileField.isBezeled = true
        profileField.bezelStyle = .roundedBezel
        profileField.delegate = self
        profileField.stringValue = UserDefaults.standard.string(forKey: profileKey) ?? ""
        content.addArrangedSubview(profileField)

        let inputHeader = NSStackView()
        inputHeader.orientation = .horizontal
        inputHeader.alignment = .centerY
        inputHeader.addArrangedSubview(label("TEXT", size: 9, weight: .bold, color: Palette.accent))
        inputHeader.addArrangedSubview(NSView())
        let paste = NSButton(title: "Paste clipboard", target: self, action: #selector(pasteClipboard))
        paste.isBordered = false
        paste.font = NSFont.systemFont(ofSize: 10, weight: .medium)
        paste.contentTintColor = Palette.accent
        inputHeader.addArrangedSubview(paste)
        let selection = NSButton(title: "Use selection", target: self, action: #selector(useSelection))
        selection.isBordered = false
        selection.font = NSFont.systemFont(ofSize: 10, weight: .medium)
        selection.contentTintColor = Palette.accent
        inputHeader.addArrangedSubview(selection)
        content.addArrangedSubview(inputHeader)
        content.addArrangedSubview(source)

        let actionRow = NSStackView()
        actionRow.orientation = .horizontal
        actionRow.spacing = 8
        let analyze = button("Analyze locally", target: self, action: #selector(analyzeText), primary: true)
        let clear = button("Clear", target: self, action: #selector(clearText))
        actionRow.addArrangedSubview(analyze)
        actionRow.addArrangedSubview(clear)
        actionRow.addArrangedSubview(NSView())
        content.addArrangedSubview(actionRow)

        let conversationHeader = NSStackView()
        conversationHeader.orientation = .horizontal
        conversationHeader.alignment = .centerY
        conversationHeader.spacing = 8
        conversationHeader.addArrangedSubview(label("AI PRODUCTIVITY", size: 9, weight: .bold, color: Palette.accent))
        conversationHeader.addArrangedSubview(NSView())
        conversationHeader.addArrangedSubview(modelStatus)
        let modelSettings = NSButton(title: "Model settings", target: self, action: #selector(showModelSettings))
        modelSettings.isBordered = false
        modelSettings.font = NSFont.systemFont(ofSize: 10, weight: .medium)
        modelSettings.contentTintColor = Palette.accent
        conversationHeader.addArrangedSubview(modelSettings)
        content.addArrangedSubview(conversationHeader)

        let quickQuestions = NSStackView()
        quickQuestions.orientation = .horizontal
        quickQuestions.spacing = 7
        quickQuestions.addArrangedSubview(button("Explain simply", target: self, action: #selector(explainSimply)))
        quickQuestions.addArrangedSubview(button("Why it matters", target: self, action: #selector(explainImportance)))
        quickQuestions.addArrangedSubview(button("Effect on me", target: self, action: #selector(explainEffect)))
        quickQuestions.addArrangedSubview(NSView())
        content.addArrangedSubview(quickQuestions)

        let questionRow = NSStackView()
        questionRow.orientation = .horizontal
        questionRow.alignment = .centerY
        questionRow.spacing = 8
        questionField.placeholderString = "Ask anything about this text…"
        questionField.font = NSFont.systemFont(ofSize: 12)
        questionField.bezelStyle = .roundedBezel
        questionField.target = self
        questionField.action = #selector(askQuestion)
        questionRow.addArrangedSubview(questionField)
        questionRow.addArrangedSubview(button("Ask", target: self, action: #selector(askQuestion), primary: true))
        content.addArrangedSubview(questionRow)

        content.addArrangedSubview(result)

        let footer = NSStackView()
        footer.orientation = .horizontal
        footer.alignment = .centerY
        footer.spacing = 8
        let privacy = label("Local by default · Your model, your key", size: 10, color: Palette.muted)
        let browser = NSButton(title: "Add browser eyes ↗", target: self, action: #selector(openBrowserCompanion))
        browser.isBordered = false
        browser.font = NSFont.systemFont(ofSize: 10, weight: .medium)
        browser.contentTintColor = Palette.accent
        let copy = NSButton(title: "Copy result", target: self, action: #selector(copyResult))
        copy.isBordered = false
        copy.font = NSFont.systemFont(ofSize: 10, weight: .medium)
        copy.contentTintColor = Palette.accent
        footer.addArrangedSubview(privacy)
        footer.addArrangedSubview(NSView())
        footer.addArrangedSubview(browser)
        footer.addArrangedSubview(copy)
        content.addArrangedSubview(footer)

        [brandRow, heading, profileLabel, profileField, inputHeader, source, actionRow, conversationHeader, quickQuestions, questionRow, result, footer].forEach {
            $0.translatesAutoresizingMaskIntoConstraints = false
            $0.widthAnchor.constraint(equalTo: content.widthAnchor).isActive = true
        }

        result.textView.string = "Analyze locally with no model, or connect Gemini Free, OpenRouter Free, or Ollama and ask questions in plain language. Verified source quotes appear with every grounded answer."
        refreshModelStatus()
    }

    func controlTextDidEndEditing(_ obj: Notification) {
        UserDefaults.standard.set(profileField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines), forKey: profileKey)
    }

    @objc func pasteClipboard() {
        guard let value = NSPasteboard.general.string(forType: .string), !value.isEmpty else {
            status.stringValue = "CLIPBOARD IS EMPTY"
            status.textColor = Palette.accent
            return
        }
        source.textView.string = value
        analyzeText()
    }

    @objc private func useSelection() {
        requestSelection?()
    }

    func analyze(snapshot: SelectedTextSnapshot) {
        source.textView.string = snapshot.text
        analyzeText()
    }

    func receive(browserContext: BrowserBridgeContext) {
        let incoming = browserContext.text.trimmingCharacters(in: .whitespacesAndNewlines)
        guard incoming.count >= 24 else { return }
        source.textView.string = incoming
        chatHistory = []
        conversationSource = ""
        titleLabel.stringValue = browserContext.title.isEmpty
            ? "Chrome signal received."
            : "Chrome · \(String(browserContext.title.prefix(42)))"
        analyzeText()
        status.stringValue = "CHROME TAB RECEIVED · ANALYZED LOCALLY"
        status.textColor = Palette.green
    }

    @objc private func analyzeText() {
        let text = source.textView.string.trimmingCharacters(in: .whitespacesAndNewlines)
        let profile = profileField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !profile.isEmpty else {
            result.textView.string = "Start with one sentence about your work, interests, or current goals. This profile stays on your Mac."
            status.stringValue = "ADD YOUR PROFILE"
            status.textColor = Palette.accent
            view.window?.makeFirstResponder(profileField)
            return
        }
        guard text.count >= 24 else {
            result.textView.string = "Copy or paste a little more text, then try again."
            status.stringValue = "MORE TEXT NEEDED"
            status.textColor = Palette.accent
            return
        }

        UserDefaults.standard.set(profile, forKey: profileKey)
        let insights = LocalAnalyzer.analyze(text: String(text.prefix(40_000)), profile: profile)
        if insights.isEmpty {
            result.textView.string = "Quiet result\n\nNothing in this text appears important enough to interrupt you based on your current profile."
            titleLabel.stringValue = "Nothing urgent here."
        } else {
            result.textView.string = insights.enumerated().map { index, insight in
                "\(index + 1). \(insight.urgency) · \(insight.connection)\n“\(insight.quote)”\n\nHOW THIS COULD AFFECT YOU\n\(insight.potentialEffect)\n\nPOSSIBLE NEXT STEP\n\(insight.suggestedAction)"
            }.joined(separator: "\n\n")
            titleLabel.stringValue = insights.count == 1 ? "One thing matters." : "Here’s what matters."
        }
        status.stringValue = "ANALYZED LOCALLY"
        status.textColor = Palette.green
    }

    @objc private func explainSimply() {
        runQuestion("Explain this simply. Define any jargon and tell me the main point.")
    }

    @objc private func explainImportance() {
        runQuestion("Why does this matter to me based only on what you actually know about my profile?")
    }

    @objc private func explainEffect() {
        runQuestion("How could this affect me, and what is the smallest useful next step?")
    }

    @objc private func askQuestion() {
        runQuestion(questionField.stringValue)
    }

    private func runQuestion(_ rawQuestion: String) {
        guard !isRequesting else { return }
        let question = rawQuestion.trimmingCharacters(in: .whitespacesAndNewlines)
        let text = source.textView.string.trimmingCharacters(in: .whitespacesAndNewlines)
        let profile = profileField.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !profile.isEmpty else {
            result.textView.string = "Start with one sentence about what matters to you, then ask again."
            view.window?.makeFirstResponder(profileField)
            return
        }
        guard text.count >= 24 else {
            result.textView.string = "Paste or select the source text you want to discuss first."
            return
        }
        guard !question.isEmpty else {
            view.window?.makeFirstResponder(questionField)
            return
        }
        let settings = DesktopModelSettings.load()
        if settings.provider.needsAPIKey && DesktopKeychain.value(for: settings.provider)?.isEmpty != false {
            showModelSettings()
            return
        }

        if conversationSource != text {
            chatHistory = []
            conversationSource = text
        }
        UserDefaults.standard.set(profile, forKey: profileKey)
        questionField.stringValue = ""
        questionField.isEnabled = false
        isRequesting = true
        status.stringValue = "READING · \(settings.provider.displayName.uppercased())"
        status.textColor = Palette.accent
        result.textView.string = "Reading the source and connecting it to your confirmed profile…"
        let previousHistory = chatHistory
        DesktopModelClient(settings: settings).answer(
            question: question,
            source: text,
            profile: profile,
            history: previousHistory
        ) { [weak self] response in
            DispatchQueue.main.async {
                guard let self else { return }
                self.questionField.isEnabled = true
                self.isRequesting = false
                switch response {
                case .success(let answer):
                    self.chatHistory.append(DesktopChatTurn(role: "user", content: question))
                    self.chatHistory.append(DesktopChatTurn(role: "assistant", content: answer.answer))
                    self.chatHistory = Array(self.chatHistory.suffix(8))
                    self.render(answer: answer, question: question)
                    self.status.stringValue = "GROUNDED · \(settings.provider.displayName.uppercased())"
                    self.status.textColor = Palette.green
                    self.titleLabel.stringValue = "Here’s the simple version."
                case .failure(let error):
                    self.result.textView.string = "The model could not answer.\n\n\(error.localizedDescription)\n\nYour local analysis still works without a model."
                    self.status.stringValue = "MODEL NEEDS ATTENTION"
                    self.status.textColor = Palette.accent
                }
            }
        }
    }

    private func render(answer: DesktopChatAnswer, question: String) {
        var sections = ["YOU\n\(question)", "INTELLECT\n\(answer.answer)"]
        if !answer.citations.isEmpty {
            sections.append("VERIFIED SOURCE\n" + answer.citations.map { "“\($0.quote)”" }.joined(separator: "\n\n"))
        }
        if !answer.suggestedQuestions.isEmpty {
            sections.append("USEFUL FOLLOW-UPS\n" + answer.suggestedQuestions.map { "• \($0)" }.joined(separator: "\n"))
        }
        var metadata = answer.provider
        if answer.redactionCount > 0 { metadata += " · \(answer.redactionCount) sensitive item(s) redacted" }
        if let warning = answer.warning { metadata += "\n\(warning)" }
        sections.append(metadata)
        result.textView.string = sections.joined(separator: "\n\n")
    }

    private func refreshModelStatus() {
        let settings = DesktopModelSettings.load()
        let configured = settings.provider == .ollama || !(DesktopKeychain.value(for: settings.provider) ?? "").isEmpty
        modelStatus.stringValue = configured ? settings.provider.displayName.uppercased() : "CONNECT A FREE MODEL"
        modelStatus.textColor = configured ? Palette.green : Palette.muted
    }

    @objc private func showModelSettings() {
        let current = DesktopModelSettings.load()
        let popup = NSPopUpButton()
        popup.addItems(withTitles: DesktopProvider.allCases.map(\.displayName))
        popup.selectItem(at: DesktopProvider.allCases.firstIndex(of: current.provider) ?? 0)
        popup.target = self
        popup.action = #selector(providerChoiceChanged)

        let model = NSTextField(string: current.model)
        model.placeholderString = "Model"
        let baseURL = NSTextField(string: current.baseURL)
        baseURL.placeholderString = "Provider URL"
        let key = NSSecureTextField()
        key.placeholderString = DesktopKeychain.value(for: current.provider) == nil ? "Paste your API key" : "Key already saved — leave blank to keep it"
        let note = label(current.provider.privacyNote, size: 10, color: Palette.muted)
        let getAccess = NSButton(title: current.provider == .ollama ? "Download Ollama ↗" : "Get a free key ↗", target: self, action: #selector(openProviderAccess))
        getAccess.isBordered = false
        getAccess.contentTintColor = Palette.accent

        providerPopup = popup
        providerModelField = model
        providerURLField = baseURL
        providerKeyField = key
        providerNote = note
        providerAccessButton = getAccess

        let stack = NSStackView(views: [
            label("MODEL PROVIDER", size: 9, weight: .bold, color: Palette.accent), popup,
            label("MODEL", size: 9, weight: .bold, color: Palette.accent), model,
            label("BASE URL", size: 9, weight: .bold, color: Palette.accent), baseURL,
            label("API KEY · SAVED IN MACOS KEYCHAIN", size: 9, weight: .bold, color: Palette.accent), key,
            note, getAccess,
        ])
        stack.orientation = .vertical
        stack.alignment = .leading
        stack.spacing = 7
        stack.frame = NSRect(x: 0, y: 0, width: 430, height: 255)
        [popup, model, baseURL, key, note, getAccess].forEach {
            $0.translatesAutoresizingMaskIntoConstraints = false
            $0.widthAnchor.constraint(equalTo: stack.widthAnchor).isActive = true
        }

        let alert = NSAlert()
        alert.messageText = "Connect your own free model"
        alert.informativeText = "Intellect never bundles a shared paid key. Your choice applies only to questions you explicitly ask."
        alert.accessoryView = stack
        alert.addButton(withTitle: "Save model")
        alert.addButton(withTitle: "Cancel")
        if alert.runModal() == .alertFirstButtonReturn,
           let provider = selectedProvider() {
            let settings = DesktopModelSettings(
                provider: provider,
                model: model.stringValue.trimmingCharacters(in: .whitespacesAndNewlines),
                baseURL: baseURL.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
            )
            guard !settings.model.isEmpty, !settings.baseURL.isEmpty else {
                result.textView.string = "Add both a model name and provider URL."
                clearProviderEditor()
                return
            }
            do {
                let keyValue = key.stringValue.trimmingCharacters(in: .whitespacesAndNewlines)
                if provider.needsAPIKey && !keyValue.isEmpty {
                    try DesktopKeychain.save(keyValue, for: provider)
                }
                settings.save()
                refreshModelStatus()
                status.stringValue = "MODEL SETTINGS SAVED"
                status.textColor = Palette.green
            } catch {
                result.textView.string = error.localizedDescription
            }
        }
        clearProviderEditor()
    }

    private func selectedProvider() -> DesktopProvider? {
        guard let index = providerPopup?.indexOfSelectedItem,
              DesktopProvider.allCases.indices.contains(index) else { return nil }
        return DesktopProvider.allCases[index]
    }

    @objc private func providerChoiceChanged() {
        guard let provider = selectedProvider() else { return }
        let recommended = DesktopModelSettings.recommended(for: provider)
        providerModelField?.stringValue = recommended.model
        providerURLField?.stringValue = recommended.baseURL
        providerKeyField?.stringValue = ""
        providerKeyField?.placeholderString = DesktopKeychain.value(for: provider) == nil
            ? (provider.needsAPIKey ? "Paste your API key" : "No API key needed")
            : "Key already saved — leave blank to keep it"
        providerNote?.stringValue = provider.privacyNote
        providerAccessButton?.title = provider == .ollama ? "Download Ollama ↗" : "Get a free key ↗"
    }

    @objc private func openProviderAccess() {
        guard let provider = selectedProvider(), let url = provider.keyURL else { return }
        NSWorkspace.shared.open(url)
    }

    private func clearProviderEditor() {
        providerPopup = nil
        providerModelField = nil
        providerURLField = nil
        providerKeyField = nil
        providerNote = nil
        providerAccessButton = nil
    }

    @objc private func openBrowserCompanion() {
        if let url = URL(string: "https://github.com/anthonye4259/intellect/releases/latest") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func clearText() {
        source.textView.string = ""
        questionField.stringValue = ""
        chatHistory = []
        conversationSource = ""
        result.textView.string = "Ready when something matters."
        titleLabel.stringValue = "Your intelligence desk."
    }

    @objc private func copyResult() {
        NSPasteboard.general.clearContents()
        NSPasteboard.general.setString(result.textView.string, forType: .string)
        status.stringValue = "RESULT COPIED"
        status.textColor = Palette.green
    }
}

private final class AppDelegate: NSObject, NSApplicationDelegate {
    private var statusItem: NSStatusItem!
    private var panel: NSPanel!
    private var controller: IntelligenceViewController!
    private var hotKeyRef: EventHotKeyRef?
    private var hotKeyHandler: EventHandlerRef?
    private var bridge: LocalBridgeServer!
    private let selectionOverlay = SelectionOverlay()

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)
        buildPanel()
        buildStatusMenu()
        registerHotKey()
        bridge = LocalBridgeServer(onContext: { [weak self] context in
            self?.showPanel()
            self?.controller.receive(browserContext: context)
        }, onNote: { [weak self] note in
            self?.confirmAppleNotesSave(note)
        })
        bridge.start()

        if !UserDefaults.standard.bool(forKey: "intellect.hasLaunched") {
            UserDefaults.standard.set(true, forKey: "intellect.hasLaunched")
            showPanel()
        }
    }

    private func buildPanel() {
        controller = IntelligenceViewController()
        controller.requestSelection = { [weak self] in self?.analyzeSelection() }
        panel = NSPanel(
            contentRect: NSRect(x: 0, y: 0, width: 570, height: 710),
            styleMask: [.titled, .closable, .fullSizeContentView],
            backing: .buffered,
            defer: false
        )
        panel.title = productName
        panel.titleVisibility = .hidden
        panel.titlebarAppearsTransparent = true
        panel.isMovableByWindowBackground = true
        panel.level = .floating
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        panel.contentViewController = controller
        panel.center()
    }

    private func buildStatusMenu() {
        statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.squareLength)
        if let itemButton = statusItem.button {
            itemButton.title = "◆"
            itemButton.font = NSFont.systemFont(ofSize: 13, weight: .semibold)
            itemButton.toolTip = "Intellect — AI productivity"
        }
        let menu = NSMenu()
        menu.addItem(NSMenuItem(title: "Open Intellect", action: #selector(showPanel), keyEquivalent: ""))
        let analyze = NSMenuItem(title: "Analyze Selection or Clipboard", action: #selector(analyzeCurrentContext), keyEquivalent: "i")
        analyze.keyEquivalentModifierMask = [.command, .shift]
        menu.addItem(analyze)
        menu.addItem(NSMenuItem(title: "Enable Selected Text…", action: #selector(enableSelectedText), keyEquivalent: ""))
        menu.addItem(.separator())
        let launch = NSMenuItem(title: "Launch at Login…", action: #selector(showLoginHelp), keyEquivalent: "")
        menu.addItem(launch)
        menu.addItem(.separator())
        menu.addItem(NSMenuItem(title: "Quit Intellect", action: #selector(quit), keyEquivalent: "q"))
        menu.items.forEach { $0.target = self }
        statusItem.menu = menu
    }

    private func registerHotKey() {
        var spec = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        let opaqueSelf = UnsafeMutableRawPointer(Unmanaged.passUnretained(self).toOpaque())
        InstallEventHandler(GetApplicationEventTarget(), { _, _, userData in
            guard let userData else { return OSStatus(eventNotHandledErr) }
            let delegate = Unmanaged<AppDelegate>.fromOpaque(userData).takeUnretainedValue()
            DispatchQueue.main.async { delegate.analyzeCurrentContext() }
            return noErr
        }, 1, &spec, opaqueSelf, &hotKeyHandler)

        let byte1 = UInt32(73) << 24 // I
        let byte2 = UInt32(78) << 16 // N
        let byte3 = UInt32(84) << 8  // T
        let byte4 = UInt32(76)       // L
        let signature = OSType(byte1 | byte2 | byte3 | byte4)
        let keyID = EventHotKeyID(signature: signature, id: 1)
        RegisterEventHotKey(UInt32(kVK_ANSI_I), UInt32(cmdKey | shiftKey), keyID, GetApplicationEventTarget(), 0, &hotKeyRef)
    }

    @objc private func showPanel() {
        NSApp.activate(ignoringOtherApps: true)
        panel.makeKeyAndOrderFront(nil)
    }

    private func confirmAppleNotesSave(_ note: AppleNotesBridgeNote) {
        let alert = NSAlert()
        alert.messageText = "Save this note to Apple Notes?"
        alert.informativeText = "Intellect will create a note in the default Apple Notes account. Nothing is saved until you confirm."
        alert.addButton(withTitle: "Save to Apple Notes")
        alert.addButton(withTitle: "Cancel")
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        var body = note.content
        if let sourceUrl = note.sourceUrl, !sourceUrl.isEmpty {
            body += "\n\nSource: \(sourceUrl)"
        }
        let scriptTitle = appleScriptLiteral(note.title)
        let scriptBody = appleScriptLiteral(body)
        let script = """
        tell application \"Notes\"
            make new note with properties {name:\"\(scriptTitle)\", body:\"\(scriptBody)\"}
        end tell
        """
        var error: NSDictionary?
        _ = NSAppleScript(source: script)?.executeAndReturnError(&error)
        if let error {
            let failure = NSAlert()
            failure.messageText = "Apple Notes could not save the note"
            failure.informativeText = (error[NSAppleScript.errorMessage] as? String) ?? "Allow Intellect to control Notes in System Settings, then try again."
            failure.runModal()
        } else {
            statusItem.button?.toolTip = "Intellect — note saved to Apple Notes"
        }
    }

    private func appleScriptLiteral(_ value: String) -> String {
        value
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "\"", with: "\\\"")
            .replacingOccurrences(of: "\r", with: "")
            .replacingOccurrences(of: "\n", with: "\\n")
    }

    @objc private func analyzeClipboard() {
        showPanel()
        controller.pasteClipboard()
    }

    @objc private func analyzeCurrentContext() {
        if SelectionReader.isTrusted, let selection = SelectionReader.currentSelection() {
            showPanel()
            controller.analyze(snapshot: selection)
            selectionOverlay.show(around: selection.bounds)
        } else {
            analyzeClipboard()
        }
    }

    private func analyzeSelection() {
        if !SelectionReader.isTrusted {
            enableSelectedText()
            return
        }
        guard let selection = SelectionReader.currentSelection() else {
            let alert = NSAlert()
            alert.messageText = "No selected text found"
            alert.informativeText = "Select text in another app, then press ⌘⇧I. Intellect reads only that selection when you ask."
            alert.runModal()
            return
        }
        showPanel()
        controller.analyze(snapshot: selection)
        selectionOverlay.show(around: selection.bounds)
    }

    @objc private func enableSelectedText() {
        if SelectionReader.requestPermission() {
            analyzeSelection()
            return
        }
        let alert = NSAlert()
        alert.messageText = "Allow selected-text access once"
        alert.informativeText = "In System Preferences → Security & Privacy → Privacy → Accessibility, enable Intellect. It reads only your current selection after you press the shortcut; it never watches continuously. Clipboard analysis remains available without this permission."
        alert.addButton(withTitle: "Open Privacy Settings")
        alert.addButton(withTitle: "Not now")
        if alert.runModal() == .alertFirstButtonReturn,
           let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func showLoginHelp() {
        let alert = NSAlert()
        alert.messageText = "Launch Intellect at login"
        alert.informativeText = "Open System Preferences → Users & Groups → Login Items, then add Intellect. The app remains usable without this setting."
        alert.addButton(withTitle: "Open System Preferences")
        alert.addButton(withTitle: "Not now")
        if alert.runModal() == .alertFirstButtonReturn,
           let url = URL(string: "x-apple.systempreferences:com.apple.preference.users?LoginItems") {
            NSWorkspace.shared.open(url)
        }
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }

    func applicationWillTerminate(_ notification: Notification) {
        bridge?.stop()
        if let hotKeyRef { UnregisterEventHotKey(hotKeyRef) }
        if let hotKeyHandler { RemoveEventHandler(hotKeyHandler) }
    }
}

private let application = NSApplication.shared
private let applicationDelegate = AppDelegate()
application.delegate = applicationDelegate
application.run()
