const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const asar = require('@electron/asar');
const { PACKAGED_LOCALES } = require('./package-locales.cjs');
const root = path.resolve(__dirname, '..');
const version = require('../package.json').version;
const packageDirectory = process.argv[2] || path.join(root, 'out/YT Music Player-win32-x64');
const archive = path.join(packageDirectory, 'resources/app.asar');
const locales = fs.readdirSync(path.join(packageDirectory, 'locales')).sort();
assert.deepEqual(
  locales,
  PACKAGED_LOCALES,
  'Only Korean and the English fallback belong in the package',
);
for (const locale of locales)
  assert.ok(
    fs
      .readFileSync(path.join(packageDirectory, 'locales', locale))
      .equals(fs.readFileSync(path.join(root, 'node_modules/electron/dist/locales', locale))),
    'Runtime locale changed: ' + locale,
  );
const entries = asar.listPackage(archive).map((entry) => entry.replace(/\\/g, '/'));
const forbidden = entries.filter((entry) =>
  /^\/(out(?:-[a-zA-Z0-9.-]+)?|\.cache|artifacts|src|tests|docs|scripts|\.git|\.aws|\.codex|\.agents)(\/|$)/.test(
    entry,
  ),
);
assert.deepEqual(
  forbidden,
  [],
  'Development files or private data directories entered the package',
);
const runtimeFiles = fs
  .readdirSync(path.join(root, 'dist/src'), { recursive: true })
  .filter((file) => /\.(js|map)$/.test(file))
  .map((file) => `/dist/src/${file.replace(/\\/g, '/')}`);
for (const expected of [
  ...runtimeFiles,
  '/dist/src/main.js',
  '/dist/src/desktop-app.js',
  '/dist/src/preload.js',
  '/dist/src/pip-window.js',
  '/dist/src/pip-preload.js',
  '/dist/src/playback-state.js',
  '/dist/src/app-icon.js',
  '/dist/src/chrome-preload.js',
  '/dist/src/settings-preload.js',
  '/dist/src/charts-preload.js',
  '/assets/charts.html',
  '/assets/charts.css',
  '/assets/settings.html',
  '/assets/settings.css',
  '/assets/chrome.html',
  '/assets/chrome.css',
  '/assets/pip.html',
  '/assets/pip.css',
  '/assets/error.html',
  '/assets/error.css',
  '/assets/app.ico',
  '/assets/app.png',
  '/node_modules/electron-squirrel-startup/index.js',
])
  assert.ok(entries.includes(expected), `Missing ${expected}`);
for (const entry of entries.filter((entry) =>
  /^\/(dist\/src\/.+\.(js|map)|assets\/[^/]+\.(html|css|ico|png))$/.test(entry),
)) {
  const relative = entry.slice(1);
  assert.ok(
    asar
      .extractFile(archive, relative.split('/').join(path.sep))
      .equals(fs.readFileSync(path.join(root, relative))),
    `Packaged file differs from current Windows source: ${relative}`,
  );
}
const metadata = JSON.parse(asar.extractFile(archive, 'package.json').toString());
assert.equal(metadata.version, version);
assert.equal(metadata.productName, 'YT Music Player');
assert.equal(metadata.main, 'dist/src/main.js');
const result = {
  time: new Date().toISOString(),
  version: metadata.version,
  archiveBytes: fs.statSync(archive).size,
  rootEntries: entries.filter((entry) => entry.split('/').length === 2),
  forbiddenEntries: forbidden,
  requiredFilesPresent: true,
  runtimeFilesMatchCurrentBuild: true,
  locales,
};
fs.mkdirSync(path.join(root, 'artifacts/release'), { recursive: true });
fs.writeFileSync(
  path.join(root, 'artifacts/release/package-audit.json'),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result, null, 2));
