import { connectSettings } from './preload/settings/view';
import { connectShortcutSettings } from './preload/shortcut-settings/view';
import { connectStartupOptions } from './preload/settings/startup-options';

window.addEventListener('DOMContentLoaded', () => {
  connectSettings();
  void connectStartupOptions();
  void connectShortcutSettings();
});
