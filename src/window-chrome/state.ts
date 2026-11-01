import type { MenuGroup } from './menu-model';
import type { CHROME_THEME } from './theme';

export interface ChromeState {
  appName: string;
  focused: boolean;
  fullScreen: boolean;
  menus: MenuGroup[];
  theme: typeof CHROME_THEME;
}
