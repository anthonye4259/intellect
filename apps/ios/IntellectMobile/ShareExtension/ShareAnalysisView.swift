import SwiftUI
import UniformTypeIdentifiers
import Vision

@MainActor
private final class ShareAnalysisModel: ObservableObject {
    enum State { case loading, needsProfile, quiet, results([PersonalSignal]), failed(String) }
    @Published var state: State = .loading
    private let store = IntelligenceStore()

    func load(context: NSExtensionContext?) async {
        guard !store.profile.onboardingText.isEmpty else { state = .needsProfile; return }
        do {
            let input = try await SharedInputLoader.load(context: context)
            guard input.text.count >= 20 else { state = .failed("No readable text was found in what you shared."); return }
            let results = LocalAnalyzer.analyze(text: input.text, profile: store.profile, sourceURL: input.url)
            state = results.isEmpty ? .quiet : .results(results)
        } catch {
            state = .failed(error.localizedDescription)
        }
    }

    func save(_ signal: PersonalSignal) { store.save(signal) }
}

struct ShareAnalysisView: View {
    let extensionContext: NSExtensionContext?
    @StateObject private var model = ShareAnalysisModel()

    var body: some View {
        NavigationStack {
            VStack(spacing: 0) {
                HStack {
                    Text("Intellect").font(.headline)
                    Spacer()
                    Button("Done") { extensionContext?.completeRequest(returningItems: nil) }
                }
                .padding()

                Divider()

                Group {
                    switch model.state {
                    case .loading: ProgressView("Reading what you shared…")
                    case .needsProfile: ContentUnavailableView("Set up your profile first", systemImage: "person.crop.circle.badge.exclamationmark", description: Text("Open Intellect once and add what matters to you."))
                    case .quiet: ContentUnavailableView("Nothing needs you here", systemImage: "checkmark.circle", description: Text("The shared content did not strongly connect to your profile."))
                    case .failed(let message): ContentUnavailableView("Couldn’t analyze", systemImage: "exclamationmark.triangle", description: Text(message))
                    case .results(let signals): List(signals) { signal in
                        VStack(alignment: .leading, spacing: 8) {
                            Text(signal.urgency.rawValue.uppercased()).font(.caption2.bold()).foregroundStyle(.brown)
                            Text(signal.title).font(.headline)
                            Text("“\(signal.sourceQuote)”").font(.caption).italic().foregroundStyle(.secondary)
                            Text("How this could affect you").font(.caption2.bold()).foregroundStyle(.brown)
                            Text(signal.potentialEffect).font(.subheadline)
                            Button("Save signal") { model.save(signal) }
                        }.padding(.vertical, 6)
                    }
                    }
                }
            }
        }
        .task { await model.load(context: extensionContext) }
    }
}

private enum SharedInputLoader {
    struct Input { let text: String; let url: URL? }

    static func load(context: NSExtensionContext?) async throws -> Input {
        let providers = (context?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        var texts: [String] = []
        var sourceURL: URL?
        for provider in providers {
            if provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
               let text = try? await loadString(provider, type: UTType.plainText.identifier) { texts.append(text) }
            if provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
               let url = try? await loadURL(provider) { sourceURL = url; texts.append(url.absoluteString) }
            if provider.hasItemConformingToTypeIdentifier(UTType.image.identifier),
               let image = try? await loadImage(provider), let recognized = try? await recognize(image: image), !recognized.isEmpty { texts.append(recognized) }
        }
        return Input(text: texts.joined(separator: "\n\n"), url: sourceURL)
    }

    private static func loadString(_ provider: NSItemProvider, type: String) async throws -> String? {
        try await withCheckedThrowingContinuation { continuation in
            provider.loadItem(forTypeIdentifier: type) { item, error in
                if let error { continuation.resume(throwing: error); return }
                continuation.resume(returning: item as? String)
            }
        }
    }

    private static func loadURL(_ provider: NSItemProvider) async throws -> URL? {
        try await withCheckedThrowingContinuation { continuation in
            provider.loadItem(forTypeIdentifier: UTType.url.identifier) { item, error in
                if let error { continuation.resume(throwing: error); return }
                continuation.resume(returning: item as? URL)
            }
        }
    }

    private static func loadImage(_ provider: NSItemProvider) async throws -> CGImage? {
        try await withCheckedThrowingContinuation { continuation in
            provider.loadItem(forTypeIdentifier: UTType.image.identifier) { item, error in
                if let error { continuation.resume(throwing: error); return }
                let image: UIImage?
                if let value = item as? UIImage { image = value }
                else if let url = item as? URL, let data = try? Data(contentsOf: url) { image = UIImage(data: data) }
                else { image = nil }
                continuation.resume(returning: image?.cgImage)
            }
        }
    }

    private static func recognize(image: CGImage?) async throws -> String {
        guard let image else { return "" }
        return try await withCheckedThrowingContinuation { continuation in
            let request = VNRecognizeTextRequest { request, error in
                if let error { continuation.resume(throwing: error); return }
                let text = (request.results as? [VNRecognizedTextObservation] ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
                continuation.resume(returning: text)
            }
            request.recognitionLevel = .accurate
            request.usesLanguageCorrection = true
            DispatchQueue.global(qos: .userInitiated).async {
                do { try VNImageRequestHandler(cgImage: image).perform([request]) }
                catch { continuation.resume(throwing: error) }
            }
        }
    }
}
