import { occupiesCell, type MapPoint } from './coordinates';
import { campsite } from './campAtlas';
import type { WorldMapData, WorldNode } from './types';

export function canPreviewBuilding(node: WorldNode): boolean {
  return campsite(node) && node.owned_by_me && node.status === 'active' && node.can_contain_nodes !== false
    && !!node.actions?.some(a => a.code === 'build' && a.allowed)
    && !node.actions.some(a => a.code === 'open' && !a.allowed);
}

export function selectedFreeCell(selection: MapPoint[], map: WorldMapData | null): MapPoint | null {
  if (selection.length !== 1 || !map) return null;
  const point = selection[0];
  return map.cells.some(cell => cell.x === point.x && cell.y === point.y && cell.state === 'open')
    && !map.items.some(node => occupiesCell(node, point))
    && !map.equipment_cells?.some(cell => cell.x === point.x && cell.y === point.y) ? point : null;
}
