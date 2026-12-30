import { expect, it } from 'vitest';
import { dockPosition } from '../src/components/pages/world/atlasDock';

it.each([[298, 304], [368, 355], [816, 630]])('keeps the entire caption and row inside %i px, clear of map controls', (width, height) => {
  for (const x of [0, width / 2, width]) for (const y of [0, height / 2, height]) {
    for (const actions of [96, 144, 238]) {
      const box = { width: actions, height: 78 };
      const roof = 111 * width / 1230, base = 43 * width / 1230;
      const pos = dockPosition({ x, y, width, height }, box, roof, base);
      const right = pos.x + actions, bottom = pos.y + box.height;
      expect(pos.x).toBeGreaterThanOrEqual(4);
      expect(right).toBeLessThanOrEqual(width - 4);
      expect(pos.visible).toBe(true);
      const badge = pos.levelRight ? right > width - 150 : pos.x < 102 || right > width - 56;
      const zoom = pos.zoomLeft ? pos.x < 151 : right > width - 151;
      expect(pos.y).toBeGreaterThanOrEqual(badge ? 45 : 4);
      expect(bottom).toBeLessThanOrEqual(height - (zoom ? 54 : 4));
      if (pos.below) expect(pos.y).toBeGreaterThan(y + base);
      else expect(bottom).toBeLessThan(y - roof);
    }
  }
});

it('flips the whole stack with roof height and leaves room for zoom buttons', () => {
  const p = { x: 240, y: 138, width: 300, height: 350 };
  const box = { width: 144, height: 78 };
  expect(dockPosition(p, box, 10, 10).below).toBe(false);
  expect(dockPosition(p, box, 65, 25)).toMatchObject({ below: true, y: 167 });
});

it('avoids the selected corners and flips below a partially scrolled header', () => {
  const p = { x: 42, y: 140, width: 300, height: 350 };
  const box = { width: 144, height: 78 };
  expect(dockPosition({ ...p, y: 22 }, box, 18, 10).levelRight).toBe(true);
  expect(dockPosition({ ...p, x: 289, y: 334 }, box, 18, 10).zoomLeft).toBe(true);
  expect(dockPosition(p, box, 18, 10, { top: 96, bottom: 330 })).toMatchObject({ below: true, visible: true });
  expect(dockPosition(p, box, 18, 10, { top: 160, bottom: 350 }).visible).toBe(false);
});

it('keeps the stack together and off the sprite on a 115 px high landscape map', () => {
  const p = { width: 698, height: 115, x: 314, y: 79 };
  const box = { width: 144, height: 74 };
  const pos = dockPosition(p, box, 14, 7);
  expect(pos.visible).toBe(true);
  expect(pos.y).toBeGreaterThanOrEqual(4);
  expect(pos.y + box.height).toBeLessThanOrEqual(p.height - 4);
  expect(pos.x).toBe(p.x + 14 + 4);
});
