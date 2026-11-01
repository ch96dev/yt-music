import { ipcRenderer } from 'electron';
import { connectPlayback } from './preload/playback/connection';
import { watchServiceReadiness } from './preload/service/readiness';

// Bundled for the sandbox. No Node/page API is exposed to the service.
window.addEventListener('DOMContentLoaded', () => {
  if (window.top === window && location.origin === 'https://music.youtube.com') {
    connectPlayback();
    watchServiceReadiness();
  }

  if (location.protocol === 'file:' && location.pathname.endsWith('/assets/error.html')) {
    document
      .getElementById('retry')
      ?.addEventListener('click', () => ipcRenderer.send('service:retry'));
  }
});
