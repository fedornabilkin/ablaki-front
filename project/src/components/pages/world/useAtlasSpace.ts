import { computed, shallowRef } from 'vue';
import type { WorldNode, WorldScreen } from '@/entities/world/types';
import type { MapPoint } from '@/entities/world/coordinates';
import { withinMap } from '@/entities/world/mapSelection';
import { atlasTile, campsite, drawAtlas, standard, tileAt, type AtlasTile } from '@/entities/world/campAtlas';
import { civicTile, civicPlace } from '@/entities/world/civicArt';
import { surveyTile, wildPreview } from '@/entities/world/cellSurvey';
import { accessible } from '@/entities/world/mapZoom';
import {
  above, address, addressKey, atlasSpace, atPivot, blend, childAt, layerView, levelBounds, placeTile, tileAddress, visibleBlocks,
  type Address, type AtlasLevel, type AtlasSpace, type CameraFrame,
} from '@/entities/world/atlasSpace';

const retainedMaps = 36;
type Preload = (id: number, done: (page?: WorldScreen) => void) => void;

function isOverview(node?: WorldNode) {
  return node?.type === 'WORLD' || node?.type === 'COUNTRY' || node?.type === 'REGION' || node?.type === 'SETTLEMENT';
}

// Index pages by their position, not their order of arrival. A visible address
// is resolved one ancestor at a time, using only IDs returned by the reader's API.
export function useAtlasSpace(preload: Preload, focus: (tile?: AtlasTile) => void, selectedTile?: () => AtlasTile | undefined) {
  const space = shallowRef<AtlasSpace>();
  const depthLimit = shallowRef<number>();
  const cityDepth = shallowRef<number>();
  let zoomingIn = false;
  const depth = shallowRef(0);
  const display = computed<AtlasSpace | undefined>(() => {
    if (!space.value || (depthLimit.value === undefined && cityDepth.value === undefined)) return space.value;
    return { ...space.value, depthLimit: depthLimit.value,
      campSide: cityDepth.value === undefined ? undefined : depth.value === cityDepth.value ? 'city' : 'camp' };
  });
  const loaded = shallowRef<AtlasTile[]>([]);
  const subdivisions = shallowRef(new Map<string, AtlasTile>());
  const pending = new Map<number, symbol>(), failed = new Set<number>();
  const sources = new Map<string, WorldNode>();
  const pages = new Map<string, AtlasTile>();
  const lastVisible = new WeakMap<AtlasTile, number>();
  let revision = 0;
  const context = shallowRef<WorldNode[]>([]);
  const error = shallowRef('');
  const busy = shallowRef(false);
  let frame: CameraFrame | undefined;
  let pan: MapPoint | undefined;
  let previousKeys = '';
  let anchor = 0;
  let generation = 0;

  const levels = computed(() => {
    const world = space.value;
    if (!world) return [];
    const result: AtlasLevel[] = [];
    for (let d = Math.max(0, depth.value - 1); d <= Math.min(world.last, depth.value + 1); d++) {
      const tiles = loaded.value.filter(t => t.page.navigation!.breadcrumbs.length === d + 1);
      for (const tile of subdivisions.value.values()) {
        if (tile.page.navigation!.breadcrumbs.length + tile.survey!.path.length === d + 1) tiles.push(tile);
      }
      const bounds = levelBounds(world.root, d);
      const map = tiles.length ? drawAtlas(tiles, bounds)
        : { node_id: 0, items: [], cells: [], bounds, can_expand: false };
      result.push({ depth: d, tiles, bounds, map });
    }
    return result;
  });
  const current = computed(() => levels.value.find(level => level.depth === depth.value));

  function reset() {
    generation++;
    pending.clear();
    failed.clear();
    sources.clear();
    pages.clear();
    subdivisions.value = new Map();
    context.value = [];
    space.value = undefined;
    depthLimit.value = undefined;
    cityDepth.value = undefined;
    zoomingIn = false;
    loaded.value = [];
    error.value = '';
    busy.value = false;
    previousKeys = '';
    frame = undefined;
    pan = undefined;
  }

  function start(tile: AtlasTile) {
    reset();
    const path = tile.page.navigation!.breadcrumbs;
    const world = atlasSpace(path);
    if (!world || path.at(-1)?.id !== tile.node.id || (world.entry && !standard(tile.bounds))) return tile;
    space.value = world;
    depth.value = world.entry;
    anchor = tile.node.id;
    path.forEach((node, i) => sources.set(addressKey(address(path.slice(0, i + 1))), node));
    const placed = placeTile(tile);
    pages.set(addressKey(address(path)), placed);
    loaded.value = [placed];
    return placed;
  }

  function follow() {
    if (!space.value || !frame?.track || !current.value) return;
    const view = layerView(frame.view, 5 ** (depth.value - space.value.entry));
    const cell = ({ x, y }: { x: number; y: number }) => ({ x: Math.floor(x + .5), y: Math.floor(y + .5) });
    let point = cell(atPivot(view, frame.pivot));
    // The cursor can be over the background outside the final world diamond.
    if (!withinMap(point, current.value.bounds)) point = cell(atPivot(view));
    const tile = tileAt(current.value.tiles, point);
    if (!tile) {
      // A gap has no node or actions. Retain the closest *actual* ancestor,
      // including while crossing an empty cell in the next settlement.
      let a = tileAddress(point, depth.value);
      if (!a.depth && context.value.at(-1)?.id !== space.value.root.id) context.value = [space.value.root];
      while (a.depth > 0) {
        a = above(a);
        const parent = pages.get(addressKey(a));
        if (parent) { context.value = parent.page.navigation!.breadcrumbs; break; }
        if (!a.depth && context.value.at(-1)?.id !== space.value.root.id) context.value = [space.value.root];
      }
    }
    focus(tile?.survey?.source ?? tile);
  }

  function update(force = false) {
    const world = space.value;
    if (!frame || !world) return;
    const { view, zoom } = frame;
    const aim = (d: number) => tileAddress(atPivot(layerView(view, 5 ** (d - world.entry)), frame?.pivot), d);
    // Limit only the drawing, never the physical scale or the gesture pivot.
    // Panning across a gap keeps the current layer. A late response must match
    // the current focus before it can reveal an interior.
    // Resolve at most two virtual levels from already loaded parents. This
    // cache lives only for the current viewport and never occupies HTTP slots.
    const visible = new Map<string, AtlasTile>();
    function projection(target: Address, remaining = 2): AtlasTile | undefined {
      const key = addressKey(target);
      if (pages.has(key)) return pages.get(key);
      if (!remaining || !target.depth || sources.has(key)) return;
      if (visible.has(key)) return visible.get(key);
      const parent = projection(above(target), remaining - 1);
      if (!parent) return;
      const previous = subdivisions.value.get(key);
      const tile = previous?.survey?.source === (parent.survey?.source ?? parent) ? previous : surveyTile(parent, target) ?? civicTile(parent, target);
      if (tile) visible.set(key, tile);
      return tile;
    }
    const requested = blend(world, zoom);
    const top = requested.mix > 0 ? requested.high : requested.low;
    let waiting: Address | undefined;
    if (top <= depth.value) depthLimit.value = undefined;
    else if (frame.track && frame.pivot && (zoomingIn || isOverview(pages.get(addressKey(aim(depth.value)))?.node))) {
      let limit: number | undefined;
      for (let d = depth.value; d < top; d++) {
        const parent = projection(aim(d));
        if (!parent || (!parent.survey && !parent.map.exploration?.survey && !isOverview(parent.node) && parent.node.type !== 'BUILDING' && !campsite(parent.node) && !civicPlace(parent))) continue;
        const target = aim(d + 1);
        if (projection(target)?.survey) continue;
        const child = parent.survey ? undefined : childAt(parent, target);
        if (child && pages.get(addressKey(target))?.node.id === child.id) continue;
        if (!child && wildPreview(parent, target)) { limit = d + 1; break; }
        limit = d;
        if (child && zoomingIn) waiting = target;
        break;
      }
      depthLimit.value = limit;
    }
    // Apply the two thresholds only to the actual pair under the pivot.
    const crossing = requested.mix > 0;
    const parent = crossing && pages.get(addressKey(aim(requested.low)))?.node;
    const child = crossing && pages.get(addressKey(aim(requested.high)))?.node;
    cityDepth.value = parent && child && parent.type === 'SETTLEMENT' && child.parent_id === parent.id && campsite(child)
      ? requested.low : undefined;
    const { low, high, mix, active } = blend(display.value!, zoom);
    depth.value = active;
    // During a zoom only the focused camp needs details. Keep normal coverage
    // for pans and once the camera reaches the camp's native scale.
    const desired = frame.pivot && cityDepth.value !== undefined && active === high ? [] : visibleBlocks(world, view, active, pan);
    if (frame.pivot && active) desired.unshift(aim(active));
    if (waiting) desired.unshift(waiting);
    // Warm the other drawing near the scale crossover, not the entire subtree.
    if (mix > 0 && mix < 1) {
      if (active === low) desired.unshift(aim(high));
      else desired.push(...visibleBlocks(world, view, low, pan));
    }
    const signature = desired.map(addressKey).join('|');
    if (!force && previousKeys === signature) return;
    previousKeys = signature;

    const keep = new Set<string>();
    const needs = new Map<number, { node: WorldNode; key: string }>();
    function resolve(target: Address): AtlasTile | undefined {
      const key = addressKey(target);
      keep.add(key);
      const hit = pages.get(key);
      if (hit) {
        // The terrain of empty cells also uses the containing map when available.
        if (target.depth) keep.add(addressKey(above(target)));
        return hit;
      }
      let node = sources.get(key);
      if (!node && target.depth) {
        const parent = resolve(above(target));
        if (parent) {
          const tile = projection(target);
          if (tile) return tile;
          if (!parent.survey) node = childAt(parent, target);
        }
      }
      if (node && accessible(node) && !failed.has(node.id) && !pending.has(node.id)) needs.set(node.id, { node, key });
    }
    for (const target of desired) resolve(target);
    subdivisions.value = visible;
    // Keep the working set and one selected tile by identity. Refresh and
    // account changes can still invalidate it. Never reorder the drawing.
    revision++;
    for (const key of keep) {
      const tile = pages.get(key);
      if (tile) lastVisible.set(tile, revision);
    }
    if (pages.size > retainedMaps) {
      const selected = selectedTile?.();
      const cold = [...pages].filter(([key, t]) => !keep.has(key) && t.node.id !== anchor && t !== selected);
      cold.sort(([, a], [, b]) => (lastVisible.get(a) ?? 0) - (lastVisible.get(b) ?? 0));
      for (const [key] of cold) {
        if (pages.size <= retainedMaps) break;
        pages.delete(key);
      }
    }
    if (loaded.value.length !== pages.size || force) loaded.value = Array.from(pages.values());
    const turn = generation;
    for (const [id, { node, key }] of needs) {
      if (pending.size >= 2) break;
      const ticket = Symbol();
      pending.set(id, ticket);
      preload(id, page => {
        if (turn !== generation || pending.get(id) !== ticket) return;
        pending.delete(id);
        const tile = page && atlasTile(page);
        const path = page?.navigation?.breadcrumbs;
        if (tile && accessible(tile.node) && path && path.at(-1)?.id === node.id && tile.node.id === node.id && tile.node.root_id === world.root.id
          && tile.node.type === node.type && (path.length === 1 || standard(tile.bounds))
          && tile.node.parent_id === node.parent_id && tile.node.status === node.status
          && path[0].id === world.root.id && atlasSpace(path) && addressKey(address(path)) === key) {
          pages.set(key, placeTile(tile));
        } else {
          failed.add(id);
          error.value = 'Не удалось прочитать часть карт. Обновите карту, чтобы повторить.';
        }
        update(true);
        follow();
      });
    }
    busy.value = pending.size > 0;
  }

  function viewport(next: CameraFrame) {
    if (!space.value) return;
    if (next.zoom !== (frame?.zoom ?? 1)) zoomingIn = next.zoom > (frame?.zoom ?? 1);
    if (!frame || !next.track || next.pivot || frame.zoom !== next.zoom) pan = undefined;
    else {
      const a = atPivot(frame.view), b = atPivot(next.view);
      if (a.x !== b.x || a.y !== b.y) pan = { x: b.x - a.x, y: b.y - a.y };
    }
    frame = next;
    update();
    follow();
  }
  function hold() {
    if (frame) frame = { ...frame, track: false };
  }
  function replace(tile: AtlasTile, next: AtlasTile, changed: ReadonlySet<number>,
    replacements: ReadonlyMap<AtlasTile, AtlasTile> = new Map([[tile, next]])) {
    // An old interior may still be in flight when a fresh parent removes access.
    for (const id of changed) pending.delete(id);
    busy.value = pending.size > 0;
    for (const [key, old] of pages) {
      const replacement = replacements.get(old);
      if (replacement) pages.set(key, replacement);
      else if (changed.has(old.node.id)) pages.delete(key);
    }
    for (const [key, source] of sources) {
      // A refreshed child still has its authorised parent in the breadcrumb.
      // Evict the parent map, but keep the ID to reload it when zooming out.
      if (changed.has(source.id)) {
        const parent = next.page.navigation?.breadcrumbs.at(-2);
        if (parent?.id === source.id && accessible(parent)) sources.set(key, parent);
        else sources.delete(key);
      }
    }
    previousKeys = '';
    loaded.value = Array.from(pages.values());
    if (subdivisions.value.size || replacements.size > 1) update(true);
  }
  function cached(id: number) { return loaded.value.find(t => t.node.id === id)?.page; }
  return { space: display, depth, current, loaded, levels, start, reset, viewport, error, busy, cached, replace, hold, context };
}
