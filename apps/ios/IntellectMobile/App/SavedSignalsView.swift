import SwiftUI

struct SavedSignalsView: View {
    @EnvironmentObject private var store: IntelligenceStore

    var body: some View {
        Group {
            if store.signals.isEmpty {
                ContentUnavailableView("No saved signals", systemImage: "bookmark", description: Text("Save the things that change a decision."))
            } else {
                List {
                    ForEach(store.signals) { signal in
                        VStack(alignment: .leading, spacing: 7) {
                            HStack { Text(signal.urgency.rawValue.uppercased()).font(.caption2.bold()).foregroundStyle(.brown); Spacer(); Text(signal.createdAt, style: .date).font(.caption2).foregroundStyle(.secondary) }
                            Text(signal.title).font(.headline)
                            Text(signal.potentialEffect).font(.subheadline).foregroundStyle(.secondary)
                            if let url = signal.sourceURL { Link("Open source", destination: url).font(.caption) }
                        }.padding(.vertical, 6)
                    }
                    .onDelete { offsets in offsets.map { store.signals[$0].id }.forEach(store.deleteSignal) }
                }
            }
        }
        .navigationTitle("Saved intelligence")
    }
}
