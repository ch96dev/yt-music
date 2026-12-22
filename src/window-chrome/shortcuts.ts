// Handled by whichever text field has focus, including the local search box.
export const EDIT_ACTIONS = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll']);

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
    ',': 'settings',
    f: 'search',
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
