import Foundation

struct PersonalProfile: Codable, Equatable {
    var onboardingText: String = ""
    var updatedAt: Date = .now
}

enum SignalUrgency: String, Codable, CaseIterable {
    case now
    case soon
    case watch
}

struct PersonalSignal: Codable, Identifiable, Hashable {
    let id: UUID
    let title: String
    let sourceQuote: String
    let whyItMatters: String
    let potentialEffect: String
    let suggestedAction: String
    let urgency: SignalUrgency
    let score: Int
    let sourceURL: URL?
    let createdAt: Date
}

struct PendingInput: Codable, Equatable {
    let text: String
    let sourceURL: URL?
    let createdAt: Date
}
