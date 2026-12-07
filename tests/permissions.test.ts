import { browserAwarenessSettings, hasBrowserAwarenessAccess, hostPatterns, isSafeProviderBaseUrl, passiveAccessPatterns } from '../apps/browser-extension/lib/permissions';
import { DEFAULT_SETTINGS } from '../apps/browser-extension/lib/storage';
import { afterEach, describe, expect, it, vi } from 'vitest';

const originalChrome = globalThis.chrome;

afterEach(() => {
  if (originalChrome) globalThis.chrome = originalChrome;
  else Reflect.deleteProperty(globalThis, 'chrome');
  vi.restoreAllMocks();
});

describe('runtime website permissions', () => {
  it('only permits encrypted remote model endpoints', () => {
    expect(isSafeProviderBaseUrl('https://api.example.com/v1')).toBe(true);
    expect(isSafeProviderBaseUrl('http://127.0.0.1:11434')).toBe(true);
    expect(isSafeProviderBaseUrl('http://example.com')).toBe(false);
    expect(isSafeProviderBaseUrl('not-a-url')).toBe(false);
  });

  it('turns an allow-list into scoped Chrome match patterns', () => {
    expect(hostPatterns('https://example.com/private')).toEqual([
      'http://example.com/*',
      'https://example.com/*',
    ]);
    expect(
      passiveAccessPatterns({
        mode: 'allow-list',
        allowedHosts: ['example.com', '*.research.org'],
        blockedHosts: ['private.example.com'],
        redactSensitiveData: true,
      }),
    ).toEqual({
      matches: [
        'http://example.com/*',
        'https://example.com/*',
        'http://*.research.org/*',
        'https://*.research.org/*',
      ],
      excludeMatches: ['http://private.example.com/*', 'https://private.example.com/*'],
    });
  });

  it('requests no persistent page access in manual mode', () => {
    expect(
      passiveAccessPatterns({
        mode: 'manual',
        allowedHosts: [],
        blockedHosts: [],
        redactSensitiveData: true,
      }).matches,
    ).toEqual([]);
  });

  it('turns one-time browser awareness on for every ordinary web tab', () => {
    const settings = browserAwarenessSettings(DEFAULT_SETTINGS);
    expect(settings.assistantEnabled).toBe(true);
    expect(settings.autoAnalyze).toBe(true);
    expect(settings.siteAccess.mode).toBe('allow-all');
    expect(passiveAccessPatterns(settings.siteAccess).matches).toEqual([
      'http://*/*',
      'https://*/*',
    ]);
  });

  it('recognizes granted allow-list access for existing-tab activation', async () => {
    const contains = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('chrome', { permissions: { contains } });
    const settings = {
      ...DEFAULT_SETTINGS,
      assistantEnabled: true,
      autoAnalyze: true,
      siteAccess: {
        ...DEFAULT_SETTINGS.siteAccess,
        mode: 'allow-list' as const,
        allowedHosts: ['arxiv.org'],
      },
    };

    await expect(hasBrowserAwarenessAccess(settings)).resolves.toBe(true);
    expect(contains).toHaveBeenCalledWith({ origins: ['http://arxiv.org/*', 'https://arxiv.org/*'] });
  });
});
