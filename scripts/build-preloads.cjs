const path = require('node:path');
const { build } = require('esbuild');

// Electron's sandbox cannot require local modules. Bundle each preload into one
// file while keeping Electron's supported preload API as an external import.
build({
  absWorkingDir: path.resolve(__dirname, '..'),
  entryPoints: [
    'src/preload.ts',
    'src/pip-preload.ts',
    'src/chrome-preload.ts',
    'src/settings-preload.ts',
    'src/charts-preload.ts',
  ],
  outdir: 'dist/src',
  bundle: true,
  platform: 'browser',
  format: 'cjs',
  target: 'es2022',
  external: ['electron'],
  sourcemap: true,
  minify: false,
  // player-command.ts is serialized into the page world: no injected name helpers.
  keepNames: false,
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
