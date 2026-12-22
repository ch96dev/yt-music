import { ipcRenderer } from 'electron';

const shortcutButtons = () =>
  Array.from(document.querySelectorAll<HTMLButtonElement>('#shortcuts-bar button[data-shortcut]'));

export function connectShortcutsBar(): void {
  for (const button of shortcutButtons())
    button.addEventListener('click', () =>
      ipcRenderer.send('chrome:shortcut', button.dataset.shortcut),
    );

  const search = document.getElementById('search') as HTMLInputElement;
  search.addEventListener('keydown', (event) => {
    // Enter and Escape belong to the Korean IME while a syllable is being composed.
    if (event.isComposing) return;
    if (event.key === 'Enter') ipcRenderer.send('chrome:search', search.value);
    else if (event.key === 'Escape') ipcRenderer.send('chrome:focus-service');
  });
  ipcRenderer.on('chrome:focus-search', () => {
    search.focus();
    search.select();
  });
}

export function showActiveShortcut(active: string | undefined): void {
  for (const button of shortcutButtons()) {
    if (button.dataset.shortcut === active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
}
