import type { MapPoint } from '@/entities/world/coordinates';
import { worldToPixel } from '@/entities/world/coordinates';
import { worldMapIcon, type WorldNode, type WorldScreen } from '@/entities/world/types';

export interface Area { width: number; height: number }
export type View = Area & MapPoint;
export function limitView(area: Area, view: View): View {
  const offset = (v: number, size: number, span: number) => size > span
    ? Math.round((span - size) / 2) : Math.round(Math.max(0, Math.min(v, span - size)));
  return { ...view, x: offset(view.x, view.width, area.width), y: offset(view.y, view.height, area.height) };
}

export function settlementId(value: unknown): number | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value) || Number(value) > 2147483647) {
    throw new Error('Invalid map id');
  }
  return Number(value);
}

// The normal home screen may focus on a room, a house or a campsite.
export function homeSettlement(screen: WorldScreen) {
  const nav = screen.navigation;
  const town = nav?.breadcrumbs.find(node => node.type === 'SETTLEMENT');
  return town && town.id !== nav?.node.id ? town.id : null;
}

export function landmark(node: WorldNode) {
  if (node.status === 'constructing' || node.status === 'planned') return 'site';
  if (node.type === 'REGION' || node.type === 'WORLD') return 'hills';
  if (node.type === 'SETTLEMENT') return 'town';
  if (node.type === 'CHEST' || node.type === 'PLACE') return 'goods';
  if (node.type === 'BED') return 'garden';
  const kind = node.details.building_kind ?? node.details.plot_kind;
  if (kind === 'square') return 'square';
  if (kind === 'garden' || node.extensions?.includes('garden')) return 'garden';
  if (kind === 'market' || node.extensions?.includes('market')) return 'market';
  if (kind === 'mine' || node.extensions?.includes('mine')) return 'mine';
  if (kind === 'warehouse') return 'warehouse';
  if (kind === 'forge') return 'forge';
  if (kind === 'shelter' || node.type === 'PLOT') return 'camp';
  return 'cabin';
}

export const spacing = 156;
export type Marker = MapPoint & { nodes: WorldNode[] };
export function settlementMap(items: WorldNode[]) {
  // The world API has already projected the selected branch into map.items.
  // Leave two cells around the outermost buildings for moving the camera.
  const nodes = items.filter(node => node.status !== 'archived');
  const { x, y } = nodes[0]?.coordinates ?? { x: 0, y: 0 };
  let left = x, right = x, top = y, bottom = y;
  for (const { coordinates: p } of nodes) {
    left = Math.min(left, p.x); right = Math.max(right, p.x);
    top = Math.max(top, p.y); bottom = Math.min(bottom, p.y);
  }
  const span = (range: number, min: number) => Math.max(min, range + 5);
  const columns = span(right - left, 9), rows = span(top - bottom, 5);
  const area = { width: columns * spacing, height: rows * spacing };
  const origin = { minX: left - Math.floor((columns - (right - left)) / 2), maxY: top + Math.floor((rows - (top - bottom)) / 2) };
  const cells = new Map<string, Marker>();
  const entries = nodes.map(node => {
    const { x, y } = worldToPixel(node.coordinates, origin, spacing);
    const key = `${x},${y}`;
    const marker = cells.get(key) ?? { x: x + spacing / 2, y: y + spacing / 2, nodes: [] };
    marker.nodes.push(node);
    cells.set(key, marker);
    return { node, marker, icon: worldMapIcon(node) };
  });
  const first = entries.find(e => e.node.is_here) ?? entries.find(e => e.node.owned_by_me) ?? entries[0];
  return { area, entries, markers: [...cells.values()], first };
}

export function visibleMarkers(markers: Marker[], view: View) {
  return markers.filter(p => p.x >= view.x - spacing / 2 && p.x <= view.x + view.width + spacing / 2
    && p.y >= view.y - spacing / 2 && p.y <= view.y + view.height + spacing / 2);
}
