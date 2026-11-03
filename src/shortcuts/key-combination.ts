import { shortcutAction } from '../window-chrome/shortcuts';

const MODIFIERS = ['Control', 'Alt', 'Shift', 'Super'];
const KEY_NAMES = [
  'Space',
  'Left',
  'Right',
  'Up',
  'Down',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Backspace',
  'Delete',
  'Insert',
  'Return',
  'Tab',
  'Escape',
  'Plus',
  '-',
  '=',
];

export function normalizeCombination(raw: string): string | undefined {
  if (raw.length > 80) return;
  const aliases: Record<string, string> = {
    ctrl: 'Control',
    control: 'Control',
    alt: 'Alt',
    shift: 'Shift',
    win: 'Super',
    meta: 'Super',
    super: 'Super',
  };
  const parts = raw.split('+').map((part) => part.trim());
  const rawKey = parts.pop();
  if (!rawKey) return;
  const modifiers = parts.map((part) => aliases[part.toLowerCase()]);
  if (modifiers.some((part) => !part) || new Set(modifiers).size !== modifiers.length) return;
  const key =
    KEY_NAMES.find((key) => key.toLowerCase() === rawKey.toLowerCase()) ||
    (/^[a-z0-9]$/i.test(rawKey) ? rawKey.toUpperCase() : undefined) ||
    (/^f([1-9]|1[0-9]|2[0-4])$/i.test(rawKey) ? rawKey.toUpperCase() : undefined);
  if (!key) return;
  if (!modifiers.some((modifier) => modifier !== 'Shift') && !/^F(1[3-9]|2[0-4])$/.test(key))
    return;
  return [...MODIFIERS.filter((modifier) => modifiers.includes(modifier)), key].join('+');
}

export function isAppShortcut(combination: string): boolean {
  const parts = combination.split('+');
  const key = parts.pop()!;
  const input = {
    key: key === 'Plus' ? '+' : key === 'Space' ? ' ' : key,
    control: parts.includes('Control'),
    alt: parts.includes('Alt'),
    shift: parts.includes('Shift'),
    meta: parts.includes('Super'),
  };
  return !!shortcutAction(input);
}

export function displayCombination(combination: string): string {
  return combination.replace(/Control/g, 'Ctrl').replace(/Super/g, 'Win');
}

export function combinationFromKey(event: {
  code: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}): string | undefined {
  const names: Record<string, string> = {
    Space: 'Space',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    Enter: 'Return',
    Backspace: 'Backspace',
    Delete: 'Delete',
    Insert: 'Insert',
    Home: 'Home',
    End: 'End',
    PageUp: 'PageUp',
    PageDown: 'PageDown',
    Tab: 'Tab',
    Equal: '=',
    Minus: '-',
  };
  const key =
    names[event.code] ||
    (/^Key[A-Z]$/.test(event.code) ? event.code.slice(3) : undefined) ||
    (/^Digit[0-9]$/.test(event.code) ? event.code.slice(5) : undefined) ||
    (/^F([1-9]|1[0-9]|2[0-4])$/.test(event.code) ? event.code : undefined);
  if (!key) return;
  return normalizeCombination(
    [
      ...(event.ctrlKey ? ['Control'] : []),
      ...(event.altKey ? ['Alt'] : []),
      ...(event.shiftKey ? ['Shift'] : []),
      ...(event.metaKey ? ['Super'] : []),
      key,
    ].join('+'),
  );
}
