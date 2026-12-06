import {
  createEmptyProfile,
  hasProfileContext,
  MEMORY_KEYS,
  parseNaturalLanguageProfile,
  PersonalMemoryRepository,
  type KeyValueStore,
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

describe('natural-language onboarding', () => {
  it('treats any saved profile context as one-time onboarding completion', () => {
    expect(hasProfileContext(createEmptyProfile('2026-01-01T00:00:00.000Z'))).toBe(false);
    expect(hasProfileContext({
      ...createEmptyProfile('2026-01-01T00:00:00.000Z'),
      interests: ['robotics'],
    })).toBe(true);
  });

  it('creates an editable draft without inventing sensitive traits', () => {
    const draft = parseNaturalLanguageProfile(
      'I lead product at a climate technology company. I am currently building a carbon accounting tool. I want to learn robotics. I prefer concise bullet points.',
      createEmptyProfile('2026-01-01T00:00:00.000Z'),
    );

    expect(draft.professionalBackground).toContain('lead product');
    expect(draft.currentProjects.join(' ')).toContain('carbon accounting');
    expect(draft.learningObjectives.join(' ')).toContain('robotics');
    expect(draft.informationPreferences.join(' ')).toContain('concise bullet points');
    expect(JSON.stringify(draft).toLowerCase()).not.toContain('religion');
  });
});

describe('memory editing', () => {
  it('updates editable fields while preserving provenance and approval state', async () => {
    const repository = new PersonalMemoryRepository(new MemoryStore());
    await repository.upsertRecord({
      id: 'memory-1',
      category: 'interest',
      content: 'Robotics',
      status: 'confirmed',
      confidence: 1,
      source: 'manual',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    const updated = await repository.updateRecord('memory-1', {
      content: '  Tactile robotics research  ',
      category: 'project',
    });

    expect(updated?.content).toBe('Tactile robotics research');
    expect(updated?.category).toBe('project');
    expect(updated?.status).toBe('confirmed');
    expect(updated?.source).toBe('manual');
    expect(updated?.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(updated?.updatedAt).not.toBe('2026-01-01T00:00:00.000Z');
  });

  it('rejects empty memory text and unknown records', async () => {
    const repository = new PersonalMemoryRepository(new MemoryStore());
    await expect(repository.updateRecord('missing', { content: 'Anything', category: 'interest' })).resolves.toBeUndefined();
    await repository.upsertRecord({
      id: 'memory-2',
      category: 'goal',
      content: 'Ship the prototype',
      status: 'inferred',
      confidence: 0.7,
      source: 'feedback',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await expect(repository.updateRecord('memory-2', { content: '   ', category: 'goal' })).rejects.toThrow();
  });

  it('filters malformed or expired records before they reach the app', async () => {
    const store = new MemoryStore();
    const repository = new PersonalMemoryRepository(store);
    await store.set(MEMORY_KEYS.records, [
      {
        id: 'bad-confidence',
        category: 'interest',
        content: 'Should be ignored',
        status: 'confirmed',
        confidence: 4,
        source: 'manual',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'expired',
        category: 'goal',
        content: 'Old goal',
        status: 'temporary',
        confidence: 0.4,
        source: 'manual',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        expiresAt: '2026-01-02T00:00:00.000Z',
      },
      {
        id: 'valid',
        category: 'interest',
        content: 'Robotics',
        status: 'confirmed',
        confidence: 1,
        source: 'manual',
        createdAt: '2099-01-01T00:00:00.000Z',
        updatedAt: '2099-01-01T00:00:00.000Z',
      },
    ]);

    await expect(repository.listRecords()).resolves.toMatchObject([{ id: 'valid' }]);
  });

  it('rejects unsafe saved links and filters unsafe imported links', async () => {
    const store = new MemoryStore();
    const repository = new PersonalMemoryRepository(store);
    const insight = {
      id: 'unsafe-insight',
      url: 'javascript:alert(1)',
      title: 'Unsafe link',
      summary: 'This should never be clickable.',
      whyItMatters: 'It is a regression guard.',
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    await expect(repository.saveInsight(insight)).rejects.toThrow();
    await store.set(MEMORY_KEYS.insights, [insight]);
    await expect(repository.listInsights()).resolves.toEqual([]);
  });

  it('keeps automatic notes separate from confirmed memory', async () => {
    const repository = new PersonalMemoryRepository(new MemoryStore());
    await repository.saveAutomaticInsight({
      id: 'automatic:research',
      url: 'https://example.com/research',
      title: 'New robotics research',
      summary: 'A useful research signal was found.',
      whyItMatters: 'It connects to a learning objective.',
      sourceQuote: 'Robotics research is advancing quickly.',
      category: 'learning',
      capture: 'automatic',
      createdAt: '2026-01-01T00:00:00.000Z',
    });

    await expect(repository.listInsights()).resolves.toMatchObject([{ capture: 'automatic' }]);
    const proposal = await repository.proposeMemoryFromAutomaticInsight('automatic:research');
    expect(proposal?.status).toBe('inferred');
    expect(proposal?.source).toBe('automatic');
    expect(proposal?.category).toBe('knowledge');
    await repository.setRecordStatus(proposal!.id, 'confirmed');
    await expect(repository.proposeMemoryFromAutomaticInsight('automatic:research')).resolves.toMatchObject({ status: 'confirmed' });
  });

  it('rejects unsafe workspace source links while preserving valid items', async () => {
    const repository = new PersonalMemoryRepository(new MemoryStore());
    const item = {
      id: 'workspace-1',
      kind: 'note' as const,
      title: 'Research note',
      content: 'Keep this locally.',
      status: 'open' as const,
      sourceUrl: 'javascript:alert(1)',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    };

    await expect(repository.upsertWorkspaceItem(item)).rejects.toThrow();
    await expect(repository.upsertWorkspaceItem({
      ...item,
      sourceUrl: 'https://example.com/research',
    })).resolves.toBeUndefined();
    await expect(repository.listWorkspaceItems()).resolves.toMatchObject([{
      id: 'workspace-1',
      sourceUrl: 'https://example.com/research',
    }]);
  });

  it('stores automatic page notes in the workspace without overwriting a user note', async () => {
    const repository = new PersonalMemoryRepository(new MemoryStore());
    await repository.saveAutomaticWorkspaceNote({
      id: 'automatic-note:research',
      kind: 'note',
      title: 'A useful research signal',
      content: 'Summary\nA source-backed summary.\n\nPossible help or risk\nCould help a current project.',
      capture: 'automatic',
      status: 'open',
      sourceUrl: 'https://example.com/research',
      sourceTitle: 'Research page',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });

    await expect(repository.listWorkspaceItems()).resolves.toMatchObject([{
      id: 'automatic-note:research',
      capture: 'automatic',
      sourceTitle: 'Research page',
    }]);

    await repository.upsertWorkspaceItem({
      id: 'automatic-note:research',
      kind: 'note',
      title: 'My edited note',
      content: 'I added my own context.',
      status: 'open',
      sourceUrl: 'https://example.com/research',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await repository.saveAutomaticWorkspaceNote({
      id: 'automatic-note:research',
      kind: 'note',
      title: 'A later automatic title',
      content: 'This must not overwrite the user note.',
      capture: 'automatic',
      status: 'open',
      sourceUrl: 'https://example.com/research',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    });
    await expect(repository.listWorkspaceItems()).resolves.toMatchObject([{
      id: 'automatic-note:research',
      title: 'My edited note',
      content: 'I added my own context.',
      capture: 'manual',
    }]);
  });
});
