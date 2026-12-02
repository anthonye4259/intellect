import {
  embedTextLocal,
  LocalVectorIndex,
  type PersonalMemorySnapshot,
  type VectorDocument,
  type VectorDocumentKind,
  type VectorMatch,
} from '@intellect/personal-memory';

const DATABASE_NAME = 'intellect-semantic-memory-v1';
const STORE_NAME = 'documents';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open semantic memory.'));
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Semantic memory transaction failed.'));
    transaction.onabort = () => reject(transaction.error ?? new Error('Semantic memory transaction was cancelled.'));
  });
}

function document(
  id: string,
  kind: VectorDocumentKind,
  sourceId: string,
  text: string,
  updatedAt: string,
): VectorDocument | undefined {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length < 4) return undefined;
  return { id, kind, sourceId, text: clean, updatedAt, embedding: embedTextLocal(clean) };
}

function documentsFromSnapshot(snapshot: PersonalMemorySnapshot): VectorDocument[] {
  const profile = snapshot.profile;
  const profileAreas: Array<[string, string]> = [
    ['professional-background', profile.professionalBackground],
    ['expertise', profile.educationExpertise.join('. ')],
    ['interests', profile.interests.join('. ')],
    ['short-term-goals', profile.shortTermGoals.join('. ')],
    ['long-term-goals', profile.longTermGoals.join('. ')],
    ['projects', profile.currentProjects.join('. ')],
    ['career', profile.careerObjectives.join('. ')],
    ['business', profile.businessInterests.join('. ')],
    ['learning', profile.learningObjectives.join('. ')],
    ['knowledge', profile.existingKnowledge.join('. ')],
    ['people-organizations', profile.peopleOrganizations.join('. ')],
    ['decisions-challenges', profile.decisionsChallenges.join('. ')],
  ];
  const profileDocuments = profileAreas.flatMap(([area, text]) => {
    const item = document(`profile:${area}`, 'profile', profile.id, text, profile.updatedAt);
    return item ? [item] : [];
  });
  const confirmedMemories = snapshot.records
    .filter((record) => record.status === 'confirmed')
    .flatMap((record) => {
      const item = document(
        `memory:${record.id}`,
        'confirmed-memory',
        record.id,
        record.content,
        record.updatedAt,
      );
      return item ? [item] : [];
    });
  const savedInsights = snapshot.insights.flatMap((insight) => {
    const item = document(
      `insight:${insight.id}`,
      'saved-insight',
      insight.id,
      `${insight.title}. ${insight.summary}. ${insight.whyItMatters}`,
      insight.createdAt,
    );
    return item ? [item] : [];
  });
  const workspaceItems = (snapshot.workspace ?? []).filter((item) => item.status === 'open').flatMap((item) => {
    const documentText = `${item.title}. ${item.content}`;
    const documentItem = document(`workspace:${item.id}`, 'workspace', item.id, documentText, item.updatedAt);
    return documentItem ? [documentItem] : [];
  });
  return [...profileDocuments, ...confirmedMemories, ...savedInsights, ...workspaceItems];
}

export class IndexedDbVectorMemory {
  private lastSignature = '';

  async sync(snapshot: PersonalMemorySnapshot): Promise<void> {
    const signature = JSON.stringify({
      profile: snapshot.profile.updatedAt,
      records: snapshot.records.map((record) => [record.id, record.status, record.updatedAt]),
      insights: snapshot.insights.map((insight) => [insight.id, insight.feedback, insight.createdAt]),
      workspace: (snapshot.workspace ?? []).map((item) => [item.id, item.status, item.updatedAt]),
    });
    if (signature === this.lastSignature) return;
    const database = await openDatabase();
    try {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      const store = transaction.objectStore(STORE_NAME);
      store.clear();
      for (const item of documentsFromSnapshot(snapshot)) store.put(item);
      await transactionDone(transaction);
      this.lastSignature = signature;
    } finally {
      database.close();
    }
  }

  async search(query: string, limit = 5): Promise<VectorMatch[]> {
    const database = await openDatabase();
    try {
      const transaction = database.transaction(STORE_NAME, 'readonly');
      const request = transaction.objectStore(STORE_NAME).getAll();
      const documents = await new Promise<VectorDocument[]>((resolve, reject) => {
        request.onsuccess = () => resolve(request.result as VectorDocument[]);
        request.onerror = () => reject(request.error ?? new Error('Could not read semantic memory.'));
      });
      await transactionDone(transaction);
      return new LocalVectorIndex(documents).search(query, limit);
    } finally {
      database.close();
    }
  }

  async deleteAll(): Promise<void> {
    this.lastSignature = '';
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAME);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error ?? new Error('Could not delete semantic memory.'));
      request.onblocked = () => reject(new Error('Semantic memory is still open in another page.'));
    });
  }
}
