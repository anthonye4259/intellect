import Foundation

@MainActor
final class IntelligenceStore: ObservableObject {
    static let appGroup = "group.org.openintellect.shared"
    private static let profileKey = "intellect.profile.native.v1"
    private static let signalsKey = "intellect.signals.native.v1"
    private static let pendingKey = "intellect.pending.native.v1"

    @Published private(set) var profile: PersonalProfile
    @Published private(set) var signals: [PersonalSignal]
    @Published var pendingInput: PendingInput?

    private let defaults: UserDefaults
    private let encoder = JSONEncoder()
    private let decoder = JSONDecoder()

    init(defaults: UserDefaults? = nil) {
        self.defaults = defaults ?? UserDefaults(suiteName: Self.appGroup) ?? .standard
        profile = Self.decode(PersonalProfile.self, key: Self.profileKey, from: self.defaults) ?? PersonalProfile()
        signals = Self.decode([PersonalSignal].self, key: Self.signalsKey, from: self.defaults) ?? []
        pendingInput = Self.decode(PendingInput.self, key: Self.pendingKey, from: self.defaults)
    }

    func saveProfile(text: String) {
        profile = PersonalProfile(onboardingText: text.trimmingCharacters(in: .whitespacesAndNewlines), updatedAt: .now)
        persist(profile, key: Self.profileKey)
    }

    func save(_ signal: PersonalSignal) {
        signals.removeAll { $0.id == signal.id }
        signals.insert(signal, at: 0)
        signals = Array(signals.prefix(500))
        persist(signals, key: Self.signalsKey)
    }

    func deleteSignal(id: UUID) {
        signals.removeAll { $0.id == id }
        persist(signals, key: Self.signalsKey)
    }

    func setPendingInput(_ input: PendingInput) {
        pendingInput = input
        persist(input, key: Self.pendingKey)
    }

    func consumePendingInput() -> PendingInput? {
        let input = pendingInput ?? Self.decode(PendingInput.self, key: Self.pendingKey, from: defaults)
        pendingInput = nil
        defaults.removeObject(forKey: Self.pendingKey)
        return input
    }

    private func persist<T: Encodable>(_ value: T, key: String) {
        if let data = try? encoder.encode(value) { defaults.set(data, forKey: key) }
    }

    nonisolated private static func decode<T: Decodable>(_ type: T.Type, key: String, from defaults: UserDefaults) -> T? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }
}
