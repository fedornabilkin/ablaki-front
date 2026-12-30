import { hasCentre, scenePoint, type AtlasTile } from './campAtlas';
import { accessible } from './mapZoom';
import { withinMap } from './mapSelection';
import type { CharacterLocation } from '@/services/api/worldPresence';

// Only anchor a pin to a real object on the current drawing. A virtual subdivision
// shares its source ID but does not locate a character within its 25 cells.
export function atlasPosition(tiles: AtlasTile[], location: CharacterLocation) {
  if (location.journey || !location.node_id) return;
  const path = location.map_path ?? [location.node_id];
  for (const tile of tiles) {
    if (tile.survey || !accessible(tile.node)) continue;
    const parent = path.indexOf(tile.node.id);
    const child = parent >= 0 ? path[parent + 1] : location.map_path ? undefined : location.node_id;
    const n = child && tile.map.items.find(n => n.id === child && n.parent_id === tile.node.id);
    if (n && accessible(n)) {
      const point = scenePoint(tile, n.coordinates);
      if (withinMap(point, tile.bounds)) return { point, id: n.id, label: n.label };
    }
    if (parent >= 0 && !child && hasCentre(tile)) return { point: tile.offset, id: tile.node.id, label: tile.node.label };
  }
}
