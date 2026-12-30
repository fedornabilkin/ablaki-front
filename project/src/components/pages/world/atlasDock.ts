import type { Area, View } from '@/entities/world/mapScene';

// The anchor is in viewport pixels. Keep the badge and zoom controls out of
// the selected sprite's corner without moving the camera to make space.
export function dockPosition(p: View, box: Area, rise: number, base: number,
  clip = { top: 0, bottom: p.height }) {
  const pad = 4, maxX = p.width - box.width - pad;
  const left = Math.max(pad, Math.min(maxX, p.x - box.width / 2));
  const above = p.y - rise - pad - box.height, below = p.y + base + pad;
  const levelRight = p.x < p.width / 2 && p.x < 102 + rise && p.y - rise < 45;
  const zoomLeft = p.x > p.width / 2 && p.x > p.width - 151 - rise && p.y + base > p.height - 54;
  const corner = zoomLeft ? 151 : p.width - 151 - box.width;
  // A phone in landscape may have less than two rows of vertical clearance.
  // Only then allow the stack to move just beside the sprite.
  const centred = [left, 103, maxX - 55, corner].filter(x => x === left || (p.x >= x && p.x <= x + box.width));
  const candidates = [...centred, p.x + rise + pad, p.x - rise - pad - box.width];
  let best = { x: left, y: pad, below: false };
  let least = Infinity;
  for (const [index, x] of candidates.entries()) {
    if (x < pad || x > maxX) continue;
    const right = x + box.width;
    const beside = index >= centred.length;
    const badge = levelRight ? right > p.width - 150 : x < 102 || right > p.width - 56;
    const zoom = zoomLeft ? x < 151 : right > p.width - 151;
    const ceiling = Math.max(clip.top + pad, badge ? 45 : pad);
    const floor = Math.min(clip.bottom - pad, p.height - (zoom ? 54 : pad)) - box.height;
    if (floor < ceiling) continue;
    const overlap = beside ? 0 : Math.max(0, Math.min(ceiling - above, below - floor));
    if (overlap < least) {
      const bottom = above < ceiling && below - floor < ceiling - above;
      const y = bottom ? Math.min(floor, Math.max(ceiling, below)) : Math.max(ceiling, Math.min(floor, above));
      best = { x, y, below: bottom };
      least = overlap;
      if (!overlap) break;
    }
  }
  return { ...best, levelRight, zoomLeft, visible: Number.isFinite(least) && p.x >= 0 && p.x <= p.width &&
    p.y >= clip.top && p.y <= clip.bottom };
}
