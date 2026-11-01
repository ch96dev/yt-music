import { ipcRenderer } from 'electron';
import { MenuView } from './preload/chrome/menu-view';
import type { ChromeState } from './window-chrome/state';

window.addEventListener('DOMContentLoaded', () => {
  const menu = new MenuView();
  ipcRenderer.on('chrome:state', (_event, state: ChromeState) => {
    document.title = state.appName;
    document.getElementById('app-name')!.textContent = state.appName;
    for (const [name, color] of Object.entries(state.theme)) {
      document.documentElement.style.setProperty(`--${name}`, color);
    }
    document.body.classList.toggle('inactive', !state.focused);
    document.body.classList.toggle('fullscreen', state.fullScreen);
    menu.render(state.menus);
  });
  ipcRenderer.send('chrome:ready');
});
