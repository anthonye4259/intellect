import {
  createEmptyProfile,
  embedTextLocal,
  LocalVectorIndex,
  PersonalMemoryRepository,
  clusterSavedInsights,
  type KeyValueStore,
  type SavedInsight,
  type VectorDocument,
} from '@intellect/personal-memory';
import { describe, expect, it } from 'vitest';

class MemoryStore implements KeyValueStore {
  private readonly values = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | undefined> {
    return this.values.get(key) as T | undefined;
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.values.set(key, value);
  }

  async remove(key: string): Promise<void> {
    this.values.delete(key);
  }
}

function vectorDocument(id: string, text: string): VectorDocument {
  return {
    id,
    sourceId: id,
    kind: 'saved-insight',
    text,
    updatedAt: '2026-01-01T00:00:00.000Z',
    embedding: embedTextLocal(text),
  };
}

describe('local semantic memory', () => {
  it('retrieves a related saved insight without any network model', () => {
    const index = new LocalVectorIndex([
      vectorDocument('robotics', 'Tactile robot manipulation for warehouse automation customers'),
      vectorDocument('pastry', 'Laminate butter into pastry dough and chill overnight'),
    ]);

    const matches = index.search('warehouse robots using tactile manipulation', 2, 0);
    expect(matches[0]?.document.id).toBe('robotics');
    expect(matches[0]?.score).toBeGreaterThan(matches[1]?.score ?? 0);
  });

  it('keeps feedback-derived memory inactive until the user confirms it', async () => {
    const repository = new PersonalMemoryRepository(new MemoryStore());
    await repository.saveProfile(createEmptyProfile('2026-01-01T00:00:00.000Z'));
    await repository.saveInsight({
      id: 'insight-1',
      url: 'https://example.com/robotics',
      title: 'Warehouse robotics adoption',
      summary: 'Adoption is accelerating.',
      whyItMatters: 'This connects to warehouse automation customers.',
      createdAt: '2026-01-01T00:00:00.000Z',
      feedback: 'useful',
    });

    const proposal = await repository.proposeMemoryFromInsight('insight-1');
    expect(proposal?.status).toBe('inferred');
    await repository.setRecordStatus(proposal!.id, 'confirmed');
    expect((await repository.listRecords())[0]?.status).toBe('confirmed');
  });

  it('groups repeated saved signals without changing their memory state', () => {
    const insights: SavedInsight[] = [
      {
        id: 'robotics-1', url: 'https://example.com/1', title: 'Warehouse robotics adoption',
        summary: 'Warehouse robots are being adopted quickly.', whyItMatters: 'Automation is changing warehouse operations.', createdAt: '2026-01-03T00:00:00.000Z',
      },
      {
        id: 'robotics-2', url: 'https://example.com/2', title: 'Robots reshape fulfillment centers',
        summary: 'Fulfillment centers are investing in robotic systems.', whyItMatters: 'The same automation trend affects operations teams.', createdAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'pastry', url: 'https://example.com/3', title: 'A guide to laminated pastry',
        summary: 'Chill the dough between folds.', whyItMatters: 'Cold butter creates flaky layers.', createdAt: '2026-01-01T00:00:00.000Z',
      },
    ];
    const clusters = clusterSavedInsights(insights, 0.16);
    expect(clusters).toHaveLength(1);
    expect(clusters[0]?.insights.map((insight) => insight.id)).toEqual(['robotics-1', 'robotics-2']);
    expect(insights[0]?.feedback).toBeUndefined();
  });
});
