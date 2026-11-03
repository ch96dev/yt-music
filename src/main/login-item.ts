import { app } from 'electron';
import { existsSync } from 'node:fs';
import { APP_USER_MODEL_ID } from '../app-identity';
import { loginLaunchTarget } from '../startup/login-target';
import type { LoginBackend, LoginState } from '../startup/manager';

export const LOGIN_ITEM_NAME = APP_USER_MODEL_ID;

export class WindowsLoginItem implements LoginBackend {
  readonly available: boolean;
  readonly description: string;
  private readonly target;
  private readonly name;

  constructor(options: { name?: string; executable?: string; available?: boolean } = {}) {
    this.name = options.name || LOGIN_ITEM_NAME;
    this.available = options.available ?? (process.platform === 'win32' && app.isPackaged);
    this.target = loginLaunchTarget(options.executable || process.execPath, existsSync);
    this.description = !this.available
      ? 'Windows 설치판 또는 테스트 실행 파일에서 설정할 수 있습니다.'
      : this.target.portable
        ? '현재 앱 위치로 자동 실행을 등록합니다. 앱 폴더를 옮기면 다시 설정하세요.'
        : 'Windows 로그인 시 이 앱을 자동으로 실행합니다.';
  }

  read(): LoginState {
    if (!this.available) return { registered: false, enabled: false };
    const info = app.getLoginItemSettings({ path: this.target.path, args: this.target.args });
    const entry = info.launchItems?.find(
      (item) =>
        item.name === this.name &&
        item.scope === 'user' &&
        item.path.toLowerCase() === this.target.path.toLowerCase() &&
        JSON.stringify(item.args) === JSON.stringify(this.target.args),
    );
    // The summary openAtLogin uses Electron's default name, not a custom entry name.
    const registered = !!entry;
    return { registered, enabled: registered && entry?.enabled === true };
  }

  write(state: LoginState): void {
    if (!this.available) throw new Error('Login registration unavailable');
    app.setLoginItemSettings({
      name: this.name,
      path: this.target.path,
      args: this.target.args,
      openAtLogin: state.registered,
      enabled: state.enabled,
    });
    const actual = this.read();
    if (actual.registered !== state.registered || actual.enabled !== state.enabled)
      throw new Error('Login registration did not apply');
  }
}
