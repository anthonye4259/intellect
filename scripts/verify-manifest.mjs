import { access, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const output = join(root, 'apps/browser-extension/.output/chrome-mv3');
const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'));

function assert(condition, message) {
  if (!condition) throw new Error(`Manifest verification failed: ${message}`);
}

assert(manifest.manifest_version === 3, 'expected Manifest V3');
assert(manifest.incognito === 'not_allowed', 'incognito access must remain disabled');
assert(manifest.commands?.['toggle-assistant'], 'panel keyboard shortcut must be declared');
assert(manifest.commands?.['analyze-tab'], 'analyze-tab keyboard shortcut must be declared');
assert(!manifest.content_scripts?.length, 'content scripts must be registered at runtime');
assert(
  !(manifest.host_permissions ?? []).some((permission) =>
    ['<all_urls>', 'http://*/*', 'https://*/*'].includes(permission)),
  'broad page access must not be granted at install time',
);
assert(
  manifest.optional_host_permissions?.includes('http://*/*') &&
    manifest.optional_host_permissions?.includes('https://*/*'),
  'runtime HTTP(S) site grants must be declared optional',
);
for (const permission of ['activeTab', 'contextMenus', 'scripting', 'storage']) {
  assert(manifest.permissions?.includes(permission), `missing ${permission} permission`);
}
for (const size of [16, 32, 48, 128]) {
  await access(join(output, `icons/icon-${size}.png`));
}
await access(join(output, 'content-scripts/content.js'));

process.stdout.write('Manifest security and release-asset checks passed.\n');
