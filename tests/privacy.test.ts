import { mayAnalyzeUrl, redactSensitiveData, type SiteAccessPolicy } from '@intellect/privacy';
import { describe, expect, it } from 'vitest';

const policy: SiteAccessPolicy = {
  mode: 'allow-list',
  allowedHosts: ['*.research.example'],
  blockedHosts: ['private.research.example'],
  redactSensitiveData: true,
};

describe('privacy controls', () => {
  it('redacts credentials and personal contact fields', () => {
    const result = redactSensitiveData(
      'Email jane@example.com, phone 212-555-0198, key sk-example_abcdefghijklmnopqrstuvwxyz.',
    );
    expect(result.text).not.toContain('jane@example.com');
    expect(result.text).not.toContain('212-555-0198');
    expect(result.text).not.toContain('sk-example');
    expect(result.categories).toEqual(expect.arrayContaining(['email', 'phone', 'api-key']));
  });

  it('lets the block list override an allow-list wildcard', () => {
    expect(mayAnalyzeUrl('https://papers.research.example/post', policy, 'automatic')).toBe(true);
    expect(mayAnalyzeUrl('https://private.research.example/post', policy, 'automatic')).toBe(false);
    expect(mayAnalyzeUrl('chrome://settings', policy, 'manual')).toBe(false);
  });
});
