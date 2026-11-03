import { ipcRenderer } from 'electron';
import {
  isSettingsCommand,
  SETTINGS_TABS,
  type SettingsState,
  type SettingsTab,
} from '../../settings/model';
import { shortcutAction } from '../../window-chrome/shortcuts';

export function connectSettings(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-tab]'));
  const message = document.getElementById('settings-message')!;
  const select = (id: SettingsTab, focus = true) => {
    for (const tab of tabs) {
      const selected = tab.dataset.tab === id;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      if (selected && focus) tab.focus();
    }
    for (const panel of SETTINGS_TABS)
      document.getElementById(`panel-${panel}`)!.hidden = panel !== id;
    document.querySelectorAll<HTMLElement>('[data-shortcut-control]').forEach((control) => {
      control.hidden = id !== 'shortcuts';
    });
    document.querySelectorAll<HTMLElement>('[data-startup-control]').forEach((control) => {
      control.hidden = id !== 'startup';
    });
  };
  for (const tab of tabs) {
    tab.addEventListener('click', () => select(tab.dataset.tab as SettingsTab));
    tab.addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const index = tabs.indexOf(tab);
      const next =
        event.key === 'Home'
          ? 0
          : event.key === 'End'
            ? tabs.length - 1
            : (index + (event.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
      select(tabs[next].dataset.tab as SettingsTab);
    });
  }
  const render = (state: SettingsState) => {
    document.getElementById('version')!.textContent = `${state.appName} ${state.version}`;
  };
  const execute = async (id: string, button?: HTMLButtonElement) => {
    if (button) button.disabled = true;
    message.textContent = '';
    try {
      const state: SettingsState | undefined = await ipcRenderer.invoke('settings:command', id);
      if (state) render(state);
    } catch {
      message.textContent = '동작을 실행하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    } finally {
      if (button) button.disabled = false;
    }
  };
  for (const button of Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-setting-command]'),
  )) {
    button.addEventListener('click', () => {
      void execute(button.dataset.settingCommand!, button);
    });
  }
  document.getElementById('modal-close')!.addEventListener('click', () => window.close());
  window.addEventListener('keydown', (event) => {
    if (event.defaultPrevented) return;
    if (event.key === 'Escape' && !event.defaultPrevented) {
      event.preventDefault();
      window.close();
      return;
    }
    const action = shortcutAction({
      key: event.key,
      control: event.ctrlKey,
      meta: event.metaKey,
      alt: event.altKey,
      shift: event.shiftKey,
    });
    // App shortcuts work even when their former settings buttons are absent.
    // Key recording handles and stops these events before this window listener.
    if (isSettingsCommand(action)) {
      event.preventDefault();
      void execute(action);
    }
  });
  select('startup', false);
  void ipcRenderer
    .invoke('settings:read')
    .then(render)
    .catch(() => {
      message.textContent = '설정을 불러오지 못했습니다. 창을 닫고 다시 열어 주세요.';
    });
}
