// Squirrel's native resource editor cannot open non-ASCII output/icon paths.
// Keep source/dependencies in the Windows checkout; stage only build outputs.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const outputName = process.argv[2] || 'out';
if (!/^out(?:-[a-zA-Z0-9.-]+)?$/.test(outputName))
  throw new Error('Use out or out-<label> as output directory');
const outputDirectory = path.join(root, outputName);
(async () => {
  if (process.platform !== 'win32' || process.arch !== 'x64')
    throw new Error('Windows x64 Node.js required');
  const staging = await fs.mkdtemp(path.join(os.tmpdir(), 'yt-music-player-'));
  if (/[^\x00-\x7f]/.test(staging))
    throw new Error('Set TEMP to an ASCII-only directory for the Windows native installer tools');
  const icon = path.join(staging, 'app.ico');
  await fs.copyFile(path.join(root, 'assets/app.ico'), icon);
  process.env.PYTM_SETUP_ICON = icon;
  const { api } = await import('@electron-forge/core');
  try {
    await api.make({
      dir: root,
      outDir: path.join(staging, 'out'),
      platform: 'win32',
      arch: 'x64',
      interactive: true,
    });
    await fs.rm(outputDirectory, { recursive: true, force: true });
    await fs.cp(path.join(staging, 'out'), outputDirectory, { recursive: true });
    await fs.rm(staging, { recursive: true, force: true });
    console.log(`Windows installer copied to ${outputName}/make/squirrel.windows/x64`);
  } catch (error) {
    console.error('Build staging retained for diagnosis:', staging);
    throw error;
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
