import { ipcRenderer } from 'electron';
import { preparePipWhenIdle } from './idle-preparation';

function isVisible(element: Element | null): boolean {
  if (!element) return false;
  const box = element.getBoundingClientRect();
  const style = getComputedStyle(element);
  return (
    box.width > 0 && box.height > 0 && style.visibility !== 'hidden' && style.display !== 'none'
  );
}

export function watchServiceReadiness(): void {
  const timer = setInterval(() => {
    if (
      isVisible(document.querySelector('ytmusic-app')) &&
      isVisible(document.querySelector('ytmusic-nav-bar'))
    ) {
      clearInterval(timer);
      ipcRenderer.send('service:ready');
      preparePipWhenIdle();
    }
  }, 500);
  window.addEventListener('pagehide', () => clearInterval(timer), { once: true });
}
