import { ipcRenderer } from 'electron';
import type { MenuGroup } from '../../window-chrome/menu-model';

export class MenuView {
  private readonly bar = document.getElementById('menubar')!;
  private readonly popup = document.getElementById('menu-popup')!;
  private readonly scrim = document.getElementById('menu-scrim')!;
  private groups: MenuGroup[] = [];
  private active?: string;

  constructor() {
    this.scrim.addEventListener('pointerdown', () => this.close());
    window.addEventListener('keydown', (event) => this.onKey(event));
    window.addEventListener('resize', () => this.positionPopup());
    ipcRenderer.on('chrome:focus-menu', (_event, group?: string) => {
      if (group) this.open(group, true);
      else if (this.active) this.close();
      else this.buttons()[0]?.focus();
    });
    ipcRenderer.on('chrome:close-menu', () => this.close(false));
  }

  render(groups: MenuGroup[]): void {
    if (this.groups.length) return;
    this.groups = groups;
    for (const group of groups) {
      const button = document.createElement('button');
      button.textContent = group.label;
      button.dataset.menu = group.id;
      button.id = `menu-${group.id}`;
      button.tabIndex = this.bar.childElementCount === 0 ? 0 : -1;
      button.addEventListener('focus', () => {
        for (const sibling of this.buttons()) sibling.tabIndex = sibling === button ? 0 : -1;
      });
      button.setAttribute('role', 'menuitem');
      button.setAttribute('aria-haspopup', 'menu');
      button.setAttribute('aria-expanded', 'false');
      button.setAttribute('aria-controls', 'menu-popup');
      button.addEventListener('click', () =>
        this.active === group.id ? this.close() : this.open(group.id),
      );
      button.addEventListener('pointerenter', () => {
        if (this.active && this.active !== group.id) this.open(group.id);
      });
      this.bar.append(button);
    }
  }

  private open(id: string, focusItem = false): void {
    const group = this.groups.find((group) => group.id === id);
    if (!group) return;
    this.active = id;
    this.popup.replaceChildren();
    this.popup.setAttribute('aria-labelledby', `menu-${id}`);
    for (const item of group.items) {
      if ('separator' in item) {
        const separator = document.createElement('div');
        separator.setAttribute('role', 'separator');
        this.popup.append(separator);
        continue;
      }
      const button = document.createElement('button');
      button.dataset.command = item.id;
      button.disabled = item.enabled === false;
      button.setAttribute('role', 'menuitem');
      button.tabIndex = -1;
      button.addEventListener('pointerenter', () => button.focus());
      const label = document.createElement('span');
      label.textContent = item.label;
      const accelerator = document.createElement('small');
      accelerator.textContent = item.accelerator || '';
      button.append(label, accelerator);
      button.addEventListener('click', () => {
        this.close();
        ipcRenderer.send('chrome:command', item.id);
      });
      this.popup.append(button);
    }
    this.popup.hidden = this.scrim.hidden = false;
    for (const button of this.buttons())
      button.setAttribute('aria-expanded', String(button.dataset.menu === id));
    ipcRenderer.send('chrome:menu-open', true);
    this.positionPopup();
    if (focusItem) this.items()[0]?.focus();
  }

  private close(notify = true): void {
    this.active = undefined;
    this.popup.hidden = this.scrim.hidden = true;
    for (const button of this.buttons()) button.setAttribute('aria-expanded', 'false');
    if (notify) ipcRenderer.send('chrome:menu-open', false);
  }

  private buttons(): HTMLButtonElement[] {
    return Array.from(this.bar.querySelectorAll<HTMLButtonElement>('button'));
  }

  private items(): HTMLButtonElement[] {
    return Array.from(this.popup.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  }

  private positionPopup(): void {
    if (!this.active) return;
    const button = this.buttons().find((button) => button.dataset.menu === this.active)!;
    const bounds = button.getBoundingClientRect();
    this.popup.style.top = `${bounds.bottom + 4}px`;
    this.popup.style.left = `${Math.max(6, Math.min(bounds.left, innerWidth - this.popup.offsetWidth - 6))}px`;
  }

  private onKey(event: KeyboardEvent): void {
    const buttons = this.buttons();
    const current = document.activeElement as HTMLButtonElement | null;
    const groupIndex = buttons.indexOf(current!);
    const activeIndex = this.groups.findIndex((group) => group.id === this.active);
    if (event.key === 'Escape' || event.key === 'Tab') {
      this.close();
      event.preventDefault();
      return;
    }
    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      (this.active || groupIndex >= 0)
    ) {
      event.preventDefault();
      const index = this.active ? activeIndex : groupIndex;
      const next =
        (index + (event.key === 'ArrowRight' ? 1 : -1) + buttons.length) % buttons.length;
      if (this.active) this.open(this.groups[next].id, true);
      else buttons[next]?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    if (!this.active && groupIndex < 0) return;
    event.preventDefault();
    if (!this.active) {
      this.open(this.groups[groupIndex].id, true);
      if (event.key === 'ArrowUp') this.items().at(-1)?.focus();
      return;
    }
    const items = this.items();
    const index = items.indexOf(current!);
    const next =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (index + (event.key === 'ArrowUp' ? -1 : 1) + items.length) % items.length;
    items[next]?.focus();
  }
}
