const version = require('./package.json').version;
const { pruneWindowsLocales } = require('./scripts/package-locales.cjs');
module.exports = {
  packagerConfig: {
    asar: true,
    icon: 'assets/app.ico',
    // Keep the existing executable and package ID for installed-app updates.
    executableName: 'PersonalYTMusic',
    appBundleId: 'local.personal.ytmusic',
    afterExtract: [pruneWindowsLocales],
    ignore: [
      /^\/docs($|\/)/,
      /^\/tests($|\/)/,
      /^\/dist\/tests($|\/)/,
      /^\/scripts($|\/)/,
      /^\/src($|\/)/,
      /^\/(out(?:-[a-zA-Z0-9.-]+)?|\.cache|artifacts|\.git|\.agents|\.codex|\.aws)($|\/)/,
      /^\/(\.npmrc|\.gitignore|\.editorconfig|\.prettierrc\.json|\.prettierignore|README\.md|forge\.config\.cjs|tsconfig\.json)$/,
    ],
  },
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'PersonalYTMusic',
        setupExe: `YTMusicPlayer-${version}-Setup.exe`,
        setupIcon: process.env.PYTM_SETUP_ICON || 'assets/app.ico',
        noMsi: true,
      },
    },
  ],
};
