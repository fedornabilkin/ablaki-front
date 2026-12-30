import type { MapBounds, WorldNode } from '@/entities/world/types';
import type { ExteriorAddresses } from '@/entities/world/publicAtlasQuery';
import { withinMap } from '@/entities/world/mapSelection';

type Point = { x: number; y: number };
interface Shape extends Point { kind?: string; yard?: { bounds: MapBounds; items: Shape[] } }

const labels: Record<string, string> = {
  shelter: 'Шалаш', cabin: 'Дом', greenhouse: 'Теплица', garden: 'Огород', workshop: 'Мастерская',
  kitchen: 'Кухня', forge: 'Кузница', fire: 'Костёр', warehouse: 'Склад', mine: 'Шахта',
  drill: 'Буровая', forest: 'Лес', meadow: 'Луг', water: 'Источник', stone: 'Камень',
  sand: 'Песок', clay: 'Глина', trap: 'Ловушка', building: 'Постройка',
  estate: 'Усадьба', camp: 'Стоянка', 'mini-storage': 'Мини-склад',
};

function valid(point: Point, bounds: MapBounds) {
  return point && Number.isSafeInteger(point.x) && Number.isSafeInteger(point.y) && withinMap(point, bounds);
}

// Only the public settlement can supply this one level of scenery. No room,
// character, presence, inventory or actionable object is constructed from it.
export function exteriors(raw: unknown, parent: WorldNode, cells: Point[], keys: ExteriorAddresses, focus?: number) {
  const items: WorldNode[] = [];
  const children: WorldNode[] = [];
  let yard: WorldNode | undefined;
  if (!Array.isArray(raw) || raw.length > 500 || !parent.map) return { items, yard, children };
  const open = new Set(cells.map(p => p.x + ',' + p.y));
  function shape(row: Shape, container: WorldNode, bounds?: MapBounds): WorldNode {
    const kind = bounds ? 'camp' : typeof row.kind === 'string' && Object.hasOwn(labels, row.kind) ? row.kind : null;
    const label = bounds ? 'Стоянка' : kind ? labels[kind] : 'Закрытый объект';
    return {
      id: keys.key(container.id, row.x, row.y, !!bounds), root_id: parent.root_id, parent_id: container.id,
      label, name: label, type: bounds ? 'PLOT' : 'PLACE', code: '', status: 'active',
      coordinates: { x: row.x, y: row.y }, footprint: null, map: bounds,
      visibility: 'public', revision: 0, portable: false, owned_by_me: false,
      child_count: 0, descendant_count: 0, population_total: 0,
      actions: bounds ? [] : [{ code: 'open', allowed: false, reasons: [] }],
      permissions: { manage: false, administer: false, storage: false },
      details: { exterior: true, map_kind: kind, plot_kind: bounds ? 'campsite' : null },
    };
  }
  for (const row of raw as Shape[]) {
    if (!valid(row, parent.map) || !open.has(row.x + ',' + row.y)) continue;
    const b = row.yard?.bounds;
    const isCamp = parent.type === 'SETTLEMENT' && b?.width === 5 && b.height === 5
      && Number.isSafeInteger(b.x) && Number.isSafeInteger(b.y)
      && Array.isArray(row.yard?.items) && row.yard.items.length <= 25;
    const outer = shape(row, parent, isCamp ? { x: b.x, y: b.y, width: 5, height: 5 } : undefined);
    items.push(outer);
    if (outer.id === focus && outer.map && row.yard) {
      yard = outer;
      for (const item of row.yard.items) if (valid(item, outer.map)) children.push(shape(item, outer));
      yard.child_count = children.length;
    }
  }
  return { items, yard, children };
}
