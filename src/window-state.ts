export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface WindowState extends Bounds {
  maximized: boolean;
}

export function restoreWindowState(value: unknown, workAreas: Bounds[]): WindowState {
  const primary = workAreas[0] ?? { x: 0, y: 0, width: 1280, height: 800 };
  const saved = value as Partial<WindowState> | null;
  const valid =
    saved &&
    ['x', 'y', 'width', 'height'].every(
      (key) =>
        typeof saved[key as keyof Bounds] === 'number' &&
        Number.isFinite(saved[key as keyof Bounds]),
    );
  const base = valid
    ? (saved as WindowState)
    : {
        x: primary.x + (primary.width - 1200) / 2,
        y: primary.y + (primary.height - 820) / 2,
        width: 1200,
        height: 820,
        maximized: false,
      };
  const overlap = (area: Bounds) =>
    Math.max(0, Math.min(base.x + base.width, area.x + area.width) - Math.max(base.x, area.x)) *
    Math.max(0, Math.min(base.y + base.height, area.y + area.height) - Math.max(base.y, area.y));
  const area = workAreas.reduce(
    (best, next) => (overlap(next) > overlap(best) ? next : best),
    primary,
  );
  const width = Math.round(Math.min(area.width, Math.max(640, base.width)));
  const height = Math.round(Math.min(area.height, Math.max(480, base.height)));
  return {
    x: Math.round(Math.max(area.x, Math.min(base.x, area.x + area.width - width))),
    y: Math.round(Math.max(area.y, Math.min(base.y, area.y + area.height - height))),
    width,
    height,
    maximized: !!valid && saved.maximized === true,
  };
}
