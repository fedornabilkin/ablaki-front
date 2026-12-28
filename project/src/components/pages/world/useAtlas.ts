import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { atlasBounds, atlasTile, campsite, drawAtlas, neighbours, type AtlasTile } from '@/entities/world/campAtlas';
import { zoomTarget } from '@/entities/world/mapZoom';
import { atlasScreens } from '@/services/atlasScreens';
import { loadWorldScreen } from '@/services/api/world';
import type { WorldScreen } from '@/entities/world/types';

const pool = () => atlasScreens(id => loadWorldScreen(id, false, true));

export function useAtlas() {
  const tiles = shallowRef<AtlasTile[]>([]);
  const active = shallowRef<AtlasTile>();
  const bounds = computed(() => tiles.value.length ? atlasBounds(tiles.value[0]) : undefined);
  const sceneMap = computed(() => tiles.value.length ? drawAtlas(tiles.value) : undefined);
  const status = ref('');
  let screens = pool();
  let settlement: WorldScreen | undefined;
  let generation = 0;
  let intent: ReturnType<typeof setTimeout> | undefined;
  const scheduled = new Set<number>();

  function reset() {
    generation++;
    clearTimeout(intent);
    screens.dispose();
    screens = pool();
    tiles.value = [];
    active.value = undefined;
    settlement = undefined;
    status.value = '';
  }
  onScopeDispose(reset);

  function prepare(id: number, immediate = false) {
    clearTimeout(intent);
    if (immediate) { screens.preload(id); return; }
    intent = setTimeout(() => screens.preload(id), 85);
  }
  function extend() {
    const tile = active.value, origin = tiles.value[0];
    if (!tile || !settlement || !origin) return;
    const turn = generation;
    const nearby = neighbours(tile, settlement);
    if (nearby.incompatible) status.value = 'Границы стоянок не совпадают. Откройте соседнюю стоянку через поселение.';
    if (!nearby.incompatible && !nearby.neighbours.length && tiles.value.length === 1) {
      status.value = 'У этой стоянки нет общей границы с другой доступной стоянкой.';
    }
    for (const candidate of nearby.neighbours) {
      if (scheduled.has(candidate.id)) continue;
      scheduled.add(candidate.id);
      screens.preload(candidate.id, page => {
        if (turn !== generation) return;
        const next = page && atlasTile(page, origin, candidate);
        if (!next) {
          status.value = 'Не удалось соединить соседнюю стоянку. Обновите карту, чтобы повторить.';
          return;
        }
        tiles.value = [...tiles.value, next];
      });
    }
  }
  watch(active, tile => {
    if (!tile) return;
    if (tile === tiles.value[0] && !settlement) warmParent(tile);
    else extend();
    const child = zoomTarget(tile.node, tile.map, 1.8, 1, { x: 0, y: 0 });
    if (child) screens.preload(child);
  }, { flush: 'post' });
  function show(tile: AtlasTile) {
    generation++;
    clearTimeout(intent);
    screens.discardQueue();
    settlement = undefined;
    status.value = '';
    scheduled.clear();
    scheduled.add(tile.node.id);
    tiles.value = [tile];
    active.value = tile;
  }
  // Start after the main scene has rendered. A parent read also warms the next zoom out.
  function warmParent(tile: AtlasTile) {
    const turn = generation;
    const { node } = tile;
    if (node.parent_id) screens.preload(node.parent_id, parent => {
      if (turn !== generation || !campsite(node)) return;
      if (!parent?.map) { status.value = 'Не удалось загрузить границы поселения. Обновите карту, чтобы повторить.'; return; }
      settlement = parent;
      extend();
    });
  }
  return { tiles, active, bounds, sceneMap, status, prepare, show, reset, read: (id: number) => screens.read(id) };
}
