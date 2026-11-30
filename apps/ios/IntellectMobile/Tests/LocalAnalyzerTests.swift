import XCTest
@testable import Intellect

final class LocalAnalyzerTests: XCTestCase {
    func testDifferentProfilesProduceDifferentSignals() {
        let content = "A climate grant opens today for battery startups. A new photography tutorial explains portrait lighting."
        let climate = PersonalProfile(onboardingText: "I build battery technology and pursue climate grants")
        let photography = PersonalProfile(onboardingText: "I am learning portrait photography and lighting")
        let climateResult = LocalAnalyzer.analyze(text: content, profile: climate)
        let photographyResult = LocalAnalyzer.analyze(text: content, profile: photography)
        XCTAssertNotEqual(climateResult.first?.sourceQuote, photographyResult.first?.sourceQuote)
    }

    func testUnrelatedTextCanStayQuiet() {
        let result = LocalAnalyzer.analyze(text: "Decorative wallpaper is available in three neutral colors.", profile: PersonalProfile(onboardingText: "I research battery recycling policy"))
        XCTAssertTrue(result.isEmpty)
    }
}
