import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue';
import { atlasBounds, atlasLayer, atlasTile, boundaryLink, campsite, drawAtlas, neighbours, type AtlasTile } from '@/entities/world/campAtlas';
import { accessible, zoomTarget } from '@/entities/world/mapZoom';
import { atlasScreens } from '@/services/atlasScreens';
import { loadWorldScreen } from '@/services/api/world';
import type { WorldScreen } from '@/entities/world/types';
import { useAtlasSpace } from './useAtlasSpace';

export function accessDenied(cause: unknown) {
  const code = (cause as { response?: { status?: number } })?.response?.status;
  return code === 401 || code === 403 || code === 404;
}

export function accessRevoked(page: WorldScreen) {
  return page.capabilities?.world_read === false || (!!page.navigation && !accessible(page.navigation.node));
}

const playerScreen = (id: number) => loadWorldScreen(id, false, true);

export function useAtlas(selectedTile?: () => AtlasTile | undefined, fetchScreen = playerScreen, preloadDetails = true) {
  const pool = () => atlasScreens(fetchScreen);
  let screens = pool();
  const local = shallowRef<AtlasTile[]>([]);
  const gap = ref(false);
  const camera = useAtlasSpace((id, done) => screens.preload(id, done), tile => {
    gap.value = !tile;
    if (tile) active.value = tile;
  }, selectedTile);
  const tiles = computed(() => camera.current.value?.tiles ?? local.value);
  const active = shallowRef<AtlasTile>();
  const bounds = computed(() => camera.current.value?.bounds ?? (local.value.length ? atlasBounds(local.value[0]) : undefined));
  const sceneMap = computed(() => camera.current.value?.map ?? (local.value.length ? drawAtlas(local.value) : undefined));
  const status = ref(''), neighbourInfo = ref('');
  const otherPair = shallowRef<ReturnType<typeof boundaryLink>>();
  const searching = ref(false);
  let container: WorldScreen | undefined;
  let generation = 0;
  let intent: ReturnType<typeof setTimeout> | undefined;
  const scheduled = new Set<number>();

  function reset() {
    generation++;
    clearTimeout(intent);
    screens.dispose();
    screens = pool();
    camera.reset();
    gap.value = false;
    local.value = [];
    active.value = undefined;
    container = undefined;
    neighbourInfo.value = status.value = '';
    otherPair.value = undefined;
    searching.value = false;
  }
  onScopeDispose(reset);

  function prepare(id?: number, immediate = false) {
    clearTimeout(intent);
    if (!preloadDetails || !id || camera.cached(id)) return;
    if (immediate) { screens.preload(id); return; }
    intent = setTimeout(() => screens.preload(id), 85);
  }
  function extend() {
    const tile = active.value, origin = tiles.value[0];
    if (!tile || !container || !origin) return;
    const turn = generation;
    const nearby = neighbours(tile, container);
    if (nearby.incompatible) status.value = 'Часть карт нельзя соединить. Для общей границы нужны две карты 5 × 5 без пересечений объектов.';
    if (!nearby.incompatible && !nearby.neighbours.length && (camera.space.value || tiles.value.length === 1)) {
      neighbourInfo.value = campsite(tile.node) ? 'У этой стоянки нет общей стороны с другой доступной стоянкой.'
        : 'У этого объекта нет общей стороны с другой доступной картой.';
    }
    if (!nearby.neighbours.length && (camera.space.value || tiles.value.length === 1) && container.navigation && container.map) {
      otherPair.value = boundaryLink(container.navigation.node, container.map);
    }
    if (camera.space.value) return;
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
        local.value = [...local.value, next];
      });
    }
  }
  watch(active, (tile, previous) => {
    if (!tile) return;
    // Replacing the active snapshot does not signal a new navigation intent.
    if (previous && tile.offset === previous.offset) { status.value = ''; return; }
    neighbourInfo.value = status.value = '';
    otherPair.value = undefined;
    searching.value = false;
    if (container?.map?.node_id !== tile.node.parent_id) warmParent(tile);
    else extend();
    // In continuous space only user intent (hover, selection or zoom) warms an interior.
    if (!preloadDetails || camera.space.value) return;
    const child = zoomTarget(tile.node, tile.map, 1.8, 1, { x: 0, y: 0 });
    if (child && !camera.cached(child)) screens.preload(child);
  }, { flush: 'post' });
  function show(tile: AtlasTile, seed = false) {
    if (seed) screens.seed(tile.page);
    generation++;
    clearTimeout(intent);
    screens.discardQueue();
    container = undefined;
    neighbourInfo.value = status.value = '';
    otherPair.value = undefined;
    searching.value = false;
    scheduled.clear();
    scheduled.add(tile.node.id);
    gap.value = false;
    const origin = camera.start(tile);
    local.value = [origin];
    active.value = origin;
  }
  // Start after the main scene has rendered. A parent read also warms the next zoom out.
  function warmParent(tile: AtlasTile) {
    const turn = generation;
    const { node } = tile;
    const parent = tile.page.navigation?.breadcrumbs.at(-2);
    if (!node.parent_id) return;
    const cached = camera.cached(node.parent_id);
    if (!parent || !atlasLayer(parent, node)) {
      if (!cached) screens.preload(node.parent_id);
      return;
    }
    if (cached) { container = cached; extend(); return; }
    searching.value = true;
    screens.preload(node.parent_id, page => {
      if (turn !== generation || active.value?.node.parent_id !== parent.id) return;
      searching.value = false;
      if (!page?.map || page.navigation?.node.id !== parent.id || page.navigation.node.root_id !== node.root_id) {
        status.value = 'Не удалось загрузить родительскую карту. Обновите карту, чтобы повторить.';
        return;
      }
      container = page;
      extend();
    });
  }
  async function refreshTile(tile: AtlasTile, changed: Set<number>, current: () => boolean, denied: () => void,
    group?: (ids: Set<number>) => Promise<{ page: WorldScreen; related: Map<number, WorldScreen | null> }>) {
    const turn = generation;
    const valid = () => turn === generation && active.value === tile && current();
    screens.invalidate(tile.node.id);
    for (const id of changed) screens.invalidate(id);
    try {
      const loaded = () => camera.space.value ? camera.loaded.value : local.value;
      const ids = new Set(group ? loaded().map(t => t.node.id) : []);
      if (container?.navigation) ids.add(container.navigation.node.id);
      const { page, related } = group ? await group(ids) : { page: await fetchScreen(tile.node.id), related: undefined };
      if (turn !== generation) return;
      if (accessRevoked(page)) { denied(); return; }
      const fresh = atlasTile(page);
      if (!valid()) return;
      if (!fresh || fresh.node.id !== tile.node.id || fresh.node.root_id !== tile.node.root_id ||
        fresh.node.parent_id !== tile.node.parent_id || fresh.bounds.width !== tile.bounds.width ||
        fresh.bounds.height !== tile.bounds.height) throw new Error('invalid-world-response');
      const children = new Map(fresh.map.items.map(n => [n.id, n]));
      for (const child of tile.map.items) {
        const now = children.get(child.id);
        if (!now || !accessible(now) || now.revision !== child.revision || now.status !== child.status) changed.add(child.id);
      }
      for (const id of changed) screens.invalidate(id);
      const next = { ...fresh, offset: tile.offset, bounds: tile.bounds };
      const replacements = new Map<AtlasTile, AtlasTile>([[tile, next]]);
      if (related?.size) {
        // The city owns the placement. Evict a closed or moved branch from
        // every loaded depth before the camera can reuse its previous tiles.
        const city = tile.node.parent_id && related.get(tile.node.parent_id);
        if (city && city.map && city.navigation?.node.type === 'SETTLEMENT') {
          const cityId = city.navigation.node.id;
          const placed = new Map(city.map.items.map(n => [n.id, n]));
          for (const old of loaded()) {
            const camp = old.page.navigation?.breadcrumbs.find(n => n.parent_id === cityId);
            if (!camp || camp.id === tile.node.id || camp.id < 1) continue;
            const current = placed.get(camp.id);
            if (!current || current.coordinates.x !== camp.coordinates.x || current.coordinates.y !== camp.coordinates.y) {
              related.set(old.node.id, null);
            }
          }
        }
        for (const [id, freshPage] of related) {
          screens.invalidate(id);
          if (freshPage) screens.seed(freshPage);
          else { changed.add(id); scheduled.delete(id); }
          if (container?.navigation?.node.id === id) container = freshPage ?? undefined;
        }
        for (const old of loaded()) {
          const view = related.get(old.node.id);
          if (!view) continue;
          const sibling = atlasTile(view);
          if (sibling) replacements.set(old, { ...sibling, offset: old.offset, bounds: old.bounds });
        }
      }
      if (camera.space.value) camera.replace(tile, next, changed, replacements);
      local.value = local.value.filter(t => related?.get(t.node.id) !== null).map(t => replacements.get(t) ?? t);
      active.value = next;
      if (!camera.space.value && container?.navigation && related?.has(container.navigation.node.id)) extend();
      return next;
    } catch (cause) {
      if (turn === generation && accessDenied(cause)) denied();
      else if (valid()) status.value = 'Не удалось обновить данные карты. Обновите карту.';
    }
  }
  return { tiles, active, geography: camera.loaded, depth: camera.depth, bounds, sceneMap, gap, context: camera.context, hold: camera.hold, space: camera.space, levels: camera.levels, viewport: camera.viewport,
    neighbourInfo, status: computed(() => camera.error.value || (gap.value ? '' : status.value)), searching: computed(() => camera.busy.value || searching.value),
    otherPair, prepare, show, reset, refreshTile, read: (id: number) => screens.read(id) };
}
