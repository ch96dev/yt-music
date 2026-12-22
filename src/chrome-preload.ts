import { ipcRenderer } from 'electron';
import { connectTitleActions } from './preload/chrome/title-actions';
import { connectShortcutsBar, showActiveShortcut } from './preload/chrome/shortcuts-bar';
import type { ChromeState } from './window-chrome/state';

window.addEventListener('DOMContentLoaded', () => {
  connectTitleActions();
  connectShortcutsBar();
  ipcRenderer.on('chrome:state', (_event, state: ChromeState) => {
    document.title = state.appName;
    document.getElementById('app-name')!.textContent = state.appName;
    for (const [name, color] of Object.entries(state.theme)) {
      document.documentElement.style.setProperty(`--${name}`, color);
    }
    showActiveShortcut(state.activeShortcut);
    document.body.classList.toggle('inactive', !state.focused);
    document.body.classList.toggle('fullscreen', state.fullScreen);
  });
  ipcRenderer.send('chrome:ready');
});
