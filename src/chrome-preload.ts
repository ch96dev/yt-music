import { ipcRenderer } from 'electron';
import { connectTitleActions } from './preload/chrome/title-actions';
import type { ChromeState } from './window-chrome/state';

window.addEventListener('DOMContentLoaded', () => {
  connectTitleActions();
  ipcRenderer.on('chrome:state', (_event, state: ChromeState) => {
    document.title = state.appName;
    document.getElementById('app-name')!.textContent = state.appName;
    for (const [name, color] of Object.entries(state.theme)) {
      document.documentElement.style.setProperty(`--${name}`, color);
    }
    document.body.classList.toggle('inactive', !state.focused);
    document.body.classList.toggle('fullscreen', state.fullScreen);
  });
  ipcRenderer.send('chrome:ready');
});
