import { DEFAULT_SETTINGS, normalizeSettings } from '../apps/browser-extension/lib/storage';
import { describe, expect, it } from 'vitest';

describe('browser settings persistence', () => {
  it('defaults to automatic awareness and migrates older unmarked settings', () => {
    expect(DEFAULT_SETTINGS.autoAnalyze).toBe(true);
    expect(DEFAULT_SETTINGS.activeProvider).toBe('openai');
    expect(normalizeSettings({ activeProvider: 'ollama' }).activeProvider).toBe('openai');
    expect(normalizeSettings({ autoAnalyze: false }).autoAnalyze).toBe(true);
    expect(normalizeSettings({ autoAnalyze: false, autoAnalyzeConfigured: true }).autoAnalyze).toBe(false);
    expect(DEFAULT_SETTINGS.automaticMemoryEnabled).toBe(true);
    expect(normalizeSettings({ automaticMemoryEnabled: false }).automaticMemoryEnabled).toBe(true);
    expect(normalizeSettings({ automaticMemoryEnabled: false, automaticMemoryConfigured: true }).automaticMemoryEnabled).toBe(false);
  });

  it('falls back safely when stored settings are malformed', () => {
    const settings = normalizeSettings({
      assistantEnabled: 'false',
      activeProvider: 'unknown-provider',
      maxModelCallsPerDay: -10,
      providerSettings: {
        openai: {
          id: 'openai',
          model: '  gpt-test  ',
          baseUrl: ' https://api.openai.com ',
          apiKey: 'should-not-be-kept',
          enabled: true,
        },
      },
      siteAccess: {
        mode: 'not-a-mode',
        allowedHosts: ['Example.com', 42, ' example.com '],
        blockedHosts: ['Bank.Example'],
        redactSensitiveData: 'yes',
      },
    });

    expect(settings.assistantEnabled).toBe(DEFAULT_SETTINGS.assistantEnabled);
    expect(settings.activeProvider).toBe(DEFAULT_SETTINGS.activeProvider);
    expect(settings.maxModelCallsPerDay).toBe(1);
    expect(settings.providerSettings.openai.model).toBe('gpt-test');
    expect(settings.providerSettings.openai.baseUrl).toBe('https://api.openai.com');
    expect(settings.providerSettings.openai).not.toHaveProperty('apiKey');
    expect(settings.siteAccess.mode).toBe(DEFAULT_SETTINGS.siteAccess.mode);
    expect(settings.siteAccess.allowedHosts).toEqual(['example.com']);
    expect(settings.siteAccess.blockedHosts).toEqual(['bank.example']);
    expect(settings.siteAccess.redactSensitiveData).toBe(true);
    expect(settings.dailyDigestEnabled).toBe(false);
  });

  it('keeps valid user settings while bounding numeric controls', () => {
    const settings = normalizeSettings({
      assistantEnabled: false,
      activeProvider: 'gemini',
      relevanceThreshold: 90,
      maxModelCallsPerDay: 12,
      maxSourceCharacters: 8_000,
      siteAccess: { mode: 'allow-list', allowedHosts: ['arxiv.org'], blockedHosts: [], redactSensitiveData: false },
    });

    expect(settings.assistantEnabled).toBe(false);
    expect(settings.activeProvider).toBe('gemini');
    expect(settings.relevanceThreshold).toBe(70);
    expect(settings.maxModelCallsPerDay).toBe(12);
    expect(settings.maxSourceCharacters).toBe(8_000);
    expect(settings.siteAccess.mode).toBe('allow-list');
    expect(settings.siteAccess.redactSensitiveData).toBe(false);
  });
});
