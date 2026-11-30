import { hostPatterns, passiveAccessPatterns } from '../apps/browser-extension/lib/permissions';
import { describe, expect, it } from 'vitest';

describe('runtime website permissions', () => {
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
});
