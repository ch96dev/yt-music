// Runs outside the WSL terminal lifetime; records the Windows npm exit status.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');
if (process.platform !== 'win32') throw new Error('Windows required');
const root = path.resolve(__dirname, '..');
const output = path.join(root, 'artifacts/build-' + require('../package.json').version);
fs.mkdirSync(output, { recursive: true });
const log = fs.openSync(path.join(output, 'make.log'), 'w');
const started = new Date().toISOString();
const npm = path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js');
const child = spawn(process.execPath, [npm, 'run', 'make'], {
  cwd: root,
  stdio: ['ignore', log, log],
  windowsHide: true,
  env: { ...process.env, Path: path.dirname(process.execPath) + ';' + process.env.Path },
});
child.on('error', (error) => {
  fs.writeFileSync(
    path.join(output, 'results.json'),
    JSON.stringify({ started, failure: String(error) }, null, 2),
  );
  process.exitCode = 1;
});
child.on('exit', (exitCode, signal) => {
  const setup = path.join(
    root,
    'out/make/squirrel.windows/x64',
    `YTMusicPlayer-${require('../package.json').version}-Setup.exe`,
  );
  const result = {
    started,
    finished: new Date().toISOString(),
    platform: process.platform,
    exitCode,
    signal,
  };
  if (exitCode === 0) {
    result.setupBytes = fs.statSync(setup).size;
    result.setupSha256 = crypto.createHash('sha256').update(fs.readFileSync(setup)).digest('hex');
  }
  fs.writeFileSync(path.join(output, 'results.json'), JSON.stringify(result, null, 2));
  fs.closeSync(log);
  process.exitCode = exitCode ?? 1;
});
