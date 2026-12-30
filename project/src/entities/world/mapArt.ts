import { campsite, localPoint, tileAt, type AtlasTile } from './campAtlas';
import type { MapPoint } from './coordinates';
import type { WorldNode } from './types';
import { objectKind } from './mapScene';

// The sheet names and rectangles are local. Never interpret a node name, template
// or API field as a file path. The gutters vary slightly between painted rows.
export type Sheet = 'buildings' | 'resources' | 'woodland' | 'realms' | 'frames' | 'worn' | 'civic' | 'courtyard' | 'workshop';
export type Sprite = { sheet: Sheet; box: string };
function sheet(name: Sheet, columns: number[], rows: number[]) {
  return Array.from({ length: 16 }, (_, index): Sprite => {
    const col = index % 4, row = Math.floor(index / 4);
    return { sheet: name, box: [columns[col], rows[row], columns[col + 1] - columns[col], rows[row + 1] - rows[row]].join(' ') };
  });
}
export const court = Array.from({ length: 4 }, (_, i): Sprite => ({
  sheet: 'courtyard', box: [i % 2 * 627, Math.floor(i / 2) * 627, 627, 627].join(' '),
}));
// Image definitions share the scene's 1254-unit viewBox, including the 4×4 item sheet.
export const workshop = sheet('workshop', [0, 313.5, 627, 940.5, 1254], [0, 313.5, 627, 940.5, 1254]);
export const civic = sheet('civic', [0, 314, 627, 941, 1254], [0, 314, 627, 941, 1254]);
const houses = sheet('buildings', [0, 315, 616, 931, 1254], [0, 315, 623, 933, 1254]);
const frames = sheet('frames', [0, 314, 627, 941, 1254], [0, 314, 627, 941, 1254]);
const worn = sheet('worn', [0, 314, 627, 941, 1254], [0, 314, 627, 941, 1254]);
const resources = sheet('resources', [0, 322, 620, 938, 1254], [0, 316, 618, 924, 1254]);
const realms = sheet('realms', [0, 314, 627, 939, 1254], [0, 316, 626, 938, 1254]);
const plants = sheet('woodland', [0, 320, 624, 931, 1254], [0, 314, 614, 907, 1254]);
type Landmark = NonNullable<ReturnType<typeof objectKind>>;
const objects: Record<Landmark, Sprite> = {
  shelter: houses[0], cabin: houses[1], warehouse: houses[2], workshop: houses[3],
  site: houses[4], forge: houses[5], mine: houses[6], kitchen: houses[7],
  greenhouse: houses[8], casino: houses[9], market: houses[10], camp: houses[11],
  town: houses[12], room: houses[13], square: houses[14], drill: houses[15],
  forest: resources[0], stone: resources[1], water: resources[2], meadow: resources[3],
  sand: resources[4], clay: resources[5], garden: resources[6], fire: resources[7],
  trap: resources[8], chest: resources[9], dump: resources[10], planned: resources[11],
  bed: resources[13], estate: resources[15],
};

export function templateArt(kind?: string): Sprite | undefined {
  if (kind === 'mini-storage') return court[0];
  if (kind === 'shelter') return realms[12];
  return kind && Object.prototype.hasOwnProperty.call(objects, kind) ? objects[kind as Landmark] : undefined;
}

const stages = {
  placed: { label: 'Размещена для строительства', icon: 'flag' },
  building: { label: 'Строится', icon: 'hammer' },
  built: { label: 'Построена', icon: 'check-circle' },
  repair: { label: 'Требует починки', icon: 'wrench' },
} as const;
export type BuildStage = keyof typeof stages;

export function buildingStage(node: WorldNode) {
  if (node.type !== 'BUILDING' || node.status === 'archived' || node.status === 'destroyed') return;
  const { condition, max_condition: max, repair_active: repairing } = node.details;
  const strength = typeof condition === 'number' && typeof max === 'number' && max > 0
    ? Math.max(0, Math.min(1, condition / max)) : undefined;
  let stage: BuildStage;
  if (repairing || node.status === 'damaged') stage = 'repair';
  else if (node.status === 'planned') stage = 'placed';
  else if (node.status === 'constructing' || node.status === 'paused') stage = condition === 0 ? 'placed' : 'building';
  else if (node.status === 'active') stage = strength !== undefined && strength < 1 ? 'repair' : 'built';
  else return;
  const label = repairing ? 'Идёт ремонт' : node.status === 'paused' ? 'Строительство на паузе' : stages[stage].label;
  const percent = stage === 'placed' ? 0 : strength === undefined ? undefined : Math.floor(100 * strength);
  return { stage, label, icon: stages[stage].icon, percent };
}

export function objectArt(node: WorldNode, state = buildingStage(node)): Sprite | undefined {
  if (node.status === 'archived') return;
  if (node.type === 'COUNTRY' || node.type === 'REGION') return realms[(node.type === 'COUNTRY' ? 0 : 4) + node.id % 4];
  if (node.status === 'destroyed') return node.type === 'BUILDING' ? resources[12] : undefined;
  if (state?.stage === 'placed' || node.status === 'planned') return resources[11];
  if (node.details.map_kind === 'mini-storage' || node.type === 'CHEST') return court[0];
  const kind = objectKind(node);
  if (kind === 'shelter' || node.details.shelter_instance_id || node.details.building_kind === 'shelter') {
    if (node.portable && !node.details.shelter_instance_id && state?.stage === 'built') return resources[14];
    return realms[state?.stage === 'building' ? 13 : state?.stage === 'repair' ? 14 : 12];
  }
  const object = kind ? objects[kind] : undefined;
  if (state?.stage === 'building' || state?.stage === 'repair') {
    const index = object ? houses.indexOf(object) : -1;
    if (state.stage === 'building') return index < 0 ? houses[4] : frames[index];
    return index < 0 ? object : worn[index];
  }
  if (node.status === 'constructing') return houses[4];
  if (node.type === 'BED') return resources[13];
  return object;
}

// Local coordinates are invariant under atlas shifts. Cell dressing has no ID,
// occupancy or game actions and does not depend on order of network responses.
export function meadowAt(parent: WorldNode, tiles: AtlasTile[] | undefined, point: MapPoint) {
  const tile = tiles?.length ? tileAt(tiles, point) : undefined;
  if (tiles?.length && !tile) return;
  const node = tile?.node ?? parent;
  if (!campsite(node) && node.type !== 'SETTLEMENT' && !(node.type === 'PLOT' && node.details.plot_kind === 'garden')) return;
  return { id: node.id, point: tile ? localPoint(tile, point) : point };
}

export function decorations(id: number, { x, y }: MapPoint, occupied: boolean) {
  let seed = Math.imul(id, 19349663) ^ Math.imul(x, 73856093) ^ Math.imul(y, 83492791);
  function pick(count: number) {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return Math.floor((seed >>> 0) * count / 4294967296);
  }
  const side = pick(2) ? 1 : -1;
  const index = pick(12);
  const props = [{ box: plants[index].box, x: side * 79, y: pick(13) - 6, size: 22 + pick(12) }];
  if (!occupied) {
    const tall = pick(4) === 0;
    const second = tall ? 12 + pick(4) : 4 + pick(8);
    props.push({ box: plants[second].box, x: -side * 58, y: 7, size: tall ? 67 : 36 });
  }
  return props;
}
