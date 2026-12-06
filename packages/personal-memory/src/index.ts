import { z } from 'zod';

const stringList = z.array(z.string().trim().min(1)).default([]);

export const personalProfileSchema = z.object({
  id: z.string().default('local-user'),
  displayName: z.string().default(''),
  onboardingText: z.string().default(''),
  professionalBackground: z.string().default(''),
  educationExpertise: stringList,
  interests: stringList,
  shortTermGoals: stringList,
  longTermGoals: stringList,
  currentProjects: stringList,
  careerObjectives: stringList,
  businessInterests: stringList,
  learningObjectives: stringList,
  existingKnowledge: stringList,
  informationPreferences: stringList,
  peopleOrganizations: stringList,
  decisionsChallenges: stringList,
  communicationPreferences: stringList,
  createdAt: z.string(),
  updatedAt: z.string(),
});

export type PersonalProfile = z.infer<typeof personalProfileSchema>;

export type MemoryStatus = 'confirmed' | 'inferred' | 'temporary';
export type MemoryCategory =
  | 'interest'
  | 'goal'
  | 'project'
  | 'knowledge'
  | 'preference'
  | 'person'
  | 'organization'
  | 'decision'
  | 'challenge';

const memoryCategorySchema = z.enum([
  'interest',
  'goal',
  'project',
  'knowledge',
  'preference',
  'person',
  'organization',
  'decision',
  'challenge',
]);
const memoryContentSchema = z.string().trim().min(1).max(500);
const memoryRecordSchema = z.object({
  id: z.string().trim().min(1).max(240),
  category: memoryCategorySchema,
  content: memoryContentSchema,
  status: z.enum(['confirmed', 'inferred', 'temporary']),
  confidence: z.number().min(0).max(1),
  source: z.enum(['onboarding', 'feedback', 'saved-insight', 'automatic', 'manual']),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  expiresAt: z.string().datetime().optional(),
});

export interface MemoryRecord {
  id: string;
  category: MemoryCategory;
  content: string;
  status: MemoryStatus;
  confidence: number;
  source: 'onboarding' | 'feedback' | 'saved-insight' | 'automatic' | 'manual';
  createdAt: string;
  updatedAt: string;
  expiresAt?: string;
}

export interface SavedInsight {
  id: string;
  url: string;
  title: string;
  summary: string;
  whyItMatters: string;
  potentialEffect?: string;
  suggestedAction?: string;
  affectedAreas?: string[];
  urgency?: 'now' | 'soon' | 'watch';
  sourceQuote?: string;
  createdAt: string;
  feedback?: 'useful' | 'not-useful';
  capture?: 'manual' | 'automatic';
  category?: 'opportunity' | 'risk' | 'development' | 'learning' | 'connection';
}

export interface SavedInsightCluster {
  id: string;
  label: string;
  insights: SavedInsight[];
}

export type WorkspaceItemKind = 'note' | 'task';
export type WorkspaceItemStatus = 'open' | 'done';

export interface WorkspaceItem {
  id: string;
  kind: WorkspaceItemKind;
  title: string;
  content: string;
  /** Whether this note was written by the user or captured from a relevant page. */
  capture?: 'manual' | 'automatic';
  status: WorkspaceItemStatus;
  sourceUrl?: string;
  sourceTitle?: string;
  createdAt: string;
  updatedAt: string;
}

function isHttpUrl(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

const safeHttpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(isHttpUrl, 'Only HTTP(S) URLs are supported.');

const savedInsightSchema = z.object({
  id: z.string().trim().min(1).max(240),
  url: safeHttpUrlSchema,
  title: z.string().trim().min(1).max(240),
  summary: z.string().trim().min(1).max(4_000),
  whyItMatters: z.string().trim().min(1).max(4_000),
  potentialEffect: z.string().trim().max(2_000).optional(),
  suggestedAction: z.string().trim().max(500).optional(),
  affectedAreas: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  urgency: z.enum(['now', 'soon', 'watch']).optional(),
  sourceQuote: z.string().trim().max(2_000).optional(),
  createdAt: z.string().datetime(),
  feedback: z.enum(['useful', 'not-useful']).optional(),
  capture: z.enum(['manual', 'automatic']).default('manual'),
  category: z.enum(['opportunity', 'risk', 'development', 'learning', 'connection']).optional(),
});

const workspaceItemSchema = z.object({
  id: z.string().trim().min(1).max(240),
  kind: z.enum(['note', 'task']),
  title: z.string().trim().min(1).max(240),
  content: z.string().trim().min(1).max(4_000),
  capture: z.enum(['manual', 'automatic']).default('manual'),
  status: z.enum(['open', 'done']),
  sourceUrl: safeHttpUrlSchema.optional(),
  sourceTitle: z.string().trim().max(240).optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

function parseSavedInsights(value: unknown): SavedInsight[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = savedInsightSchema.safeParse(item);
    return parsed.success ? [parsed.data as SavedInsight] : [];
  }).slice(0, 500);
}

function parseWorkspaceItems(value: unknown): WorkspaceItem[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = workspaceItemSchema.safeParse(item);
    return parsed.success ? [parsed.data as WorkspaceItem] : [];
  }).slice(0, 500);
}

function parseMemoryRecords(value: unknown, now = Date.now()): MemoryRecord[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = memoryRecordSchema.safeParse(item);
    if (!parsed.success) return [];
    const record = parsed.data as MemoryRecord;
    return !record.expiresAt || Date.parse(record.expiresAt) > now ? [record] : [];
  }).slice(0, 500);
}

export interface PersonalMemorySnapshot {
  profile: PersonalProfile;
  records: MemoryRecord[];
  insights: SavedInsight[];
  workspace?: WorkspaceItem[];
}

export type VectorDocumentKind = 'profile' | 'confirmed-memory' | 'saved-insight' | 'workspace';

export interface VectorDocument {
  id: string;
  kind: VectorDocumentKind;
  text: string;
  sourceId: string;
  updatedAt: string;
  embedding: number[];
}

export interface VectorMatch {
  document: VectorDocument;
  score: number;
}

export interface KeyValueStore {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
}

export const MEMORY_KEYS = {
  profile: 'intellect.profile.v1',
  records: 'intellect.memories.v1',
  insights: 'intellect.insights.v1',
  workspace: 'intellect.workspace.v1',
} as const;

export function createEmptyProfile(now = new Date().toISOString()): PersonalProfile {
  return personalProfileSchema.parse({ createdAt: now, updatedAt: now });
}

export function hasProfileContext(profile: PersonalProfile): boolean {
  return Boolean(
    profile.onboardingText ||
      profile.professionalBackground ||
      profile.educationExpertise.length ||
      profile.interests.length ||
      profile.shortTermGoals.length ||
      profile.longTermGoals.length ||
      profile.currentProjects.length ||
      profile.careerObjectives.length ||
      profile.businessInterests.length ||
      profile.learningObjectives.length ||
      profile.existingKnowledge.length ||
      profile.informationPreferences.length ||
      profile.peopleOrganizations.length ||
      profile.decisionsChallenges.length ||
      profile.communicationPreferences.length
  );
}

function clean(value: string): string {
  return value
    .replace(/^(i am|i'm|i work as|i work in|my goal is|my goals are|i want to|i'm trying to|i am trying to)\s+/i, '')
    .replace(/[.]+$/, '')
    .trim();
}

function unique(values: string[]): string[] {
  return [...new Set(values.map(clean).filter((value) => value.length > 2))];
}

function stableHash(value: string): number {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * A small, deterministic feature-hashing embedding. It runs entirely locally,
 * requires no model download, and is designed for private retrieval rather
 * than generative reasoning.
 */
export function embedTextLocal(input: string, dimensions = 256): number[] {
  const vector = Array.from({ length: dimensions }, () => 0);
  const normalized = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+#.\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = normalized.split(' ').filter((word) => word.length >= 2);
  const features = [
    ...words.map((word) => `w:${word}`),
    ...words.slice(0, -1).map((word, index) => `b:${word}_${words[index + 1] ?? ''}`),
    ...words.flatMap((word) => {
      if (word.length < 5) return [];
      const grams: string[] = [];
      for (let index = 0; index <= word.length - 3; index += 1) {
        grams.push(`g:${word.slice(index, index + 3)}`);
      }
      return grams;
    }),
  ];

  for (const feature of features) {
    const hash = stableHash(feature);
    const index = hash % dimensions;
    const direction = hash & 0x80000000 ? -1 : 1;
    vector[index] = (vector[index] ?? 0) + direction;
  }

  const magnitude = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return magnitude > 0 ? vector.map((value) => value / magnitude) : vector;
}

export function cosineSimilarity(left: number[], right: number[]): number {
  const length = Math.min(left.length, right.length);
  let score = 0;
  for (let index = 0; index < length; index += 1) {
    score += (left[index] ?? 0) * (right[index] ?? 0);
  }
  return score;
}

/**
 * Groups repeated saved signals using the local feature-hashing embeddings.
 * This is intentionally ephemeral: it returns a view model and never writes
 * memory or changes feedback/approval state.
 */
export function clusterSavedInsights(
  insights: SavedInsight[],
  minimumSimilarity = 0.18,
): SavedInsightCluster[] {
  if (insights.length < 2) return [];
  const embeddings = new Map(insights.map((insight) => [
    insight.id,
    embedTextLocal(`${insight.title}. ${insight.summary}. ${insight.whyItMatters}`),
  ]));
  const remaining = new Set(insights.map((insight) => insight.id));
  const clusters: SavedInsightCluster[] = [];

  for (const representative of insights) {
    if (!remaining.has(representative.id)) continue;
    const representativeEmbedding = embeddings.get(representative.id);
    if (!representativeEmbedding) continue;
    const members = insights.filter((candidate) => {
      if (!remaining.has(candidate.id)) return false;
      const candidateEmbedding = embeddings.get(candidate.id);
      return Boolean(candidateEmbedding && cosineSimilarity(representativeEmbedding, candidateEmbedding) >= minimumSimilarity);
    });
    if (members.length < 2) continue;
    members.forEach((member) => remaining.delete(member.id));
    clusters.push({
      id: `cluster:${representative.id}`,
      label: representative.title,
      insights: members,
    });
  }

  return clusters;
}

export class LocalVectorIndex {
  constructor(private readonly documents: VectorDocument[]) {}

  search(query: string, limit = 5, minimumScore = 0.08): VectorMatch[] {
    const embedding = embedTextLocal(query);
    return this.documents
      .map((document) => ({ document, score: cosineSimilarity(embedding, document.embedding) }))
      .filter((match) => match.score >= minimumScore)
      .sort((left, right) => right.score - left.score)
      .slice(0, limit);
  }
}

/**
 * Produces an explicitly reviewable draft. Nothing returned here becomes memory
 * until the user presses Save in onboarding.
 */
export function parseNaturalLanguageProfile(text: string, base?: PersonalProfile): PersonalProfile {
  const now = new Date().toISOString();
  const profile = base ?? createEmptyProfile(now);
  const sentences = text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);

  const buckets: Record<
    | 'interests'
    | 'shortTermGoals'
    | 'longTermGoals'
    | 'currentProjects'
    | 'careerObjectives'
    | 'businessInterests'
    | 'learningObjectives'
    | 'existingKnowledge'
    | 'informationPreferences'
    | 'peopleOrganizations'
    | 'decisionsChallenges',
    string[]
  > = {
    interests: [],
    shortTermGoals: [],
    longTermGoals: [],
    currentProjects: [],
    careerObjectives: [],
    businessInterests: [],
    learningObjectives: [],
    existingKnowledge: [],
    informationPreferences: [],
    peopleOrganizations: [],
    decisionsChallenges: [],
  };

  const background: string[] = [];
  for (const sentence of sentences) {
    const lower = sentence.toLowerCase();
    if (/\b(i lead|i manage|i'm an?|i am an?|i work as|my background|my role)\b/.test(lower)) {
      background.push(sentence);
    } else if (/\b(currently building|working on|my project|project is)\b/.test(lower)) {
      buckets.currentProjects.push(sentence);
    } else if (/\b(long[- ]term|eventually|in the future|over the next (?:few|several) years)\b/.test(lower)) {
      buckets.longTermGoals.push(sentence);
    } else if (/\b(learn|learning|study|understand better|improve my knowledge)\b/.test(lower)) {
      buckets.learningObjectives.push(sentence);
    } else if (/\b(goal|want to|aim to|trying to|hope to)\b/.test(lower)) {
      buckets.shortTermGoals.push(sentence);
    } else if (/\b(interested in|care about|passionate about|follow)\b/.test(lower)) {
      buckets.interests.push(sentence);
    } else if (/\b(career|job|role|promotion|work toward)\b/.test(lower)) {
      buckets.careerObjectives.push(sentence);
    } else if (/\b(business|startup|customer|market|revenue|company)\b/.test(lower)) {
      buckets.businessInterests.push(sentence);
    } else if (/\b(deciding|decision|challenge|blocked by|struggling with)\b/.test(lower)) {
      buckets.decisionsChallenges.push(sentence);
    } else if (/\b(prefer|concise|detailed|bullet|technical explanations|plain language)\b/.test(lower)) {
      buckets.informationPreferences.push(sentence);
    } else if (/\b(expert|experienced|familiar with|know a lot about)\b/.test(lower)) {
      buckets.existingKnowledge.push(sentence);
    } else {
      background.push(sentence);
    }
  }

  return personalProfileSchema.parse({
    ...profile,
    onboardingText: text.trim(),
    professionalBackground: background.map(clean).join(' '),
    interests: unique([...profile.interests, ...buckets.interests]),
    shortTermGoals: unique([...profile.shortTermGoals, ...buckets.shortTermGoals]),
    longTermGoals: unique([...profile.longTermGoals, ...buckets.longTermGoals]),
    currentProjects: unique([...profile.currentProjects, ...buckets.currentProjects]),
    careerObjectives: unique([...profile.careerObjectives, ...buckets.careerObjectives]),
    businessInterests: unique([...profile.businessInterests, ...buckets.businessInterests]),
    learningObjectives: unique([...profile.learningObjectives, ...buckets.learningObjectives]),
    existingKnowledge: unique([...profile.existingKnowledge, ...buckets.existingKnowledge]),
    informationPreferences: unique([
      ...profile.informationPreferences,
      ...buckets.informationPreferences,
    ]),
    peopleOrganizations: unique([
      ...profile.peopleOrganizations,
      ...buckets.peopleOrganizations,
    ]),
    decisionsChallenges: unique([
      ...profile.decisionsChallenges,
      ...buckets.decisionsChallenges,
    ]),
    updatedAt: now,
  });
}

export class PersonalMemoryRepository {
  constructor(private readonly store: KeyValueStore) {}

  async getProfile(): Promise<PersonalProfile> {
    const stored = await this.store.get<PersonalProfile>(MEMORY_KEYS.profile);
    if (!stored) return createEmptyProfile();
    const parsed = personalProfileSchema.safeParse(stored);
    return parsed.success ? parsed.data : createEmptyProfile();
  }

  async saveProfile(profile: PersonalProfile): Promise<void> {
    await this.store.set(
      MEMORY_KEYS.profile,
      personalProfileSchema.parse({ ...profile, updatedAt: new Date().toISOString() }),
    );
  }

  async listRecords(): Promise<MemoryRecord[]> {
    return parseMemoryRecords(await this.store.get<unknown>(MEMORY_KEYS.records));
  }

  async upsertRecord(record: MemoryRecord): Promise<void> {
    const validated = memoryRecordSchema.parse({ ...record, updatedAt: new Date().toISOString() }) as MemoryRecord;
    const records = await this.listRecords();
    const next = records.filter((item) => item.id !== validated.id);
    next.unshift(validated);
    await this.store.set(MEMORY_KEYS.records, next.slice(0, 500));
  }

  /**
   * Updates only the user-editable parts of a memory record. Keeping this
   * narrow prevents the settings UI from accidentally changing provenance,
   * confidence, or timestamps that are owned by the memory pipeline.
   */
  async updateRecord(
    id: string,
    changes: Pick<MemoryRecord, 'content' | 'category'>,
  ): Promise<MemoryRecord | undefined> {
    const records = await this.listRecords();
    const existing = records.find((record) => record.id === id);
    if (!existing) return undefined;
    const updated: MemoryRecord = {
      ...existing,
      content: memoryContentSchema.parse(changes.content),
      category: memoryCategorySchema.parse(changes.category),
    };
    await this.upsertRecord(updated);
    return updated;
  }

  async deleteRecord(id: string): Promise<void> {
    const records = await this.listRecords();
    await this.store.set(
      MEMORY_KEYS.records,
      records.filter((record) => record.id !== id),
    );
  }

  async listInsights(): Promise<SavedInsight[]> {
    return parseSavedInsights(await this.store.get<unknown>(MEMORY_KEYS.insights));
  }

  async saveInsight(insight: SavedInsight): Promise<void> {
    const validated = savedInsightSchema.parse(insight);
    const insights = await this.listInsights();
    await this.store.set(
      MEMORY_KEYS.insights,
      [validated, ...insights.filter((item) => item.id !== validated.id)].slice(0, 500),
    );
  }

  /**
   * Stores a high-confidence page signal as a quiet, source-backed note.
   * Automatic notes never replace a note the user saved themselves.
   */
  async saveAutomaticInsight(insight: SavedInsight): Promise<void> {
    const validated = savedInsightSchema.parse({ ...insight, capture: 'automatic' }) as SavedInsight;
    const insights = await this.listInsights();
    const existing = insights.find((item) => item.id === validated.id);
    if (existing?.capture === 'manual') return;
    const next = {
      ...validated,
      ...(existing?.createdAt ? { createdAt: existing.createdAt } : {}),
      ...(existing?.feedback ? { feedback: existing.feedback } : {}),
    };
    await this.store.set(
      MEMORY_KEYS.insights,
      [next, ...insights.filter((item) => item.id !== validated.id)].slice(0, 500),
    );
  }

  async updateInsightFeedback(id: string, feedback: SavedInsight['feedback']): Promise<void> {
    const validatedFeedback = z.enum(['useful', 'not-useful']).optional().parse(feedback);
    const insights = await this.listInsights();
    await this.store.set(
      MEMORY_KEYS.insights,
      insights.map((item) => (item.id === id ? { ...item, feedback: validatedFeedback } : item)),
    );
  }

  async deleteInsight(id: string): Promise<void> {
    const insights = await this.listInsights();
    await this.store.set(
      MEMORY_KEYS.insights,
      insights.filter((item) => item.id !== id),
    );
  }

  async listWorkspaceItems(): Promise<WorkspaceItem[]> {
    return parseWorkspaceItems(await this.store.get<unknown>(MEMORY_KEYS.workspace));
  }

  async upsertWorkspaceItem(item: WorkspaceItem): Promise<void> {
    const items = await this.listWorkspaceItems();
    const now = new Date().toISOString();
    const validated = workspaceItemSchema.parse({ ...item, updatedAt: now });
    await this.store.set(
      MEMORY_KEYS.workspace,
      [validated, ...items.filter((existing) => existing.id !== validated.id)].slice(0, 500),
    );
  }

  /**
   * Stores a source-backed note in the user's local Next steps inbox.
   * Automatic notes never replace a note the user wrote or edited themselves.
   */
  async saveAutomaticWorkspaceNote(item: WorkspaceItem): Promise<void> {
    const validated = workspaceItemSchema.parse({ ...item, capture: 'automatic' }) as WorkspaceItem;
    const items = await this.listWorkspaceItems();
    const existing = items.find((current) => current.id === validated.id);
    if (existing?.capture !== 'automatic' && existing) return;
    const now = new Date().toISOString();
    const next = {
      ...validated,
      capture: 'automatic' as const,
      ...(existing?.createdAt ? { createdAt: existing.createdAt } : {}),
      updatedAt: now,
    };
    await this.store.set(
      MEMORY_KEYS.workspace,
      [next, ...items.filter((current) => current.id !== validated.id)].slice(0, 500),
    );
  }

  async setWorkspaceItemStatus(id: string, status: WorkspaceItemStatus): Promise<void> {
    const items = await this.listWorkspaceItems();
    const existing = items.find((item) => item.id === id);
    if (!existing) return;
    await this.upsertWorkspaceItem({ ...existing, status });
  }

  async deleteWorkspaceItem(id: string): Promise<void> {
    const items = await this.listWorkspaceItems();
    await this.store.set(
      MEMORY_KEYS.workspace,
      items.filter((item) => item.id !== id),
    );
  }

  async proposeMemoryFromInsight(id: string): Promise<MemoryRecord | undefined> {
    const insight = (await this.listInsights()).find((item) => item.id === id);
    if (!insight || insight.feedback !== 'useful') return undefined;
    const content = `${insight.title}: ${insight.whyItMatters}`.trim().slice(0, 500);
    const proposalId = `feedback-${stableHash(content.toLowerCase()).toString(36)}`;
    const records = await this.listRecords();
    const existing = records.find((record) => record.id === proposalId);
    if (existing?.status === 'confirmed') return existing;
    const now = new Date().toISOString();
    const record: MemoryRecord = {
      id: proposalId,
      category: /goal|objective|next step|plan/i.test(content) ? 'goal' : 'interest',
      content,
      status: 'inferred',
      confidence: Math.min(0.9, (existing?.confidence ?? 0.45) + 0.1),
      source: 'feedback',
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await this.upsertRecord(record);
    return record;
  }

  /**
   * Turns an automatically captured signal into an explicitly reviewable
   * memory proposal. It is never added to the confirmed profile silently.
   */
  async proposeMemoryFromAutomaticInsight(id: string): Promise<MemoryRecord | undefined> {
    const insight = (await this.listInsights()).find((item) => item.id === id);
    if (!insight || insight.capture !== 'automatic') return undefined;
    const content = `Potential interest: ${insight.title}`.trim().slice(0, 500);
    const proposalId = `automatic-${stableHash(content.toLowerCase()).toString(36)}`;
    const records = await this.listRecords();
    const existing = records.find((record) => record.id === proposalId);
    if (existing?.status === 'confirmed') return existing;
    const now = new Date().toISOString();
    const category: MemoryCategory = insight.category === 'learning' ? 'knowledge' : 'interest';
    const record: MemoryRecord = {
      id: proposalId,
      category,
      content,
      status: 'inferred',
      source: 'automatic',
      confidence: Math.min(0.9, (existing?.confidence ?? 0.35) + (existing ? 0.1 : 0)),
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await this.upsertRecord(record);
    return record;
  }

  async setRecordStatus(id: string, status: MemoryStatus): Promise<void> {
    const records = await this.listRecords();
    const existing = records.find((record) => record.id === id);
    if (!existing) return;
    await this.upsertRecord({
      ...existing,
      status,
      confidence: status === 'confirmed' ? 1 : existing.confidence,
      updatedAt: new Date().toISOString(),
    });
  }

  async exportAll(): Promise<PersonalMemorySnapshot> {
    return {
      profile: await this.getProfile(),
      records: await this.listRecords(),
      insights: await this.listInsights(),
      workspace: await this.listWorkspaceItems(),
    };
  }

  async replaceAll(snapshot: PersonalMemorySnapshot): Promise<void> {
    await Promise.all([
      this.saveProfile(personalProfileSchema.parse(snapshot.profile)),
      this.store.set(MEMORY_KEYS.records, parseMemoryRecords(snapshot.records)),
      this.store.set(MEMORY_KEYS.insights, parseSavedInsights(snapshot.insights)),
      this.store.set(MEMORY_KEYS.workspace, parseWorkspaceItems(snapshot.workspace ?? [])),
    ]);
  }

  async deleteAll(): Promise<void> {
    await Promise.all(Object.values(MEMORY_KEYS).map((key) => this.store.remove(key)));
  }
}
