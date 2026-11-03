// Own a disposable Electron copy; never prune the developer installation or old builds.
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { pruneLocales } = require('./package-locales.cjs');
const root = path.resolve(__dirname, '..');
(async () => {
  if (process.platform !== 'win32') throw new Error('Windows runtime check required');
  const source = path.dirname(require('electron'));
  await fs.mkdir(path.join(root, '.cache'), { recursive: true });
  await fs.mkdir(path.join(root, 'artifacts/optimization-build'), { recursive: true });
  const copy = await fs.mkdtemp(path.join(root, '.cache/locale-runtime-'));
  await fs.cp(source, copy, { recursive: true });
  try {
    await pruneLocales(copy);
    for (const language of ['ko', 'en-US', 'fr']) {
      const result = spawnSync(
        path.join(copy, 'electron.exe'),
        [path.join(root, 'scripts/locale-probe.cjs'), `--lang=${language}`],
        { stdio: 'inherit', timeout: 30000, windowsHide: true },
      );
      if (result.status !== 0)
        throw result.error || new Error('Locale startup failed: ' + language);
      console.log('PASS reduced runtime launch:', language);
    }
  } finally {
    await fs.rm(copy, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
