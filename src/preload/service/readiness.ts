import { ipcRenderer } from 'electron';
import { preparePipWhenIdle } from './idle-preparation';
import { isServiceShellReady } from './shell-readiness';

export function watchServiceReadiness(): void {
  let finished = false;
  const cleanup = () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', check);
    window.removeEventListener('pagehide', cleanup);
  };
  const check = () => {
    if (!finished && isServiceShellReady()) {
      finished = true;
      cleanup();
      ipcRenderer.send('service:ready');
      preparePipWhenIdle();
    }
  };
  const timer = setInterval(check, 500);
  document.addEventListener('visibilitychange', check);
  window.addEventListener('pagehide', cleanup, { once: true });
  check();
}
