import { createModelProvider, type ProviderSettings } from '@intellect/model-providers';
import { afterEach, describe, expect, it, vi } from 'vitest';

const request = { system: 'Be accurate.', prompt: 'Return one fact.' };

function settings(patch: Partial<ProviderSettings> & Pick<ProviderSettings, 'id'>): ProviderSettings {
  const defaults: Record<ProviderSettings['id'], string> = {
    ollama: 'http://localhost:11434',
    openai: 'https://api.openai.com',
    anthropic: 'https://api.anthropic.com',
    gemini: 'https://generativelanguage.googleapis.com',
    openrouter: 'https://openrouter.ai/api',
  };
  return {
    model: 'test-model',
    baseUrl: defaults[patch.id],
    enabled: true,
    ...(patch.id === 'ollama' ? {} : { apiKey: 'test-key-not-a-real-secret' }),
    ...patch,
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('provider request contracts', () => {
  it.each([
    {
      id: 'ollama' as const,
      body: { message: { content: 'local answer' }, prompt_eval_count: 12, eval_count: 4 },
      expected: 'local answer',
      path: '/api/chat',
    },
    {
      id: 'openai' as const,
      body: { choices: [{ message: { content: 'openai answer' } }], usage: { prompt_tokens: 10, completion_tokens: 3 } },
      expected: 'openai answer',
      path: '/v1/chat/completions',
    },
    {
      id: 'anthropic' as const,
      body: { content: [{ type: 'text', text: 'anthropic answer' }], usage: { input_tokens: 9, output_tokens: 2 } },
      expected: 'anthropic answer',
      path: '/v1/messages',
    },
    {
      id: 'gemini' as const,
      body: { candidates: [{ content: { parts: [{ text: 'gemini answer' }] } }], usageMetadata: { promptTokenCount: 8, candidatesTokenCount: 2 } },
      expected: 'gemini answer',
      path: '/v1beta/models/',
    },
    {
      id: 'openrouter' as const,
      body: { choices: [{ message: { content: 'router answer' } }] },
      expected: 'router answer',
      path: '/v1/chat/completions',
    },
  ])('normalizes a response from $id', async ({ id, body, expected, path }) => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    }));
    vi.stubGlobal('fetch', fetchMock);

    const response = await createModelProvider(settings({ id })).generate(request);
    expect(response.text).toBe(expected);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain(path);
  });

  it('rejects insecure remote provider URLs before network access', () => {
    expect(() => createModelProvider(settings({ id: 'openai', baseUrl: 'http://example.com' }))).toThrow(
      'Remote provider URLs must use HTTPS',
    );
  });
});
