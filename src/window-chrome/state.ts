import type { CHROME_THEME } from './theme';

export interface ChromeState {
  appName: string;
  focused: boolean;
  fullScreen: boolean;
  activeShortcut?: string;
  theme: typeof CHROME_THEME;
}
