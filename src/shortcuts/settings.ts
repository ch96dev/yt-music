import { isAppShortcut, normalizeCombination } from './key-combination';

export const SHORTCUT_ACTIONS = [
  { id: 'toggle', label: '재생 / 일시정지', defaultKey: 'Control+Alt+Space' },
  { id: 'previous', label: '이전 곡', defaultKey: 'Control+Alt+Left' },
  { id: 'next', label: '다음 곡', defaultKey: 'Control+Alt+Right' },
  { id: 'volumeUp', label: '음량 5% 높이기', defaultKey: 'Control+Alt+Up' },
  { id: 'volumeDown', label: '음량 5% 낮추기', defaultKey: 'Control+Alt+Down' },
] as const;

export type ShortcutAction = (typeof SHORTCUT_ACTIONS)[number]['id'];
export type Bindings = Record<ShortcutAction, string>;
export type ShortcutErrors = Partial<Record<ShortcutAction, string>>;

export interface ShortcutSettings {
  version: 1;
  enabled: boolean;
  bindings: Bindings;
}

export interface ShortcutSnapshot {
  settings: ShortcutSettings;
  status: Record<ShortcutAction, 'active' | 'disabled' | 'unavailable'>;
  notice: string;
}

export type ApplyResult =
  | { ok: true; snapshot: ShortcutSnapshot }
  | { ok: false; message: string; errors?: ShortcutErrors };

export function defaultSettings(): ShortcutSettings {
  return {
    version: 1,
    enabled: true,
    bindings: Object.fromEntries(
      SHORTCUT_ACTIONS.map((action) => [action.id, action.defaultKey]),
    ) as Bindings,
  };
}

export function validateSettings(raw: unknown): {
  settings?: ShortcutSettings;
  errors: ShortcutErrors;
} {
  const errors: ShortcutErrors = {};
  if (!raw || typeof raw !== 'object') return { errors };
  const candidate = raw as Partial<ShortcutSettings>;
  if (
    candidate.version !== 1 ||
    typeof candidate.enabled !== 'boolean' ||
    !candidate.bindings ||
    typeof candidate.bindings !== 'object'
  )
    return { errors };
  const bindings = {} as Bindings;
  const occupied = new Map<string, ShortcutAction>();
  for (const { id } of SHORTCUT_ACTIONS) {
    const value = candidate.bindings[id];
    if (typeof value !== 'string') {
      errors[id] = '키 조합을 다시 지정해 주세요.';
      continue;
    }
    if (!value.trim()) {
      bindings[id] = '';
      continue;
    }
    const normalized = normalizeCombination(value);
    if (!normalized) {
      errors[id] = 'Ctrl·Alt·Win과 함께 사용할 키를 지정해 주세요.';
      continue;
    }
    if (isAppShortcut(normalized)) {
      errors[id] = '앱 메뉴에서 사용하는 단축키입니다. 다른 키를 지정해 주세요.';
      continue;
    }
    bindings[id] = normalized;
    const previous = occupied.get(normalized);
    if (previous) {
      errors[id] = errors[previous] = '다른 재생 동작과 같은 키를 사용할 수 없습니다.';
    }
    occupied.set(normalized, id);
  }
  if (Object.keys(errors).length) return { errors };
  return { settings: { version: 1, enabled: candidate.enabled, bindings }, errors };
}
