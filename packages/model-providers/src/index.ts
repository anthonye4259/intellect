export type ProviderId = 'ollama' | 'openai' | 'anthropic' | 'gemini' | 'openrouter';

export interface ProviderSettings {
  id: ProviderId;
  model: string;
  baseUrl: string;
  apiKey?: string;
  enabled: boolean;
  rememberKey?: boolean;
}

export interface ModelRequest {
  system: string;
  prompt: string;
  jsonSchema?: Record<string, unknown>;
  maxOutputTokens?: number;
  temperature?: number;
}

export interface ModelResponse {
  text: string;
  provider: ProviderId;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface ModelProvider {
  readonly id: ProviderId;
  generate(request: ModelRequest): Promise<ModelResponse>;
  healthCheck(): Promise<{ ok: boolean; message: string }>;
}

export const DEFAULT_PROVIDERS: Record<ProviderId, ProviderSettings> = {
  ollama: {
    id: 'ollama',
    model: 'qwen3.5:4b',
    baseUrl: 'http://localhost:11434',
    // The extension is useful without a model. Ollama is an optional upgrade,
    // not an installation prerequisite.
    enabled: false,
  },
  openai: {
    id: 'openai',
    model: 'gpt-6-luna',
    baseUrl: 'https://api.openai.com',
    enabled: false,
  },
  anthropic: {
    id: 'anthropic',
    model: 'claude-haiku-4-5',
    baseUrl: 'https://api.anthropic.com',
    enabled: false,
  },
  gemini: {
    id: 'gemini',
    model: 'gemini-2.5-flash-lite',
    baseUrl: 'https://generativelanguage.googleapis.com',
    enabled: false,
  },
  openrouter: {
    id: 'openrouter',
    model: 'openrouter/free',
    baseUrl: 'https://openrouter.ai/api',
    enabled: false,
  },
};

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'missing-key'
      | 'invalid-url'
      | 'network'
      | 'timeout'
      | 'provider-response'
      | 'invalid-json',
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}

function trimSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

function validateBaseUrl(settings: ProviderSettings): string {
  let url: URL;
  try {
    url = new URL(settings.baseUrl);
  } catch {
    throw new ProviderError('The provider URL is invalid.', 'invalid-url');
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new ProviderError(
      'Remote provider URLs must use HTTPS. HTTP is allowed only for a local model server.',
      'invalid-url',
    );
  }
  return trimSlash(url.toString());
}

const HEALTH_CHECK_TIMEOUT_MS = 10_000;

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 60_000): Promise<Response> {
  const controller = new AbortController();
  const timeout = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ProviderError('The model request timed out.', 'timeout', true);
    }
    throw new ProviderError('Could not reach the configured model provider.', 'network', true);
  } finally {
    globalThis.clearTimeout(timeout);
  }
}

async function checkedJson(url: string, init: RequestInit, timeoutMs = 60_000): Promise<unknown> {
  const response = await fetchWithTimeout(url, init, timeoutMs);
  const body = (await response.json().catch(() => null)) as
    | { error?: { message?: string } | string; message?: string }
    | null;
  if (!response.ok) {
    const detail =
      typeof body?.error === 'string'
        ? body.error
        : body?.error?.message ?? body?.message ?? `HTTP ${response.status}`;
    throw new ProviderError(`Model provider rejected the request: ${detail}`, 'provider-response', response.status >= 500);
  }
  return body;
}

function normalizeModelId(value: string): string {
  return value.trim().replace(/^models\//, '').replace(/:latest$/, '');
}

function listedModelIds(body: unknown): string[] {
  if (!body || typeof body !== 'object') return [];
  const record = body as { data?: unknown; models?: unknown };
  const entries = Array.isArray(record.data)
    ? record.data
    : Array.isArray(record.models)
      ? record.models
      : [];
  return entries.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const value = entry as { id?: unknown; name?: unknown };
    const id = typeof value.id === 'string' ? value.id : typeof value.name === 'string' ? value.name : undefined;
    return id ? [id] : [];
  });
}

function modelIsListed(requested: string, available: string[]): boolean {
  const normalized = normalizeModelId(requested);
  return available.some((model) => normalizeModelId(model) === normalized);
}

function modelMissingMessage(provider: string, requested: string, available: string[]): string {
  if (available.length === 0) {
    return `${provider} responded, but did not list any models. Check the provider URL and model name.`;
  }
  return `${provider} is connected, but ${requested} was not found. Choose a model returned by the provider.`;
}

function requireApiKey(settings: ProviderSettings): string {
  const key = settings.apiKey?.trim();
  if (!key) throw new ProviderError('Add an API key for this provider.', 'missing-key');
  return key;
}

class OllamaProvider implements ModelProvider {
  readonly id = 'ollama' as const;
  private readonly baseUrl: string;

  constructor(private readonly settings: ProviderSettings) {
    this.baseUrl = validateBaseUrl(settings);
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const body = (await checkedJson(`${this.baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.settings.model,
        stream: false,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.prompt },
        ],
        ...(request.jsonSchema ? { format: request.jsonSchema } : {}),
        options: {
          temperature: request.temperature ?? 0.1,
          num_predict: request.maxOutputTokens ?? 1200,
        },
      }),
    })) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    const text = body.message?.content;
    if (!text) throw new ProviderError('Ollama returned an empty response.', 'provider-response', true);
    return {
      text,
      provider: this.id,
      model: this.settings.model,
      ...(body.prompt_eval_count !== undefined ? { inputTokens: body.prompt_eval_count } : {}),
      ...(body.eval_count !== undefined ? { outputTokens: body.eval_count } : {}),
    };
  }

  async healthCheck(): Promise<{ ok: boolean; message: string }> {
    try {
      const body = (await checkedJson(`${this.baseUrl}/api/tags`, { method: 'GET' }, HEALTH_CHECK_TIMEOUT_MS)) as {
        models?: Array<{ name?: string }>;
      };
      const models = body.models?.map((model) => model.name) ?? [];
      const normalized = this.settings.model.replace(':latest', '');
      const installed = models.some((model) => model?.replace(':latest', '') === normalized);
      return installed
        ? { ok: true, message: `${this.settings.model} is ready.` }
        : { ok: false, message: `Ollama is running, but ${this.settings.model} is not installed.` };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Ollama is not reachable.',
      };
    }
  }
}

class OpenAiCompatibleProvider implements ModelProvider {
  readonly id: 'openai' | 'openrouter';
  private readonly baseUrl: string;

  constructor(private readonly settings: ProviderSettings) {
    this.id = settings.id === 'openrouter' ? 'openrouter' : 'openai';
    this.baseUrl = validateBaseUrl(settings);
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const key = requireApiKey(this.settings);
    const endpoint = this.id === 'openrouter' ? `${this.baseUrl}/v1/chat/completions` : `${this.baseUrl}/v1/chat/completions`;
    const body = (await checkedJson(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        ...(this.id === 'openrouter'
          ? { 'HTTP-Referer': 'https://github.com/open-intellect/personal-intelligence-assistant' }
          : {}),
      },
      body: JSON.stringify({
        model: this.settings.model,
        messages: [
          { role: 'system', content: request.system },
          { role: 'user', content: request.prompt },
        ],
        max_completion_tokens: request.maxOutputTokens ?? 1200,
        ...(request.jsonSchema ? { response_format: { type: 'json_object' } } : {}),
      }),
    })) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = body.choices?.[0]?.message?.content;
    if (!text) throw new ProviderError('The provider returned an empty response.', 'provider-response', true);
    return {
      text,
      provider: this.id,
      model: this.settings.model,
      ...(body.usage?.prompt_tokens !== undefined ? { inputTokens: body.usage.prompt_tokens } : {}),
      ...(body.usage?.completion_tokens !== undefined
        ? { outputTokens: body.usage.completion_tokens }
        : {}),
    };
  }

  async healthCheck(): Promise<{ ok: boolean; message: string }> {
    try {
      const body = await checkedJson(`${this.baseUrl}/v1/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${requireApiKey(this.settings)}` },
      }, HEALTH_CHECK_TIMEOUT_MS);
      const available = listedModelIds(body);
      if (this.id === 'openrouter' && normalizeModelId(this.settings.model) === 'openrouter/free') {
        return { ok: true, message: 'OpenRouter is connected. The free model router is ready.' };
      }
      return modelIsListed(this.settings.model, available)
        ? { ok: true, message: `${this.settings.model} is ready.` }
        : { ok: false, message: modelMissingMessage(this.id === 'openrouter' ? 'OpenRouter' : 'OpenAI', this.settings.model, available) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Provider is not configured.' };
    }
  }
}

class AnthropicProvider implements ModelProvider {
  readonly id = 'anthropic' as const;
  private readonly baseUrl: string;

  constructor(private readonly settings: ProviderSettings) {
    this.baseUrl = validateBaseUrl(settings);
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const body = (await checkedJson(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': requireApiKey(this.settings),
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: this.settings.model,
        system: request.system,
        messages: [{ role: 'user', content: request.prompt }],
        max_tokens: request.maxOutputTokens ?? 1200,
        temperature: request.temperature ?? 0.1,
      }),
    })) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = body.content?.find((item) => item.type === 'text')?.text;
    if (!text) throw new ProviderError('Anthropic returned an empty response.', 'provider-response', true);
    return {
      text,
      provider: this.id,
      model: this.settings.model,
      ...(body.usage?.input_tokens !== undefined ? { inputTokens: body.usage.input_tokens } : {}),
      ...(body.usage?.output_tokens !== undefined ? { outputTokens: body.usage.output_tokens } : {}),
    };
  }

  async healthCheck(): Promise<{ ok: boolean; message: string }> {
    try {
      const body = await checkedJson(`${this.baseUrl}/v1/models`, {
        method: 'GET',
        headers: {
          'x-api-key': requireApiKey(this.settings),
          'anthropic-version': '2023-06-01',
        },
      }, HEALTH_CHECK_TIMEOUT_MS);
      const available = listedModelIds(body);
      return modelIsListed(this.settings.model, available)
        ? { ok: true, message: `${this.settings.model} is ready.` }
        : { ok: false, message: modelMissingMessage('Anthropic', this.settings.model, available) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Add an API key.' };
    }
  }
}

class GeminiProvider implements ModelProvider {
  readonly id = 'gemini' as const;
  private readonly baseUrl: string;

  constructor(private readonly settings: ProviderSettings) {
    this.baseUrl = validateBaseUrl(settings);
  }

  async generate(request: ModelRequest): Promise<ModelResponse> {
    const key = encodeURIComponent(requireApiKey(this.settings));
    const model = encodeURIComponent(this.settings.model);
    const body = (await checkedJson(
      `${this.baseUrl}/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: request.system }] },
          contents: [{ role: 'user', parts: [{ text: request.prompt }] }],
          generationConfig: {
            temperature: request.temperature ?? 0.1,
            maxOutputTokens: request.maxOutputTokens ?? 1200,
            ...(request.jsonSchema ? { responseMimeType: 'application/json' } : {}),
          },
        }),
      },
    )) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = body.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('');
    if (!text) throw new ProviderError('Gemini returned an empty response.', 'provider-response', true);
    return {
      text,
      provider: this.id,
      model: this.settings.model,
      ...(body.usageMetadata?.promptTokenCount !== undefined
        ? { inputTokens: body.usageMetadata.promptTokenCount }
        : {}),
      ...(body.usageMetadata?.candidatesTokenCount !== undefined
        ? { outputTokens: body.usageMetadata.candidatesTokenCount }
        : {}),
    };
  }

  async healthCheck(): Promise<{ ok: boolean; message: string }> {
    try {
      const body = await checkedJson(`${this.baseUrl}/v1beta/models?key=${encodeURIComponent(requireApiKey(this.settings))}`, {
        method: 'GET',
      }, HEALTH_CHECK_TIMEOUT_MS);
      const available = listedModelIds(body);
      return modelIsListed(this.settings.model, available)
        ? { ok: true, message: `${this.settings.model} is ready.` }
        : { ok: false, message: modelMissingMessage('Gemini', this.settings.model, available) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : 'Add an API key.' };
    }
  }
}

export function createModelProvider(settings: ProviderSettings): ModelProvider {
  switch (settings.id) {
    case 'ollama':
      return new OllamaProvider(settings);
    case 'openai':
    case 'openrouter':
      return new OpenAiCompatibleProvider(settings);
    case 'anthropic':
      return new AnthropicProvider(settings);
    case 'gemini':
      return new GeminiProvider(settings);
  }
}

export function parseModelJson<T>(text: string): T {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const candidate = fenced?.trim() ?? trimmed;
  try {
    return JSON.parse(candidate) as T;
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1)) as T;
      } catch {
        // The normalized provider error below intentionally omits the model output.
      }
    }
    throw new ProviderError('The model did not return valid structured JSON.', 'invalid-json', true);
  }
}
