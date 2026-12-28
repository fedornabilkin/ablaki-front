import { describe, expect, it } from 'vitest';
import type { AtlasTile } from '../src/entities/world/campAtlas';
import { deposit, edgeShift, landscapeCell } from '../src/entities/world/landscape';
import { objectArt } from '../src/entities/world/mapArt';
import { buildMapScene } from '../src/entities/world/mapScene';
import type { WorldNode } from '../src/entities/world/types';
import { parseTerrain } from '../src/services/api/world';

const camp = { id: 8, type: 'PLOT', root_id: 1, details: { plot_kind: 'campsite' } } as WorldNode;
const bounds = { x: -2, y: -2, width: 5, height: 5 };
const origin = { x: 0, y: 0 };
const grid = buildMapScene([], [], bounds).grid;
const source = { version: 1, tiles: '0123401234012340123401235', survey: [[-2, 0, 100]] };

describe('terrain in the atlas', () => {
  it('accepts pre-migration maps and limits the dimensions, version, biome and survey coordinates', () => {
    expect(parseTerrain(undefined)).toBeUndefined();
    for (const invalid of [{ version: 2 }, { tiles: source.tiles.slice(1) }, { tiles: '6'.repeat(25) },
      { survey: [[-3, 0, 7]] }, { survey: Array(17).fill([-2, 0, 2]) }]) {
      expect(() => parseTerrain({ ...source, ...invalid })).toThrow();
    }
    const land = parseTerrain(source)!;
    expect([deposit(land, bounds), deposit(land, origin), deposit(land, { x: 2, y: 2 })]).toEqual([0, 2, 5]);
  });

  it('anchors deposits, first survey and decoration in the same camp on both sides of a pan', () => {
    const tile = { node: camp, bounds, map: { terrain: parseTerrain(source) }, offset: origin } as AtlasTile;
    const shifted = { ...tile, bounds: { ...bounds, x: 3 }, offset: { x: 5, y: 0 } };
    const a = landscapeCell(grid, [tile], camp, { x: -2, y: 0 }, 4, false);
    const b = landscapeCell({ ...grid, bounds: shifted.bounds }, [shifted], camp, { x: 3, y: 0 }, 4, false);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ material: 0, surveyed: 100, owner: 8 });
    const adjacent = { ...a, material: 2, owner: 9, surveyed: 112 };
    expect(edgeShift(a, adjacent)).toBe(.1);
    expect(edgeShift(adjacent, a)).toBe(-.1);
    expect(edgeShift({ ...a, surveyed: undefined }, adjacent)).toBe(-.1);
    expect(edgeShift(a, { ...adjacent, surveyed: 100 })).toBe(.1);
    expect(edgeShift(a, { ...adjacent, owner: 8 })).toBe(0);
    expect(edgeShift(a, { ...adjacent, material: 0 })).toBe(0);
  });

  it('keeps shadows in purchase order and covers only empty country, region and city slots', () => {
    const shade = (state?: 'open' | 'discovered') => landscapeCell(buildMapScene([], state ? [{ ...origin, state }] : [], bounds).grid,
      [], camp, origin, 4, false).light;
    expect(shade('open')).toBeGreaterThan(shade('discovered'));
    expect(shade('discovered')).toBeGreaterThan(shade());
    const veil = (depth: number, occupied = false) => landscapeCell(grid, [], camp, origin, depth, occupied).veil;
    expect([0, 1, 2, 3, 4].map(d => veil(d))).toEqual([8, 9, 11, undefined, undefined]);
    expect(veil(1, true)).toBeUndefined();
  });

  it('assigns four distinct portraits per level and a separate shelter for all construction stages', () => {
    const portraits = (['COUNTRY', 'REGION'] as const).flatMap(type =>
      [1, 2, 3, 4].map(id => objectArt({ ...camp, type, id })?.box));
    expect(new Set(portraits).size).toBe(8);
    const hut = { ...camp, type: 'BUILDING' as const, portable: true, details: { building_kind: 'house', shelter_instance_id: 7 } };
    const phases = (['constructing', 'active', 'damaged'] as const).map(status => objectArt({ ...hut, status }));
    expect(phases.map(p => p?.sheet)).toEqual(['realms', 'realms', 'realms']);
    expect(new Set(phases.map(p => p?.box)).size).toBe(3);
  });
});
