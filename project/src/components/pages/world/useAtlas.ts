import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { atlasBounds, atlasLayer, atlasTile, boundaryLink, campsite, drawAtlas, neighbours, type AtlasTile } from '@/entities/world/campAtlas';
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
  const otherPair = shallowRef<ReturnType<typeof boundaryLink>>();
  const searching = ref(false);
  let screens = pool();
  let container: WorldScreen | undefined;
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
    container = undefined;
    status.value = '';
    otherPair.value = undefined;
    searching.value = false;
  }
  onScopeDispose(reset);

  function prepare(id: number, immediate = false) {
    clearTimeout(intent);
    if (immediate) { screens.preload(id); return; }
    intent = setTimeout(() => screens.preload(id), 85);
  }
  function extend() {
    const tile = active.value, origin = tiles.value[0];
    if (!tile || !container || !origin) return;
    const turn = generation;
    const nearby = neighbours(tile, container);
    if (nearby.incompatible) status.value = 'Часть карт нельзя соединить. Для общей границы нужны две карты 5 × 5 без пересечений объектов.';
    if (!nearby.incompatible && !nearby.neighbours.length && tiles.value.length === 1) {
      status.value = campsite(tile.node) ? 'У этой стоянки нет общей стороны с другой доступной стоянкой.'
        : 'У этого объекта нет общей стороны с другой доступной картой.';
    }
    if (!nearby.neighbours.length && tiles.value.length === 1 && container.navigation && container.map) {
      otherPair.value = boundaryLink(container.navigation.node, container.map);
    }
    let remaining = 0;
    for (const candidate of nearby.neighbours) {
      if (scheduled.has(candidate.id)) continue;
      scheduled.add(candidate.id);
      remaining++;
      if (tiles.value.length === 1) searching.value = true;
      screens.preload(candidate.id, page => {
        if (turn !== generation) return;
        if (--remaining === 0 || page) searching.value = false;
        const next = page && atlasTile(page, origin, candidate);
        if (!next) {
          status.value = 'Не удалось соединить соседнюю карту. Обновите карту, чтобы повторить.';
          return;
        }
        tiles.value = [...tiles.value, next];
      });
    }
  }
  watch(active, tile => {
    if (!tile) return;
    if (tile === tiles.value[0] && !container) warmParent(tile);
    else extend();
    const child = zoomTarget(tile.node, tile.map, 1.8, 1, { x: 0, y: 0 });
    if (child) screens.preload(child);
  }, { flush: 'post' });
  function show(tile: AtlasTile) {
    generation++;
    clearTimeout(intent);
    screens.discardQueue();
    container = undefined;
    status.value = '';
    otherPair.value = undefined;
    searching.value = false;
    scheduled.clear();
    scheduled.add(tile.node.id);
    tiles.value = [tile];
    active.value = tile;
  }
  // Start after the main scene has rendered. A parent read also warms the next zoom out.
  function warmParent(tile: AtlasTile) {
    const turn = generation;
    const { node } = tile;
    const parent = tile.page.navigation?.breadcrumbs.at(-2);
    if (!node.parent_id) return;
    if (!parent || !atlasLayer(parent, node)) { screens.preload(node.parent_id); return; }
    searching.value = true;
    screens.preload(node.parent_id, page => {
      if (turn !== generation) return;
      searching.value = false;
      if (!page?.map || page.navigation?.node.id !== parent.id || page.navigation.node.root_id !== node.root_id) {
        status.value = 'Не удалось загрузить родительскую карту. Обновите карту, чтобы повторить.';
        return;
      }
      container = page;
      extend();
    });
  }
  return { tiles, active, bounds, sceneMap, status, searching, otherPair, prepare, show, reset, read: (id: number) => screens.read(id) };
}
