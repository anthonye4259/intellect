import type { ExtractedPageContext } from '@intellect/context-extraction';
import { analyzePage, chatWithPage, explainSelection } from '@intellect/intelligence-engine';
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

const contactContext: ExtractedPageContext = {
  ...context,
  url: 'https://www.linkedin.com/in/alex-rivera',
  title: 'Alex Rivera — Founder at SignalWorks',
  pageType: 'social',
  passages: [{
    id: 'profile-1',
    selector: '#profile',
    tagName: 'main',
    position: 0,
    text: 'Alex Rivera is the founder of SignalWorks, where the team builds tools for logistics operators and shares practical research on warehouse automation.',
  }],
};

describe('intelligence engine grounding', () => {
  it('summarizes a long social post even when it is not personally relevant', async () => {
    const longPost = 'The final mile of AI implementation is where unrealized value is created. '.repeat(22).trim();
    const provider: ModelProvider = {
      id: 'gemini',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'gemini',
        model: 'gemini-2.5-flash-lite',
        text: JSON.stringify({
          summary: 'The post argues that AI value depends on turning raw capability into measurable business outcomes.',
          takeaways: [
            'The author calls this gap between capability and results the final mile.',
            'Implementation requires matching use cases to the right delivery model.',
          ],
        }),
      }),
    };

    const result = await analyzePage({
      ...context,
      url: 'https://x.com/businessbarista/status/123456789',
      title: 'Long AI implementation thread',
      pageType: 'social',
      passages: [{
        id: 'social-long',
        selector: '[data-testid="tweetText"]',
        tagName: 'div',
        kind: 'social-post',
        position: 0,
        text: longPost,
      }],
    }, createEmptyProfile('2026-01-01T00:00:00.000Z'), { provider });

    expect(result.status).toBe('summary');
    expect(result.summary).toContain('measurable business outcomes');
    expect(result.quickTakeaways).toHaveLength(2);
    expect(result.insights).toEqual([]);
  });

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

  it('shows only source-grounded people and drafts a reviewable outreach note', async () => {
    const provider: ModelProvider = {
      id: 'ollama',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'ollama',
        model: 'test-local',
        text: JSON.stringify({
          summary: 'This profile is relevant to your logistics work.',
          insights: [{
            category: 'connection',
            title: 'SignalWorks studies warehouse automation',
            explanation: 'The profile describes work in your target area.',
            whyItMatters: 'Your current project overlaps with warehouse automation.',
            potentialEffect: 'A conversation could reveal a useful operator perspective.',
            affectedAreas: ['current projects'],
            urgency: 'watch',
            confidenceReason: 'The profile states the founder and the company focus directly.',
            sourceQuote: 'founder of SignalWorks',
            passageId: 'profile-1',
            confidence: 0.88,
          }],
          contactSuggestions: [
            {
              name: 'Alex Rivera',
              role: 'Founder',
              organization: 'SignalWorks',
              action: 'message',
              reason: 'Alex is explicitly identified as a founder working on warehouse automation, which overlaps with your current project.',
              message: 'Hi Alex — I saw that SignalWorks builds tools for logistics operators. I am working on a related warehouse automation project and would value one perspective on what operators need most.',
              profileUrl: 'https://www.linkedin.com/in/alex-rivera',
              sourceQuote: 'Alex Rivera is the founder of SignalWorks',
              passageId: 'profile-1',
            },
            {
              name: 'Alex Rivera',
              action: 'connect',
              reason: 'This person would be useful to meet.',
              sourceQuote: 'Alex Rivera is the founder of SignalWorks',
              passageId: 'profile-1',
            },
          ],
        }),
      }),
    };

    const result = await analyzePage(contactContext, profile, { provider, relevanceThreshold: 1 });
    expect(result.contactSuggestions).toHaveLength(1);
    expect(result.contactSuggestions[0]?.name).toBe('Alex Rivera');
    expect(result.contactSuggestions[0]?.action).toBe('message');
    expect(result.contactSuggestions[0]?.message).toContain('Hi Alex');
    expect(result.contactSuggestions[0]?.profileUrl).toBe('https://www.linkedin.com/in/alex-rivera');
    expect(result.contactSuggestions[0]?.sourceQuote).toContain('Alex Rivera');
  });

  it('grounds conversational answers in exact page quotes', async () => {
    const provider: ModelProvider = {
      id: 'gemini',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'gemini',
        model: 'gemini-2.5-flash-lite',
        inputTokens: 140,
        outputTokens: 80,
        text: JSON.stringify({
          answer: 'In simple terms, the company raised money to reach more logistics customers. That could matter because your current project serves the same market.',
          citations: [{
            passageId: 'passage-1',
            quote: 'raised $100 million to reach new logistics customers',
          }],
          suggestedQuestions: ['How could this affect competition?'],
        }),
      }),
    };

    const result = await chatWithPage('Explain this simply and tell me why it matters.', context, profile, {
      provider,
      history: [{ role: 'user', content: 'What happened?' }],
    });
    expect(result.answer).toContain('In simple terms');
    expect(result.citations[0]?.quote).toContain('$100 million');
    expect(result.provider.id).toBe('gemini');
    expect(result.suggestedQuestions).toHaveLength(1);
  });

  it('hides fabricated conversational citations', async () => {
    const provider: ModelProvider = {
      id: 'openrouter',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'openrouter',
        model: 'openrouter/free',
        text: JSON.stringify({
          answer: 'The source does not establish an acquisition.',
          citations: [{ passageId: 'passage-1', quote: 'acquired its largest competitor' }],
          suggestedQuestions: [],
        }),
      }),
    };

    const result = await chatWithPage('Was there an acquisition?', context, profile, { provider });
    expect(result.citations).toEqual([]);
    expect(result.warning).toContain('could not be verified');
  });

  it('turns a technical selection into plain English and defines jargon', async () => {
    const provider: ModelProvider = {
      id: 'ollama',
      healthCheck: async () => ({ ok: true, message: 'ready' }),
      generate: async () => ({
        provider: 'ollama',
        model: 'test-local',
        text: 'PLAIN ENGLISH:\nThe company is making its software work across more systems.\n\nKEY TERMS:\n- interoperability: the ability for different systems to work together\n- API: a controlled way for software to communicate\n\nWHY IT MATTERS:\nThis may be useful if your project needs to connect with other tools.',
      }),
    };

    const result = await explainSelection(
      'The platform improves interoperability through an API layer.',
      { title: 'Technical article', url: 'https://news.example/technical' },
      profile,
      provider,
    );
    expect(result.explanation).toContain('work across more systems');
    expect(result.terms).toEqual([
      { term: 'interoperability', meaning: 'the ability for different systems to work together' },
      { term: 'API', meaning: 'a controlled way for software to communicate' },
    ]);
    expect(result.connection).toContain('connect with other tools');
  });
});
