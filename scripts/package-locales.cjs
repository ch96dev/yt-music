const fs = require('node:fs/promises');
const path = require('node:path');

const PACKAGED_LOCALES = ['en-US.pak', 'ko.pak'];

async function pruneLocales(buildPath) {
  const directory = path.join(buildPath, 'locales');
  // Verify both the selected language and the fallback before changing the copy.
  for (const name of PACKAGED_LOCALES) {
    const file = await fs.stat(path.join(directory, name));
    if (!file.isFile() || file.size === 0) throw new Error('Missing runtime locale: ' + name);
  }
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const removable = entries.filter(
    (entry) =>
      entry.isFile() && entry.name.endsWith('.pak') && !PACKAGED_LOCALES.includes(entry.name),
  );
  await Promise.all(removable.map((entry) => fs.unlink(path.join(directory, entry.name))));
}

async function pruneWindowsLocales({ buildPath, platform }) {
  if (platform === 'win32') await pruneLocales(buildPath);
}

module.exports = { PACKAGED_LOCALES, pruneLocales, pruneWindowsLocales };
