import { app, BrowserWindow } from 'electron';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { APP_NAME, APP_USER_MODEL_ID, PROFILE_DIRECTORY } from './app-identity';
import { DesktopApp } from './desktop-app';
import { WindowsLoginItem } from './main/login-item';

app.setName(APP_NAME);
// Renaming the product must not switch accounts, cookies, or the instance-lock path.
const profileDirectory = path.join(app.getPath('appData'), PROFILE_DIRECTORY);
mkdirSync(profileDirectory, { recursive: true });
app.setPath('userData', profileDirectory);
app.setPath('sessionData', profileDirectory);
// Remove only this app's startup entry when Squirrel uninstalls the app.
if (process.platform === 'win32' && process.argv.includes('--squirrel-uninstall')) {
  try {
    new WindowsLoginItem().write({ registered: false, enabled: false });
  } catch {
    console.error('LOGIN_ITEM_REMOVAL_FAILED');
  }
}
// Handle installation shortcut creation/removal before taking the instance lock.
if (require('electron-squirrel-startup')) {
  app.quit();
} else if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  let desktop: DesktopApp | undefined;
  app.on('second-instance', () => desktop?.restore());
  app.on('activate', () => desktop?.restore());
  app.on('before-quit', () => desktop?.prepareToQuit());
  app.on('will-quit', () => desktop?.recordQuit());
  app.on('window-all-closed', () => app.quit());
  app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId(APP_USER_MODEL_ID);
      desktop = new DesktopApp();
      await desktop.start();
    })
    .catch((error) => {
      console.error('APP_START_FAILED', error instanceof Error ? error.message : 'unknown');
      BrowserWindow.getAllWindows().forEach((win) => win.destroy());
      app.quit();
    });
}
