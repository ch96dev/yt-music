import type { Bounds } from '../window-state';

export function restorePipBounds(raw: unknown, areas: Bounds[]): Bounds {
  const preferred = areas[0] || { x: 0, y: 0, width: 1280, height: 800 };
  const candidate = raw as Partial<Bounds> | null;
  const valid =
    candidate &&
    ['x', 'y', 'width', 'height'].every(
      (key) =>
        typeof candidate[key as keyof Bounds] === 'number' &&
        Number.isFinite(candidate[key as keyof Bounds]),
    ) &&
    candidate.width! > 0 &&
    candidate.height! > 0;
  const saved = valid
    ? (candidate as Bounds)
    : {
        x: preferred.x + Math.max(0, preferred.width - 384),
        y: preferred.y + Math.max(0, preferred.height - 248),
        width: 360,
        height: 224,
      };
  const overlap = (area: Bounds) =>
    Math.max(0, Math.min(saved.x + saved.width, area.x + area.width) - Math.max(saved.x, area.x)) *
    Math.max(0, Math.min(saved.y + saved.height, area.y + area.height) - Math.max(saved.y, area.y));
  const area = areas.reduce(
    (best, next) => (overlap(next) > overlap(best) ? next : best),
    preferred,
  );
  const width = Math.round(Math.min(area.width, 640, Math.max(300, saved.width)));
  const height = Math.round(Math.min(area.height, 360, Math.max(212, saved.height)));
  return {
    x: Math.round(Math.max(area.x, Math.min(saved.x, area.x + area.width - width))),
    y: Math.round(Math.max(area.y, Math.min(saved.y, area.y + area.height - height))),
    width,
    height,
  };
}
