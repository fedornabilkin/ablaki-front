import { describe, expect, it } from 'vitest';
import type { AtlasTile } from '../src/entities/world/campAtlas';
import { inheritedGround, foliage, deposit, edgeShift, landscapeCell } from '../src/entities/world/landscape';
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
  it('inherits across signed cell addresses and every inner level, preferring the nearest surveyed ancestor', () => {
    const tile = (d: number, x: number, tiles: string) => ({
      offset: { x, y: 0 }, page: { navigation: { breadcrumbs: Array(d + 1) } }, map: { terrain: { tiles } },
    }) as AtlasTile;
    const geography = [tile(3, 0, '4'.repeat(25)), tile(4, -5, source.tiles)];
    for (const d of [5, 6, 7]) {
      const sample = inheritedGround(geography, d), span = 5 ** (d - 4), radius = (span - 1) / 2;
      for (let x = -radius; x <= radius; x++) {
        expect(sample({ x: -4 * span + x, y: radius })).toBe(3);
        expect(sample({ x: -5 * span + x, y: -radius })).toBe(2);
        expect(sample({ x, y: radius })).toBe(4);
      }
    }
    expect(inheritedGround([], 5)(origin)).toBeUndefined();
  });

  it('keeps dense forest on the camp fringe, only low props one level down and none deeper', () => {
    const land = landscapeCell(grid, [], camp, origin, 4, false, 1);
    expect(land.material).toBe(1);
    expect([4, 5, 6, 7].map(d => foliage(land, d))).toEqual(['wild', 'small', 'none', 'none']);
    expect(foliage({ ...land, state: 'open' }, 4)).toBe('sparse');
    expect(foliage({ ...land, occupied: true }, 5)).toBe('none');
  });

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

it('inherits terrain from the actual settlement depth without a country', () => {
  const town = { offset: origin, page: { navigation: { breadcrumbs: Array(3) } }, map: { terrain: source } } as AtlasTile;
  expect(inheritedGround([town], 4)({ x: -25, y: 0 })).toBe(1);
});

it('renders two different server types at one depth independently of tile order', () => {
  const tile = (type: WorldNode['type'], x: number) => ({
    node: { ...camp, type }, map: {}, offset: { x, y: 0 }, bounds: { ...bounds, x: x - 2 },
  }) as AtlasTile;
  const region = tile('REGION', 0), city = tile('SETTLEMENT', 5);
  for (const order of [[region, city], [city, region]]) {
    for (const [t, level] of [[region, 2], [city, 3]] as const) {
      const land = landscapeCell(grid, order, camp, t.offset, 2, false);
      expect(land).toEqual(landscapeCell(grid, [t], camp, t.offset, level, false));
      expect(land.level).toBe(level);
      expect(land.veil).toBe(t === region ? 11 : undefined);
    }
  }
});
