import Foundation

enum LocalAnalyzer {
    private static let stopWords: Set<String> = [
        "about", "after", "again", "also", "and", "are", "because", "been", "before", "being", "between", "both", "but", "can", "could", "does", "doing", "for", "from", "have", "here", "how", "into", "just", "more", "most", "not", "now", "only", "other", "our", "out", "over", "same", "should", "some", "such", "than", "that", "the", "their", "them", "then", "there", "these", "they", "this", "those", "through", "too", "under", "very", "was", "were", "what", "when", "where", "which", "while", "who", "why", "will", "with", "would", "you", "your"
    ]

    private static let opportunityWords: Set<String> = [
        "opportunity", "growth", "customer", "market", "launch", "funding", "hiring", "partner", "revenue", "grant", "available", "opening"
    ]

    private static let riskWords: Set<String> = [
        "risk", "deadline", "requirement", "penalty", "decline", "warning", "security", "privacy", "cost", "loss", "breach", "ban", "delay"
    ]

    static func analyze(text: String, profile: PersonalProfile, sourceURL: URL? = nil, limit: Int = 3) -> [PersonalSignal] {
        let profileTerms = terms(profile.onboardingText)
        return sentences(text)
            .map { sentence -> (String, Set<String>, Set<String>, Set<String>, Int) in
                let sentenceTerms = terms(sentence)
                let overlap = sentenceTerms.intersection(profileTerms)
                let opportunities = sentenceTerms.intersection(opportunityWords)
                let risks = sentenceTerms.intersection(riskWords)
                let score = min(100, overlap.count * 18 + opportunities.count * 9 + risks.count * 11 + min(12, sentence.count / 45))
                return (sentence, overlap, opportunities, risks, score)
            }
            .filter { $0.4 >= 18 }
            .sorted { $0.4 > $1.4 }
            .prefix(limit)
            .map { sentence, overlap, opportunities, risks, score in
                makeSignal(
                    sentence: sentence,
                    overlap: overlap,
                    opportunities: opportunities,
                    risks: risks,
                    score: score,
                    sourceURL: sourceURL
                )
            }
    }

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

    private static func makeSignal(
        sentence: String,
        overlap: Set<String>,
        opportunities: Set<String>,
        risks: Set<String>,
        score: Int,
        sourceURL: URL?
    ) -> PersonalSignal {
        let urgency: SignalUrgency
        if sentence.range(of: #"\b(today|tonight|now|urgent|deadline|expires?)\b"#, options: [.regularExpression, .caseInsensitive]) != nil {
            urgency = .now
        } else if !opportunities.isEmpty || sentence.range(of: #"\b(soon|this week|launch|announc|change|update)\w*\b"#, options: [.regularExpression, .caseInsensitive]) != nil {
            urgency = .soon
        } else {
            urgency = .watch
        }

        let matched = overlap.sorted().prefix(3).joined(separator: ", ")
        let why: String
        if !overlap.isEmpty {
            why = "This directly overlaps with your confirmed interests in \(matched)."
        } else if !risks.isEmpty {
            why = "This contains a possible risk, cost, or obligation worth checking."
        } else if !opportunities.isEmpty {
            why = "This contains a practical opportunity that may connect to your priorities."
        } else {
            why = "This is the strongest potentially useful passage in the shared content."
        }

        let effect: String
        let action: String
        let title: String
        if !risks.isEmpty {
            title = "A possible constraint to check"
            effect = "This could introduce a cost, deadline, or downside for a current decision. Verify the source before changing plans."
            action = urgency == .now ? "Review the evidence now and decide whether an immediate action changes." : "Compare it with your current plan and check the underlying source."
        } else if !opportunities.isEmpty {
            title = "A possible opening"
            effect = "This could create an option, contact, or experiment connected to your current priorities."
            action = "Save it and identify the smallest useful follow-up."
        } else {
            title = overlap.isEmpty ? "Useful context" : "Connected to \(matched)"
            effect = "This may change an assumption or add context to a current priority."
            action = "Save it if it changes a decision; otherwise leave it for the next recap."
        }

        return PersonalSignal(
            id: UUID(),
            title: title,
            sourceQuote: sentence,
            whyItMatters: why,
            potentialEffect: effect,
            suggestedAction: action,
            urgency: urgency,
            score: score,
            sourceURL: sourceURL,
            createdAt: .now
        )
    }
}
