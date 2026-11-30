import { createEmptyProfile, type PersonalProfile } from '@intellect/personal-memory';
import { calculateRelevance } from '@intellect/relevance-engine';
import { describe, expect, it } from 'vitest';

function profile(patch: Partial<PersonalProfile>): PersonalProfile {
  return { ...createEmptyProfile('2026-01-01T00:00:00.000Z'), ...patch };
}

const passages = [
  {
    id: 'business',
    text: 'The robotics company raised $100 million to expand into warehouse customers as market demand accelerates.',
  },
  {
    id: 'engineering',
    text: 'Its engineering team published a new dexterous manipulation system using tactile sensors and robot learning research.',
  },
  {
    id: 'finance',
    text: 'The Series C values the company at $1.2 billion and gives investors preferred shares.',
  },
];

describe('personalized relevance', () => {
  it('ranks the same source differently for different people', () => {
    const entrepreneur = calculateRelevance(
      passages,
      profile({
        currentProjects: ['warehouse automation startup'],
        businessInterests: ['robotics customers and market demand'],
      }),
      1,
    );
    const engineer = calculateRelevance(
      passages,
      profile({
        professionalBackground: 'robotics engineer',
        learningObjectives: ['tactile sensors and robot learning research'],
      }),
      1,
    );

    expect(entrepreneur.rankedPassages[0]?.passageId).toBe('business');
    expect(engineer.rankedPassages[0]?.passageId).toBe('engineering');
    expect(entrepreneur.strongestReason).not.toBe(engineer.strongestReason);
  });

  it('protects attention when nothing is relevant', () => {
    const result = calculateRelevance(
      [{ id: 'recipe', text: 'Fold the butter into the pastry dough and chill it overnight.' }],
      profile({ interests: ['distributed databases'], currentProjects: ['database observability'] }),
    );

    expect(result.shouldInterrupt).toBe(false);
    expect(result.score).toBe(0);
  });
});
