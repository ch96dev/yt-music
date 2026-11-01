import { APP_NAME } from '../app-identity';
import { BrowserWindow, WebContentsView, type NativeImage, type Session } from 'electron';
import { CHROME_PRELOAD, SERVICE_PRELOAD } from '../app-paths';
import { CHROME_THEME, TITLE_BAR_HEIGHT } from '../window-chrome/theme';
import type { WindowState } from '../window-state';

export function createMainWindow(state: WindowState, icon: NativeImage, browserSession: Session) {
  const win = new BrowserWindow({
    x: state.x,
    y: state.y,
    width: state.width,
    height: state.height,
    minWidth: 640,
    minHeight: 480,
    title: APP_NAME,
    backgroundColor: CHROME_THEME.background,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: CHROME_THEME.background,
      symbolColor: CHROME_THEME.foreground,
      height: TITLE_BAR_HEIGHT,
    },
    show: false,
    icon,
    webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true },
  });
  const serviceView = new WebContentsView({
    webPreferences: {
      session: browserSession,
      preload: SERVICE_PRELOAD,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  const chromeView = new WebContentsView({
    webPreferences: {
      preload: CHROME_PRELOAD,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
    },
  });
  serviceView.setBackgroundColor(CHROME_THEME.background);
  chromeView.setBackgroundColor('#00000000');
  win.contentView.addChildView(serviceView);
  win.contentView.addChildView(chromeView);
  win.setMenu(null);
  if (state.maximized) win.maximize();

  // WebContentsView renderers need explicit disposal when their owner closes.
  win.once('closed', () => {
    for (const view of [chromeView, serviceView]) {
      if (!view.webContents.isDestroyed()) view.webContents.close({ waitForBeforeUnload: false });
    }
  });
  return { win, serviceView, chromeView };
}
