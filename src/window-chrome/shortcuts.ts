interface KeyInput {
  key: string;
  control: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

export function shortcutAction(input: KeyInput): string | undefined {
  const key = input.key.toLowerCase();
  if (key === 'f11' && !input.alt && !input.control && !input.meta && !input.shift)
    return 'fullscreen';
  if (!(input.control || input.meta) || input.alt) return;

  if (input.shift) {
    if (key === 'p') return 'pip';
    if (key === 'h') return 'hide';
    if (key === 'z') return 'redo';
    if (key === '+' || key === '=') return 'zoomIn';
    return;
  }
  const actions: Record<string, string> = {
    h: 'home',
    r: 'reload',
    q: 'quit',
    z: 'undo',
    y: 'redo',
    x: 'cut',
    c: 'copy',
    v: 'paste',
    a: 'selectAll',
    '0': 'resetZoom',
    '+': 'zoomIn',
    '=': 'zoomIn',
    '-': 'zoomOut',
  };
  return actions[key];
}

export function menuMnemonic(input: KeyInput): string | undefined {
  if (!input.alt || input.control || input.meta || input.shift) return;
  const groups: Record<string, string> = { a: 'app', e: 'edit', v: 'view', h: 'help' };
  return groups[input.key.toLowerCase()];
}
