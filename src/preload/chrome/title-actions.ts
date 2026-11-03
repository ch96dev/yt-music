import { ipcRenderer } from 'electron';

export function connectTitleActions(): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('#title-actions button'));
  for (const button of buttons) {
    button.addEventListener('click', () =>
      ipcRenderer.send('chrome:command', button.dataset.command),
    );
    button.addEventListener('focus', () => {
      for (const sibling of buttons) sibling.tabIndex = sibling === button ? 0 : -1;
    });
  }
  ipcRenderer.on('chrome:focus-toolbar', () => buttons[0]?.focus());
  window.addEventListener('keydown', (event) => {
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (index < 0) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      event.preventDefault();
      ipcRenderer.send('chrome:focus-service');
      return;
    }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : (index + (event.key === 'ArrowLeft' ? -1 : 1) + buttons.length) % buttons.length;
    buttons[next].focus();
  });
}
