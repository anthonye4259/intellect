import type { ExtractedPageContext } from '@intellect/context-extraction';
import { analyzePage } from '@intellect/intelligence-engine';
import type { ModelProvider } from '@intellect/model-providers';
import { createEmptyProfile } from '@intellect/personal-memory';
import { describe, expect, it } from 'vitest';

const context: ExtractedPageContext = {
  url: 'https://news.example/robotics',
  title: 'Warehouse robotics funding',
  description: 'A robotics company expands.',
  siteName: 'News',
  pageType: 'article',
  language: 'en',
  headings: ['Funding'],
  passages: [
    {
      id: 'passage-1',
      selector: '#story',
      tagName: 'p',
      position: 0,
      text: 'The warehouse robotics company raised $100 million to reach new logistics customers.',
    },
  ],
  extractedAt: '2026-01-01T00:00:00.000Z',
};

const profile = {
  ...createEmptyProfile('2026-01-01T00:00:00.000Z'),
  currentProjects: ['warehouse robotics company'],
  businessInterests: ['logistics customers'],
};

describe('intelligence engine grounding', () => {
  it('accepts model insights only when the source quote exists', async () => {
    const provider: ModelProvider = {
      id: 'ollama',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'ollama',
        model: 'test-local',
        text: JSON.stringify({
          summary: 'Funding may accelerate adoption in the user’s target market.',
          insights: [
            {
              category: 'opportunity',
              title: 'New logistics customers',
              explanation: 'The funding is tied to customer expansion.',
              whyItMatters: 'The user is building for warehouse robotics customers.',
              potentialEffect: 'This could accelerate demand and competition in the user’s target market.',
              affectedAreas: ['current projects', 'business interests'],
              urgency: 'soon',
              confidenceReason: 'The funding amount and customer expansion are stated in the source.',
              sourceQuote: 'raised $100 million to reach new logistics customers',
              passageId: 'passage-1',
              confidence: 0.91,
            },
          ],
        }),
      }),
    };

    const result = await analyzePage(context, profile, { provider, relevanceThreshold: 1 });
    expect(result.provider.used).toBe(true);
    expect(result.insights[0]?.title).toBe('New logistics customers');
    expect(result.insights[0]?.potentialEffect).toContain('competition');
    expect(result.insights[0]?.urgency).toBe('soon');
    expect(result.highlights[0]?.quote).toContain('raised $100 million');
  });

  it('falls back to deterministic results when a quote is fabricated', async () => {
    const provider: ModelProvider = {
      id: 'ollama',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'ollama',
        model: 'test-local',
        text: JSON.stringify({
          summary: 'Unsupported summary',
          insights: [
            {
              category: 'opportunity',
              title: 'Imaginary acquisition',
              explanation: 'This never happened.',
              whyItMatters: 'It would matter.',
              potentialEffect: 'It would change the competitive market.',
              affectedAreas: ['current projects'],
              urgency: 'now',
              confidenceReason: 'The fabricated acquisition would be significant.',
              sourceQuote: 'The company acquired its largest competitor.',
              passageId: 'passage-1',
              confidence: 0.99,
            },
          ],
        }),
      }),
    };

    const result = await analyzePage(context, profile, { provider, relevanceThreshold: 1 });
    expect(result.insights[0]?.title).not.toBe('Imaginary acquisition');
    expect(result.provider.warning).toContain('not grounded');
  });
});
