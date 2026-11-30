import { createEmptyProfile, parseNaturalLanguageProfile } from '@intellect/personal-memory';
import { describe, expect, it } from 'vitest';

describe('natural-language onboarding', () => {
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
