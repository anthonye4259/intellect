import type { PersonalProfile } from '@intellect/personal-memory';

export interface RelevancePassage {
  id: string;
  text: string;
  selector?: string;
  heading?: string;
}

export interface PassageRelevance {
  passageId: string;
  score: number;
  matchedTerms: string[];
  matchedProfileAreas: string[];
  reason: string;
}

export interface RelevanceResult {
  score: number;
  shouldInterrupt: boolean;
  rankedPassages: PassageRelevance[];
  strongestReason: string;
  profileTermsUsed: string[];
}

interface WeightedTerm {
  term: string;
  weight: number;
  area: string;
}

const STOP_WORDS = new Set([
  'about',
  'after',
  'also',
  'and',
  'are',
  'been',
  'being',
  'build',
  'building',
  'current',
  'for',
  'from',
  'have',
  'into',
  'just',
  'more',
  'that',
  'the',
  'their',
  'this',
  'through',
  'want',
  'with',
  'work',
  'working',
  'would',
  'your',
]);

function normalize(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9+#.\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function meaningfulTokens(value: string): string[] {
  return normalize(value)
    .split(' ')
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

function termsFrom(values: string[], weight: number, area: string): WeightedTerm[] {
  const terms: WeightedTerm[] = [];
  for (const value of values) {
    const normalized = normalize(value);
    if (!normalized) continue;
    if (normalized.length <= 80) terms.push({ term: normalized, weight: weight * 1.6, area });
    for (const token of meaningfulTokens(normalized)) {
      terms.push({ term: token, weight, area });
    }
  }
  return terms;
}

export function buildWeightedProfileTerms(
  profile: PersonalProfile,
  personalMemory: string[] = [],
): WeightedTerm[] {
  const all = [
    ...termsFrom(profile.shortTermGoals, 4.2, 'short-term goals'),
    ...termsFrom(profile.longTermGoals, 3.8, 'long-term goals'),
    ...termsFrom(profile.currentProjects, 4.5, 'current projects'),
    ...termsFrom(profile.careerObjectives, 3.8, 'career objectives'),
    ...termsFrom(profile.businessInterests, 3.6, 'business interests'),
    ...termsFrom(profile.learningObjectives, 3.3, 'learning objectives'),
    ...termsFrom(profile.interests, 3.0, 'interests'),
    ...termsFrom(profile.peopleOrganizations, 4.3, 'people and organizations'),
    ...termsFrom(profile.decisionsChallenges, 4.4, 'current decisions and challenges'),
    ...termsFrom([profile.professionalBackground], 2.2, 'professional background'),
    ...termsFrom(personalMemory, 3.4, 'confirmed and saved memory'),
  ];
  const bestByTerm = new Map<string, WeightedTerm>();
  for (const item of all) {
    const current = bestByTerm.get(item.term);
    if (!current || current.weight < item.weight) bestByTerm.set(item.term, item);
  }
  return [...bestByTerm.values()].sort((a, b) => b.weight - a.weight).slice(0, 180);
}

function scorePassage(passage: RelevancePassage, terms: WeightedTerm[]): PassageRelevance {
  const normalized = normalize(`${passage.heading ?? ''} ${passage.text}`);
  const matches = terms.filter(({ term }) => {
    if (term.includes(' ')) return normalized.includes(term);
    return new RegExp(`(^|[^a-z0-9])${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(
      normalized,
    );
  });
  const matchedAreas = [...new Set(matches.map((match) => match.area))];
  const matchedTerms = [...new Set(matches.map((match) => match.term))].slice(0, 8);
  const uniqueScore = matches.reduce((sum, match) => sum + match.weight, 0);
  const diversityBonus = Math.max(0, matchedAreas.length - 1) * 5;
  const evidenceBonus = /\b(announc|launch|funding|raised|deadline|risk|require|opportunit|hiring|research|result)\w*\b/.test(
    normalized,
  )
    ? 4
    : 0;
  const score = Math.min(100, Math.round(uniqueScore * 2.1 + diversityBonus + evidenceBonus));
  const areaText = matchedAreas.slice(0, 2).join(' and ');

  return {
    passageId: passage.id,
    score,
    matchedTerms,
    matchedProfileAreas: matchedAreas,
    reason:
      matchedTerms.length > 0
        ? `Connects to your ${areaText} through ${matchedTerms.slice(0, 3).join(', ')}.`
        : 'No strong connection to your current profile.',
  };
}

export function calculateRelevance(
  passages: RelevancePassage[],
  profile: PersonalProfile,
  threshold = 28,
  options: { personalMemory?: string[] } = {},
): RelevanceResult {
  const terms = buildWeightedProfileTerms(profile, options.personalMemory);
  if (terms.length === 0 || passages.length === 0) {
    return {
      score: 0,
      shouldInterrupt: false,
      rankedPassages: [],
      strongestReason: 'There is not enough confirmed profile information to personalize this page.',
      profileTermsUsed: [],
    };
  }

  const rankedPassages = passages
    .map((passage) => scorePassage(passage, terms))
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score);
  const top = rankedPassages[0];
  const second = rankedPassages[1];
  const pageScore = top ? Math.min(100, Math.round(top.score * 0.78 + (second?.score ?? 0) * 0.22)) : 0;

  return {
    score: pageScore,
    shouldInterrupt: pageScore >= threshold,
    rankedPassages: rankedPassages.slice(0, 8),
    strongestReason: top?.reason ?? 'Nothing on this page appears relevant enough to interrupt you.',
    profileTermsUsed: [...new Set(rankedPassages.flatMap((item) => item.matchedTerms))].slice(0, 12),
  };
}
