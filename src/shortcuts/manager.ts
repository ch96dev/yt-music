import { EventEmitter } from 'node:events';
import {
  defaultSettings,
  SHORTCUT_ACTIONS,
  validateSettings,
  type ApplyResult,
  type ShortcutAction,
  type ShortcutErrors,
  type ShortcutSettings,
  type ShortcutSnapshot,
} from './settings';
import type { ShortcutStore } from './store';

export interface ShortcutBackend {
  register(key: string, callback: () => void): boolean;
  unregister(key: string): void;
  isRegistered(key: string): boolean;
  setSuspended(suspended: boolean): void;
}

export class GlobalShortcuts extends EventEmitter {
  private settings = defaultSettings();
  private active = new Map<string, ShortcutAction>();
  private registered = new Set<string>();
  private readonly staged = new Set<string>();
  private capturing = false;
  private disposed = false;
  private busy = false;
  private notice = '';

  constructor(
    private readonly backend: ShortcutBackend,
    private readonly store: ShortcutStore,
    private readonly execute: (action: ShortcutAction) => void,
  ) {
    super();
  }

  async start(): Promise<void> {
    this.busy = true;
    try {
      const saved = await this.store.read();
      if (saved !== undefined) {
        const parsed = validateSettings(saved).settings;
        if (parsed) this.settings = parsed;
        else
          this.notice =
            '저장된 설정을 읽을 수 없어 기본 단축키를 사용합니다. 설정을 확인해 주세요.';
      }
    } catch {
      this.notice = '설정을 읽지 못해 기본 단축키를 사용합니다. 저장 위치의 권한을 확인해 주세요.';
    }
    if (!this.disposed) {
      for (const [key, action] of this.desired(this.settings)) {
        if (this.register(key)) {
          this.registered.add(key);
          this.active.set(key, action);
        }
      }
    }
    this.busy = false;
    this.emit('change', this.snapshot());
  }

  snapshot(): ShortcutSnapshot {
    const status = Object.fromEntries(
      SHORTCUT_ACTIONS.map(({ id }) => {
        const key = this.settings.bindings[id];
        return [
          id,
          !this.settings.enabled || !key
            ? 'disabled'
            : this.active.get(key) === id
              ? 'active'
              : 'unavailable',
        ];
      }),
    ) as ShortcutSnapshot['status'];
    return {
      settings: { ...this.settings, bindings: { ...this.settings.bindings } },
      status,
      notice: this.notice,
    };
  }

  capture(active: boolean): void {
    if (this.disposed || (active && this.busy) || this.capturing === active) return;
    this.backend.setSuspended(active);
    this.capturing = active;
  }

  async apply(raw: unknown): Promise<ApplyResult> {
    if (this.disposed || this.busy)
      return {
        ok: false,
        message: '설정을 준비하거나 저장하는 중입니다. 잠시 후 다시 시도해 주세요.',
      };
    const { settings, errors } = validateSettings(raw);
    if (!settings) return { ok: false, errors, message: '표시된 키 조합을 확인해 주세요.' };
    this.capture(false);
    this.busy = true;
    const desired = this.desired(settings);
    const conflicts: ShortcutErrors = {};
    try {
      for (const [key, action] of desired) {
        if (this.registered.has(key)) continue;
        if (this.register(key)) this.staged.add(key);
        else conflicts[action] = '다른 프로그램에서 사용 중이거나 등록할 수 없는 키입니다.';
      }
      if (Object.keys(conflicts).length) {
        return {
          ok: false,
          errors: conflicts,
          message: '저장하지 않았습니다. 기존 단축키가 계속 적용됩니다.',
        };
      }
      await this.store.write(settings);
      if (this.disposed) return { ok: false, message: '앱이 종료 중입니다.' };
      for (const key of this.registered) {
        if (!desired.has(key)) this.backend.unregister(key);
      }
      this.active = desired;
      this.registered = new Set(desired.keys());
      this.settings = settings;
      this.notice = '';
      this.staged.clear();
      const snapshot = this.snapshot();
      this.emit('change', snapshot);
      return { ok: true, snapshot };
    } catch {
      return {
        ok: false,
        message: '설정을 저장하지 못했습니다. 기존 단축키를 유지합니다. 다시 시도해 주세요.',
      };
    } finally {
      for (const key of this.staged) this.backend.unregister(key);
      this.staged.clear();
      this.busy = false;
    }
  }

  dispose(): void {
    this.disposed = true;
    this.active.clear();
    for (const key of this.registered) this.backend.unregister(key);
    this.registered.clear();
    for (const key of this.staged) this.backend.unregister(key);
    this.staged.clear();
    if (this.capturing) this.backend.setSuspended(false);
    this.capturing = false;
    this.removeAllListeners();
  }

  private desired(settings: ShortcutSettings): Map<string, ShortcutAction> {
    return new Map(
      settings.enabled
        ? SHORTCUT_ACTIONS.filter((action) => settings.bindings[action.id]).map((action) => [
            settings.bindings[action.id],
            action.id,
          ])
        : [],
    );
  }

  private register(key: string): boolean {
    try {
      if (this.backend.isRegistered(key)) return false;
      return this.backend.register(key, () => {
        const action = this.active.get(key);
        if (!this.disposed && !this.capturing && action) this.execute(action);
      });
    } catch {
      return false;
    }
  }
}
