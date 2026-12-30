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
  // Once the whole gaze fits outside the seam, it can appear before the hard stop.
  // Leave the middle of a small world neutral even when all four corners are dark.
  const insetX = Math.max(48, width * .22), insetY = Math.max(64, height * .24);
  const spaceForEyes = nx * (width / 2 - insetX - 38) + ny * (height / 2 - insetY - 13);
  const approach = Math.min(spaceForEyes, Math.min(b.width, b.height) * step * .38);
  return {
    width, height, outline, darkness: path(box) + outline,
    clearance: approach - nearest * step,
    remaining: Math.max(0, nearest - space.inset) * step,
    watchPoint: {
      x: view.x + (nearest === left || nearest === bottom ? insetX : width - insetX) / scale,
      y: view.y + (nearest === left || nearest === top ? insetY : height - insetY) / scale,
    },
  };
}

export function rimEncounter(random = Math.random) {
  let inside = false;
  return (clearance: number, moved: boolean) => {
    // A small dead band keeps subpixel motion, redraws and lingering on the same side from rerolling.
    if (clearance < -8) inside = false;
    if (inside || !moved || clearance < 0) return false;
    inside = true;
    return random() < .5;
  };
}
