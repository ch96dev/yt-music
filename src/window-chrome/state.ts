import type { CHROME_THEME } from './theme';

export interface ChromeState {
  appName: string;
  focused: boolean;
  fullScreen: boolean;
  theme: typeof CHROME_THEME;
}
