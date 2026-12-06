import { access, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const allVariants = [
  ['chrome-mv3', 3],
  ['edge-mv3', 3],
  ['firefox-mv2', 2],
];
const requestedDirectories = process.argv.slice(2);
const variants = requestedDirectories.length === 0
  ? allVariants
  : allVariants.filter(([directory]) => requestedDirectories.includes(directory));

if (variants.length === 0) {
  throw new Error(`Browser package verification failed: no known variants requested (${requestedDirectories.join(', ')})`);
}

function assert(condition, message) {
  if (!condition) throw new Error(`Browser package verification failed: ${message}`);
}

for (const [directory, manifestVersion] of variants) {
  const output = join(root, 'apps/browser-extension/.output', directory);
  const manifest = JSON.parse(await readFile(join(output, 'manifest.json'), 'utf8'));
  assert(manifest.manifest_version === manifestVersion, `${directory} must use Manifest V${manifestVersion}`);
  assert(manifest.incognito === 'not_allowed', `${directory} must disable incognito access`);
  assert(!manifest.content_scripts?.length, `${directory} must register content scripts at runtime`);
  const installedPermissions = [
    ...(manifest.host_permissions ?? []),
    ...(manifest.permissions ?? []),
  ];
  assert(
    !installedPermissions.some((permission) => ['<all_urls>', 'http://*/*', 'https://*/*'].includes(permission)),
    `${directory} must not install with broad page access`,
  );
  await access(join(output, 'content-scripts/content.js'));
  for (const size of [16, 32, 48, 128]) await access(join(output, `icons/icon-${size}.png`));
  if (directory === 'firefox-mv2') {
    assert(
      manifest.browser_specific_settings?.gecko?.id === 'intellect@anthonye4259.github.io',
      'Firefox must have a stable extension ID',
    );
    assert(
      manifest.browser_specific_settings?.gecko?.data_collection_permissions?.required?.includes('none'),
      'Firefox must declare required data collection as none',
    );
  }
}

process.stdout.write(`${variants.map(([directory]) => directory).join(', ')} browser package(s) passed manifest checks.\n`);
