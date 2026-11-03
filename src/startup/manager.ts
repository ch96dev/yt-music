import {
  defaultStartupSettings,
  parseStartupSettings,
  type StartupResult,
  type StartupSnapshot,
} from './settings';
import type { StartupStore } from './store';

export interface LoginState {
  registered: boolean;
  enabled: boolean;
}
export interface LoginBackend {
  available: boolean;
  description: string;
  read(): LoginState;
  write(state: LoginState): void;
}

export class StartupPreferences {
  private settings = defaultStartupSettings();
  private notice = '';
  private loading?: Promise<void>;

  constructor(
    private readonly store: StartupStore,
    private readonly login: LoginBackend,
  ) {}

  get value() {
    return { ...this.settings };
  }

  load(): Promise<void> {
    return (this.loading ??= this.read());
  }

  private async read(): Promise<void> {
    try {
      const raw = await this.store.read();
      if (raw !== undefined) {
        const parsed = parseStartupSettings(raw);
        if (parsed) this.settings = parsed;
        else this.notice = '저장된 시작 설정을 읽을 수 없어 기본값을 사용합니다.';
      }
    } catch {
      this.notice = '시작 설정을 읽지 못했습니다. 저장 위치의 권한을 확인해 주세요.';
    }
  }

  snapshot(): StartupSnapshot {
    let enabled = this.settings.openAtLogin;
    let notice = this.notice;
    if (this.login.available) {
      try {
        const actual = this.login.read();
        enabled = actual.enabled;
        if (actual.registered && !actual.enabled)
          notice ||= 'Windows 시작 앱에서 자동 실행이 꺼져 있습니다.';
      } catch {
        notice ||= 'Windows 자동 실행 상태를 확인하지 못했습니다.';
      }
    }
    return {
      settings: { ...this.settings, openAtLogin: enabled },
      loginAvailable: this.login.available,
      loginDescription: this.login.description,
      notice,
    };
  }

  apply(raw: unknown): StartupResult {
    const next = parseStartupSettings(raw);
    if (!next) return { ok: false, message: '설정 값을 다시 확인해 주세요.' };
    if (!this.login.available && next.openAtLogin !== this.settings.openAtLogin)
      return {
        ok: false,
        message: '자동 실행은 Windows 설치판 또는 테스트 실행 파일에서 설정할 수 있습니다.',
      };
    let before: LoginState | undefined;
    let changed = false;
    try {
      if (this.login.available) {
        before = this.login.read();
        changed = before.registered !== next.openAtLogin || before.enabled !== next.openAtLogin;
        if (changed) this.login.write({ registered: next.openAtLogin, enabled: next.openAtLogin });
      }
      // The small atomic write is synchronous so quit cannot interrupt a pending save.
      this.store.write(next);
    } catch {
      if (changed && before) {
        try {
          this.login.write(before);
        } catch {
          return {
            ok: false,
            message:
              '저장하지 못했고 자동 실행 상태도 복구하지 못했습니다. 설정 창을 다시 열어 확인해 주세요.',
          };
        }
      }
      return {
        ok: false,
        message:
          '저장하지 못했습니다. Windows 자동 실행 권한과 설정 파일의 저장 권한을 확인해 주세요.',
      };
    }
    this.settings = next;
    this.notice = '';
    return { ok: true, snapshot: this.snapshot() };
  }
}
