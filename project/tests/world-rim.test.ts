import { afterEach, describe, expect, it, vi } from 'vitest';
import { atlasSpace, layerView } from '../src/entities/world/atlasSpace';
import { rowHeight, spacing } from '../src/entities/world/mapScene';
import type { WorldNode } from '../src/entities/world/types';
import { rimEncounter, worldRim } from '../src/entities/world/worldRim';

const root = { id: 1, type: 'WORLD', map: { x: -2, y: -2, width: 5, height: 5 } } as WorldNode;
const nested = Array.from({ length: 4 }, (_, i) => ({
  ...root, id: i + 2, parent_id: i + 1, root_id: 1, type: 'PLOT', coordinates: { x: 0, y: 0 },
} as WorldNode));
const world = atlasSpace([root])!, camp = atlasSpace([root, ...nested])!;
const view = { x: spacing / 2 - 300, y: rowHeight / 2 - 180, width: 600, height: 360 };

afterEach(() => vi.restoreAllMocks());

describe('world perimeter', () => {
  const numbers = (path: string) => path.slice(1, -1).split(/[L,]/).map(Number);
  it('distinguishes an internal camp boundary from the edge of the world', () => {
    expect(worldRim(camp, view, 1)).toBeUndefined();
    expect(worldRim(camp, { ...view, x: view.x + 5 * spacing }, 1)).toBeUndefined();
    const overview = { ...view, x: view.x - 300, y: view.y - 180, width: 1200, height: 720 };
    const edge = worldRim(world, overview, 1)!;
    expect(numbers(edge.outline)).toEqual([expect.closeTo(20), 360, 600, 10, 1180, 360, 600, 710]);
    expect(edge.remaining).toBeGreaterThan(64);
  });

  it.each([[1, 1], [-1, -1], [1, -1], [-1, 1]])('places eyes in the void at screen direction %i, %i', (x, y) => {
    const target = world.limit({ ...view, x: view.x + x * 3 * spacing, y: view.y + y * 3 * rowHeight });
    const edge = worldRim(world, target, 1)!;
    expect(edge.remaining).toBeCloseTo(0);
    const dx = edge.watchPoint.x - target.x - target.width / 2;
    const dy = edge.watchPoint.y - target.y - target.height / 2;
    expect(Math.sign(dx)).toBe(x);
    expect(Math.sign(dy)).toBe(y);
    expect((dx * x - 36) / spacing + (dy * y - 10) / rowHeight).toBeGreaterThan(2 * world.inset);
    // The same edge viewed from a camp must project to exactly the same line.
    const deep = worldRim(camp, layerView(target, 625), 1 / 625)!;
    expect(deep.remaining).toBeCloseTo(0);
    expect(numbers(deep.outline)).toEqual(numbers(edge.outline).map(n => expect.closeTo(n)));
  });

  it('clips the opposite corner and keeps screen coordinates bounded on deep zoom', () => {
    const corner = camp.limit({ ...view, x: 1e9 });
    const edge = worldRim(camp, corner, 1)!;
    expect(edge.remaining).toBeCloseTo(0);
    const coords = numbers(edge.outline);
    // Only the two meeting sides and a cut beyond the left of the screen.
    expect(coords).toHaveLength(6);
    expect(coords.every(n => n >= -40 && n <= 640)).toBe(true);
    expect(Math.max(...coords)).toBeLessThan(400);
    expect(coords.filter(n => n === -40)).toHaveLength(2);
  });
});

it('draws once per entry into visible darkness and never on a redraw', () => {
  const random = vi.fn().mockReturnValueOnce(.5).mockReturnValueOnce(.499999).mockReturnValueOnce(0);
  const approach = rimEncounter(random);
  expect(approach(-20, true)).toBe(false);
  expect(approach(3, false)).toBe(false);
  expect(random).not.toHaveBeenCalled();
  expect(approach(1, true)).toBe(false);
  for (let i = 0; i < 80; i++) expect(approach(i % 3 - 1, true)).toBe(false);
  expect(random).toHaveBeenCalledTimes(1);
  approach(-30, true);
  expect(approach(3, true)).toBe(true);
  expect(approach(10, true)).toBe(false);
  expect(approach(10, false)).toBe(false);
  approach(-Infinity, false);
  expect(approach(0, true)).toBe(true);
  expect(random).toHaveBeenCalledTimes(3);
});

it.each([[299, 304], [369, 355], [840, 625]])('fits the gaze before the stop at %i × %i, including deep views', (w, h) => {
  const scale = Math.min(1, w / (10.6 * spacing), h / (10.6 * rowHeight));
  const centred = { x: spacing / 2 - w / scale / 2, y: rowHeight / 2 - h / scale / 2, width: w / scale, height: h / scale };
  expect(worldRim(world, centred, scale)!.clearance).toBeLessThan(-8);
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
    const moved = { ...centred, x: centred.x + dx * 2 * spacing, y: centred.y + dy * 2 * rowHeight };
    const edge = worldRim(world, moved, scale)!;
    expect(edge.clearance).toBeGreaterThan(0);
    expect(edge.remaining).toBeGreaterThan(0);
    expect(worldRim(camp, layerView(moved, 625), scale / 625)!.clearance).toBeCloseTo(edge.clearance);
    const px = (edge.watchPoint.x - moved.x) * scale, py = (edge.watchPoint.y - moved.y) * scale;
    expect(Math.min(px, w - px)).toBeGreaterThan(38);
    expect(Math.min(py, h - py)).toBeGreaterThan(60);
    expect((Math.abs(px - w / 2) - 36) / spacing + (Math.abs(py - h / 2) - 10) / rowHeight).toBeGreaterThan(scale);
  }
});
