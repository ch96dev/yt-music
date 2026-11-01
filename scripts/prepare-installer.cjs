// electron-winstaller 5.4.x selects os.arch rather than calling os.arch().
// Perform the documented host-specific vendor selection without patching its code.
const fs = require('node:fs');
const path = require('node:path');
if (process.platform !== 'win32' || process.arch !== 'x64')
  throw new Error('Build this installer with Windows x64 Node.js');
const makerDirectory = path.dirname(require.resolve('@electron-forge/maker-squirrel'));
const installerDirectory = path.dirname(
  require.resolve('electron-winstaller/package.json', { paths: [makerDirectory] }),
);
for (const extension of ['exe', 'dll']) {
  const vendor = path.join(installerDirectory, 'vendor');
  fs.copyFileSync(path.join(vendor, `7z-x64.${extension}`), path.join(vendor, `7z.${extension}`));
}
console.log('Prepared Windows x64 installer tools');
