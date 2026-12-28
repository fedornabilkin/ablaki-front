import { atPivot, levelBounds, type AtlasSpace } from './atlasSpace';
import type { MapPoint } from './coordinates';
import { rowHeight, spacing, type View } from './mapScene';

// Work in screen pixels. Each side of the projected world is a half-plane
// with an outward normal (±rowHeight, ±spacing), even during layer blending.
export function worldRim(space: AtlasSpace, view: View, scale: number) {
  const b = levelBounds(space.root, space.entry);
  const c = atPivot(view);
  const left = c.x - b.x + .5, bottom = c.y - b.y + .5;
  const right = b.width - left, top = b.height - bottom;
  const nearest = Math.min(left, right, bottom, top);
  if (nearest > (view.width / spacing + view.height / rowHeight) / 4) return;

  const width = view.width * scale, height = view.height * scale;
  const length = Math.hypot(rowHeight, spacing);
  const nx = rowHeight / length, ny = spacing / length;
  const step = 2 * spacing * nx * scale;
  // Clip to just outside the viewport. The full diamond can be millions of
  // pixels wide at close range. Padded cuts never produce a visible stroke.
  const pad = 40;
  const box = [{ x: -pad, y: -pad }, { x: width + pad, y: -pad },
    { x: width + pad, y: height + pad }, { x: -pad, y: height + pad }];
  let polygon = box;
  function cut(x: number, y: number, gap: number) {
    const distance = (p: MapPoint) => (p.x - width / 2) * x + (p.y - height / 2) * y - gap * step;
    const kept: MapPoint[] = [];
    let a = polygon[polygon.length - 1];
    for (const p of polygon) {
      const d = distance(p), previous = distance(a);
      if ((previous > 0) !== (d > 0)) {
        const t = previous / (previous - d);
        kept.push({ x: a.x + t * (p.x - a.x), y: a.y + t * (p.y - a.y) });
      }
      if (d <= 0) kept.push(p);
      a = p;
    }
    polygon = kept;
  }
  cut(-nx, -ny, left);
  cut(nx, ny, right);
  cut(-nx, ny, bottom);
  cut(nx, -ny, top);
  const path = (points: MapPoint[]) => 'M' + points.map(p => p.x + ',' + p.y).join('L') + 'Z';
  const outline = path(polygon);
  return {
    width, height, outline, darkness: path(box) + outline,
    // Use the camera's true limit, not the instant the rim enters the frame.
    remaining: Math.max(0, nearest - space.inset) * step,
    watchPoint: {
      x: view.x + view.width * (nearest === left || nearest === bottom ? .22 : .78),
      y: view.y + view.height * (nearest === left || nearest === top ? .24 : .76),
    },
  };
}

export function rimEncounter() {
  let armed = true, cooldown = 0;
  return (remaining: number, panned: boolean, now: number) => {
    // One roll per approach. Holding against the limit, moving along it or
    // receiving more animation frames must not increase the probability.
    if (remaining > 64) armed = true;
    if (!panned || !armed || remaining > .01) return false;
    armed = false;
    if (now < cooldown || Math.random() >= .02) return false;
    cooldown = now + 5 * 60 * 1000;
    return true;
  };
}
