import { describe, expect, it } from 'vitest';
import { buildingStage, decorations, meadowAt, objectArt } from '../src/entities/world/mapArt';
import { landmark, objectKind } from '../src/entities/world/mapScene';
import type { AtlasTile } from '../src/entities/world/campAtlas';
import { parseWorldNode } from '../src/services/api/world';

const workshop = (status = 'active', condition = 200) => parseWorldNode({
  id: 12, parent_id: 11, root_id: 1, type: 'BUILDING', status, visibility: 'public', child_count: 0,
  name: 'Шалаш у реки', revision: 1, coordinates: { x: 1, y: -2 },
  details: { map_kind: 'workshop', condition, max_condition: 200 }, actions: [],
  permissions: { manage: false, administer: false, storage: false },
});

describe('atlas art', () => {
  it('uses the server kind after renaming, without changing the historical icon or using arbitrary asset names', () => {
    const node = workshop();
    expect(objectKind(node)).toBe('workshop');
    expect(landmark(node)).toBeNull();
    expect(objectArt({ ...node, name: 'Гостиница', label: 'Гостиница' })).toEqual(objectArt(node));
    for (const map_kind of ['__proto__', 'constructor', '../external.webp']) {
      expect(objectArt({ ...node, details: { map_kind } })).toBeUndefined();
    }
    expect(objectArt({ ...node, type: 'PLOT', details: { resource_kind: 'forest-plot' } })?.sheet).toBe('resources');
  });

  it('renders four distinct states of the same building and keeps the actual progress on pause', () => {
    const states = [workshop('constructing', 0), workshop('constructing', 120), workshop(), workshop('active', 80)];
    expect(states.map(n => buildingStage(n)?.stage)).toEqual(['placed', 'building', 'built', 'repair']);
    expect(states.map(n => buildingStage(n)?.percent)).toEqual([0, 60, 100, 40]);
    expect(states.map(n => objectArt(n)?.sheet)).toEqual(['resources', 'frames', 'buildings', 'worn']);
    expect(objectArt(workshop('planned'))).toEqual(objectArt(states[0]));
    expect(objectArt(workshop('paused', 120))).toEqual(objectArt(states[1]));
    expect(buildingStage(workshop('paused', 120))).toMatchObject({ label: 'Строительство на паузе', percent: 60 });
    expect(buildingStage(workshop('damaged'))?.stage).toBe('repair');
    expect(buildingStage({ ...workshop(), details: { repair_active: true } })).toMatchObject({ stage: 'repair', label: 'Идёт ремонт' });
  });

  it('avoids invented progress and never labels ruins, archived sites or beds as completed buildings', () => {
    for (const max_condition of [0, null]) {
      expect(buildingStage({ ...workshop('constructing'), details: { condition: 15, max_condition } })?.percent).toBeUndefined();
    }
    expect(buildingStage(workshop('destroyed'))).toBeUndefined();
    expect(buildingStage(workshop('archived'))).toBeUndefined();
    expect(objectArt(workshop('archived'))).toBeUndefined();
    expect(objectArt(workshop('destroyed'))?.sheet).toBe('resources');
    const bed = { ...workshop(), type: 'BED' as const, details: { unlocked: 0 } };
    expect(buildingStage(bed)).toBeUndefined();
    expect(objectArt(bed)?.sheet).toBe('resources');
    const tent = { ...workshop(), details: { map_kind: 'shelter' } };
    expect(objectArt({ ...tent, portable: true })).not.toEqual(objectArt(tent));
  });

  it('keeps the same decoration in local coordinates across a world shift, without filling unknown land or rooms', () => {
    const node = { ...workshop(), type: 'PLOT' as const, details: { plot_kind: 'campsite' } };
    const tile = { node, offset: { x: 5, y: -5 }, bounds: { x: 3, y: -7, width: 5, height: 5 } } as AtlasTile;
    const point = { x: 1, y: -1 };
    const origin = meadowAt(node, undefined, point)!;
    const shifted = meadowAt(workshop(), [tile], { x: 6, y: -6 })!;
    expect(shifted).toEqual(origin);
    const props = decorations(origin.id, point, false);
    expect(decorations(shifted.id, shifted.point, false)).toEqual(props);
    expect(decorations(origin.id, point, true)).toEqual([props[0]]);
    expect(meadowAt(node, [tile], point)).toBeUndefined();
    expect(meadowAt(workshop(), undefined, point)).toBeUndefined();
  });
});
