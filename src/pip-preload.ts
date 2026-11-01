import { ipcRenderer } from 'electron';
import type { PlaybackState } from './playback-state';
import { connectButtonFeedback } from './preload/pip/button-feedback';
import { createPipView, element } from './preload/pip/view';

window.addEventListener('DOMContentLoaded', () => {
  connectButtonFeedback();
  const view = createPipView();

  for (const type of ['toggle', 'previous', 'next'] as const) {
    element(type).addEventListener('click', () => ipcRenderer.send('pip:command', { type }));
  }
  element('restore').addEventListener('click', () => ipcRenderer.send('pip:restore'));
  element('close').addEventListener('click', () => ipcRenderer.send('pip:close'));
  ipcRenderer.on('pip:state', (_event, state: PlaybackState) => view.render(state));
  ipcRenderer.on('pip:notice', (_event, message: string) => view.showNotice(message));
  ipcRenderer.send('pip:ready');
});
