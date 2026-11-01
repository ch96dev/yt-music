// Squirrel's native resource editor cannot open non-ASCII output/icon paths.
// Keep source/dependencies in the Windows checkout; stage only build outputs.
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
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
    await fs.rm(path.join(root, 'out'), { recursive: true, force: true });
    await fs.cp(path.join(staging, 'out'), path.join(root, 'out'), { recursive: true });
    await fs.rm(staging, { recursive: true, force: true });
    console.log('Windows installer copied to out/make/squirrel.windows/x64');
  } catch (error) {
    console.error('Build staging retained for diagnosis:', staging);
    throw error;
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
