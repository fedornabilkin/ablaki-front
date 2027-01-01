<script lang="ts">
let nextScene = 0;
</script>
<script setup lang="ts">
import { faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { sheets } from '@/entities/world/artSheets';
import { computed, inject, ref, shallowRef, watchEffect, watch, onMounted, onScopeDispose } from 'vue';
import type { MapPoint } from '@/entities/world/coordinates';
import { buildingStage, decorations, meadowAt, objectArt, type Sheet } from '@/entities/world/mapArt';
import { useLandscapeLoader, landscapeKey, paintLandscape } from './paintLandscape';
import WorldFigures from './WorldFigures.vue';
import StallAwning from './StallAwning.vue';
import { civicCell, civicPlace, furnishing, service } from '@/entities/world/civicArt';
import { atlasWorkKey, displayedProgress, useWorkTools } from './atlasWork';
import { describeAttention } from '@/entities/world/mapSignals';
import meadow from '@/assets/world/terrain/meadow.webp';
import { layerView } from '@/entities/world/atlasSpace';
import type { WorldNode } from '@/entities/world/types';
import type { BoardProps } from './WorldMapBoard.vue';
import { landscapeLayer } from '@/entities/world/landscape';
import { campSigns, hasCentre, campsite, localPoint, tileAt } from '@/entities/world/campAtlas';
import { lockedBed } from '@/entities/world/mapZoom';
import { mapPick, withinMap, type MapPick } from '@/entities/world/mapSelection';
import { diamond, landmark, markerDetails, objectKind, plotAt, plotOutline, plotCenter, plotPaths, sceneIcon, spacing, visibleMarkers, type Marker, type PlotGrid, type View } from '@/entities/world/mapScene';

const props = defineProps<{ interactive?: boolean; overview?: boolean; depth?: number; markers: Map<string, Marker>; view: View; factor?: number; scale: number; selected?: number; grid?: PlotGrid; selection?: MapPoint[]; board?: BoardProps; outline?: MapPoint[] }>();
const emit = defineEmits<{ choose: [id: number, mode: MapPick]; plot: [point: MapPoint, mode: MapPick] }>();
const prefix = `world-map-${++nextScene}-`;
const focused = ref<number>();
const hovered = ref<number>();
const hoverCell = ref<string>();
const focusCell = ref<string>();
const selectedCell = computed(() => {
  const p = props.selection?.[0];
  return p && p.x + ',' + p.y;
});
function visibleCell(key: string) {
  return key === selectedCell.value || key === focusCell.value || key === hoverCell.value;
}
function clearHover() {
  hovered.value = undefined;
  hoverCell.value = undefined;
}
function hover(e: PointerEvent) {
  if (e.pointerType === 'touch' || e.buttons) return clearHover();
  const target = (e.target as Element).closest<SVGElement>('[data-node-id], [data-source-id], [data-caption]')?.dataset;
  hovered.value = Number(target?.nodeId ?? target?.sourceId) || undefined;
  hoverCell.value = target?.caption;
  if (!target && props.grid && props.board) {
    const matrix = (e.currentTarget as SVGSVGElement).getScreenCTM();
    if (!matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const cell = plotAt(props.grid, { x: p.x + offset.value.x, y: p.y + offset.value.y });
    if (cell) hoverCell.value = cell.x + ',' + cell.y;
  }
}
watch(() => props.board?.node?.id, clearHover);

// A change of opacity alone should not rebuild SVG paths during a zoom.
const view = computed(() => props.factor ? layerView(props.view, props.factor) : props.view);
// Keep SVG coordinates small on sparse maps without moving every marker on each pan.
const frame = computed(() => ({ x: view.value.x % 1024, y: view.value.y % 1024 }));
const offset = computed(() => ({ x: view.value.x - frame.value.x, y: view.value.y - frame.value.y }));
const paths = computed(() => props.grid && plotPaths(props.grid, view.value, offset.value));
// The historic node page still uses the original icon-only board.
const painted = computed(() => props.overview && !!props.board);
const loaded = ref<Partial<Record<Sheet | 'grass', boolean>>>({});
const surface = ref<HTMLCanvasElement>();
const fallback = ref(typeof Image === 'undefined');
const loadLandscape = inject(landscapeKey, useLandscapeLoader, true);
const art = shallowRef<Awaited<ReturnType<typeof loadLandscape>>>();
// Drop the scene's reference to the shared patch cache as soon as the layer leaves.
onScopeDispose(() => { art.value = undefined; });
const textures = computed(() => painted.value && landscapeLayer(props.board?.tiles, props.depth, props.board?.node).textures);
onMounted(() => {
  if (typeof Image === 'undefined') return;
  // At one depth a late tile can introduce another type, even without a zoom.
  watch(textures, (needed, _, cleanup) => {
    if (!needed) return;
    let current = true;
    cleanup(() => { current = false; });
    loadLandscape(needed).then(images => {
      if (current) art.value = images;
    }).catch(() => { if (current) fallback.value = true; });
  }, { immediate: true });
});
watchEffect(() => {
  if (art.value && surface.value && props.grid && props.board) {
    paintLandscape(surface.value, art.value, props.board, props.grid, view.value, props.scale, props.depth);
  }
}, { flush: 'post' });
const terrain = computed(() => {
  const board = props.board;
  if (!fallback.value || props.depth !== undefined || art.value || !painted.value || !board || !paths.value || !board.node) return;
  let grass = '';
  const dressing = [];
  for (const { cell, state, x, y } of paths.value.cells) {
    if (state !== 'open') continue;
    const plot = meadowAt(board.node, board.tiles, cell);
    if (!plot) continue;
    grass += `M${x} ${y}${diamond}`;
    if (props.scale < .16 || board.equipment(cell)) continue;
    for (const d of decorations(plot.id, plot.point, board.occupied(cell))) {
      dressing.push({ x: x + d.x - d.size / 2, y: y + d.y - d.size * .75, size: d.size, box: d.box });
    }
  }
  return { grass, dressing };
});
const footprints = computed(() => props.board?.map.items.filter(n => n.status !== 'archived' && n.footprint?.length));
// The atlas selects an object by its anchor, but the visible selection covers its entire server outline.
const selectedFootprint = computed(() => painted.value && props.selected && props.selection?.length === 1
  ? footprints.value?.find(n => n.id === props.selected && (n.footprint?.length ?? 0) >= 3)
  : undefined);
const selectedPlots = computed(() => {
  const grid = props.grid;
  if (!grid || selectedFootprint.value) return [];
  return (props.selection ?? []).map(p => {
    const { x, y } = plotCenter(grid, p);
    return { x: x - offset.value.x, y: y - offset.value.y };
  });
});
const selectedPath = computed(() => selectedPlots.value.map(({ x, y }) => `M${x} ${y}${diamond}`).join(''));
const placement = computed(() => {
  const board = props.board;
  if (!painted.value || !board?.placementPreview || props.selection?.length !== 1 || props.selected || !paths.value) return;
  const bounds = board.tiles?.find(t => t.node.id === board.node.id)?.bounds;
  if (!bounds || !withinMap(props.selection[0], bounds)) return;
  let taken = '', blocked = '';
  for (const { cell, x, y, state } of paths.value.cells) {
    if (!withinMap(cell, bounds)) continue;
    if (state !== 'open') blocked += `M${x} ${y}${diamond}`;
    else if (board.occupied(cell)) taken += `M${x} ${y}${diamond}`;
  }
  return { taken, blocked };
});
function polygon(points: MapPoint[]) {
  const grid = props.grid;
  if (!grid) return '';
  return points.map(p => {
    const { x, y } = plotCenter(grid, { x: p.x - .5, y: p.y - .5 });
    return `${x - offset.value.x},${y - offset.value.y}`;
  }).join(' ');
}
function local(point: MapPoint) {
  const tiles = props.board?.tiles;
  const tile = tiles && tileAt(tiles, point);
  return tile ? localPoint(tile, point) : point;
}
const borders = computed(() => {
  const tiles = props.board?.tiles;
  if (!tiles || (tiles.length < 2 && !props.grid?.continuous)) return [];
  return tiles.map(({ node, bounds: b }) => ({
    id: node.id, key: node.id + '/' + b.x + '/' + b.y, label: node.label,
    points: polygon(plotOutline(b, { x: b.x + b.width - 1, y: b.y + b.height - 1 })),
  }));
});
function position(point: MapPoint) {
  const c = plotCenter(props.grid!, point);
  return 'translate(' + (c.x - offset.value.x) + ' ' + (c.y - offset.value.y) + ')';
}
const signs = computed(() => painted.value && props.grid ? campSigns(props.board?.tiles ?? []) : []);
// Mirror the planks along the two isometric axes. The foot stays on the seam.
const posts = computed(() => signs.value.map(s => {
  const p = plotCenter(props.grid!, s);
  return { x: p.x - offset.value.x, y: p.y - offset.value.y, angle: s.angle };
}));
const centres = computed(() => !painted.value || !props.grid ? [] : (props.board?.tiles ?? []).flatMap(t => {
  if (!hasCentre(t)) return [];
  const sprite = objectArt(t.node, buildingStage(t.node));
  const selected = props.selection?.some(p => p.x === t.offset.x && p.y === t.offset.y);
  return [{ node: t.node, sprite, point: t.offset, selected }];
}));
const streets = computed(() => {
  const board = props.board;
  if (!board || !painted.value || !paths.value || !board.tiles?.length) return;
  const places = board.tiles.map(civicPlace).filter(p => p !== undefined);
  if (!places.length) return;
  let stones = '', earth = '';
  const propsOnMap = [];
  for (const { cell, x, y } of paths.value.cells) {
    const place = places.find(p => withinMap(cell, p.bounds));
    if (!place) continue;
    const scene = civicCell(place, cell);
    if (!scene) continue;
    const path = 'M' + x + ' ' + y + diamond;
    if (scene.paved) stones += path;
    if (place.kind === 'dump') earth += path;
    if (scene.decor && (place.parcel || props.scale >= .14) && !board.occupied(cell) && !board.equipment(cell)) {
      propsOnMap.push({ ...scene.decor, cell, x: x + scene.decor.dx, y: y + scene.decor.dy, key: cell.x + ',' + cell.y });
    }
  }
  return { stones, earth, propsOnMap: propsOnMap.sort((a, b) => a.y - b.y) };
});
// A single staggered stone pattern stays fixed in scene coordinates across SVG rebases.
const paving = ['#b2a28a', '#a59786', '#b9ae98', '#998d80', '#b5a995', '#aa9e8d', '#a19588', '#c2b49d',
  '#a89d8e', '#b7ab96', '#b1a693', '#a29b90', '#b1a18c', '#9c9387', '#bfb39f', '#a99d8d'];
const annotations = computed(() => {
  const board = props.board;
  if (!board || !paths.value) return [];
  return paths.value.cells.flatMap(({ cell, x, y, state }) => {
    const key = `${cell.x},${cell.y}`, item = board.equipment(cell);
    if (!item && board.occupied(cell)) return [];
    const explore = state === 'closed' && !item && board.canExploreCell(cell);
    if (state === 'closed' && !explore && !item) return [];
    const free = !item && state === 'open';
    const purchase = painted.value && !item && state === 'discovered';
    const icon = item ? item.icon || 'cube' : !painted.value && explore ? 'search' : '';
    const price = !painted.value && !item && state === 'discovered' ? board.cellPrice(cell) : '';
    const hint = item ? item.name || 'Предмет' : free ? 'Свободно' : explore ? 'Можно исследовать' : 'К покупке';
    const label = item ? hint : price ? price + ' Cr' : state === 'discovered' ? hint : '';
    const p = local(cell);
    const sprite = painted.value && item && props.scale >= .14 ? furnishing(item) : undefined;
    return [{ key, x, y, icon, sprite, label, free, purchase, price, hint, title: `Ячейка ${p.x}, ${p.y} · ${hint}` }];
  });
});

// Measure only displayed captions. SVG text remains in screen pixels after zoom settles.
const metrics = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
const font = '600 12px Inter, system-ui, sans-serif';
if (metrics) metrics.font = font;
function caption(name: string, suffix: string) {
  const width = (s: string) => metrics?.measureText(s + suffix).width ?? s.length * 7;
  const max = spacing * Math.max(props.overview ? 1.15 : 1, props.scale) - 12;
  if (width(name) > max) {
    const chars = Array.from(name);
    let lo = 0, hi = chars.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (width(chars.slice(0, mid).join('') + '…') <= max) lo = mid;
      else hi = mid;
    }
    name = chars.slice(0, lo).join('') + '…';
  }
  return name + suffix;
}
// Include roofs and props just outside the viewport while panning.
const markerView = computed(() => {
  const v = view.value;
  return painted.value ? { x: v.x - 80, y: v.y - 60, width: v.width + 160, height: v.height + 160 } : v;
});
// A busy neighbour entering the camera must not resize the houses of a small camp.
const smallCamps = computed(() => new Set(props.board?.tiles
  ?.filter(t => t.node.type === 'PLOT' && objectKind(t.node) === 'camp' && t.map.items.length <= 5).map(t => t.node.id)));
const panel = inject(atlasWorkKey, undefined);
function progressFor(node: WorldNode) {
  return displayedProgress(node, panel?.value);
}
const signals = computed(() => new Map(props.board?.tiles?.flatMap(t =>
  (t.map.attention ?? []).map(a => [a.id, describeAttention(a)] as const))));
const visible = computed(() => visibleMarkers(props.markers, markerView.value).map(marker => {
  const index = marker.nodes.findIndex(n => n.id === props.selected);
  const board = props.board;
  const here = marker.nodes.find(n => board?.locationId === undefined ? n.is_here : n.id === board.locationId);
  const node = marker.nodes[index] ?? here ?? marker.nodes[0];
  const coordinates = local(node.coordinates);
  const details = board && markerDetails({ ...node, coordinates }, board.node, board.presence, here === node, painted.value);
  const kind = landmark(node);
  const stage = painted.value ? buildingStage(node) : undefined;
  const sprite = painted.value ? objectArt(node, stage) : undefined;
  const target = index < 0 ? node : marker.nodes[index + 1] ?? marker.nodes[0];
  const suffix = marker.nodes.length > 1 ? ' ×' + marker.nodes.length : '';
  const active = index >= 0;
  const sparse = !!node.parent_id && smallCamps.value.has(node.parent_id);
  const schematic = painted.value && !node.details?.exterior && board?.tiles?.some(t => t.node.id === node.parent_id && campsite(t.node));
  const alert = signals.value.get(node.id);
  const progress = progressFor(node);
  const show = active || focused.value === node.id || hovered.value === node.id;
  // A closed facade has no public name. Keep neighbouring roofs visible.
  const anonymous = node.details?.exterior && !node.details.map_kind;
  const label = show && (!anonymous || active || focused.value === node.id) ? caption(node.label, suffix) : null;
  const x = marker.x - offset.value.x, y = marker.y - offset.value.y;
  return {
    key: marker.x + ':' + marker.y, x, y, node, coordinates, kind, active, target, details, here,
    icon: sceneIcon(node, kind),
    name: node.label + suffix + (stage ? ' · ' + stage.label : '') + (details ? ' · ' + details.description : '') + (alert ? ' · ' + alert : '') + (progress === undefined ? '' : ' · ' + progress + '%'),
    label, alert, progress, sprite, stage, sparse, schematic,
  };
}));
const focusedSprite = computed(() => {
  if (!painted.value || focused.value === undefined) return;
  const marker = visible.value.find(m => m.node.id === focused.value);
  return marker?.sprite && loaded.value[marker.sprite.sheet] ? marker : undefined;
});
// Draw text after all roofs, keeping the hit targets and tab order intact.
function plaque(key: string, x: number, y: number, label: string, active = false, alert = '', progress?: number, player = false) {
  const width = Math.ceil(metrics?.measureText(label).width ?? label.length * 7) + 16 + (alert ? 17 : 0) + (player ? 17 : 0);
  return { key, x, y, label, active, alert, progress, width, player };
}
const dockKey = computed(() => {
  const cell = props.board?.docked && props.selection?.[0];
  return cell && (cell.x + ',' + cell.y);
});
const captions = computed(() => {
  const labels = [];
  const dock = dockKey.value;
  const player = props.board?.playerMark;
  for (const m of visible.value) {
    if (!m.label || (dock && m.active)) continue;
    const rise = (!m.sprite ? 53 : m.schematic ? 54 : m.sparse ? 106 : 84) + (m.progress !== undefined ? 14 : 9) / props.scale;
    labels.push(plaque(m.key, m.x, m.y - rise, m.label, m.active || focused.value === m.node.id, m.alert, m.progress, m.node.id === player));
  }
  for (const c of centres.value) {
    const alert = signals.value.get(c.node.id), progress = progressFor(c.node);
    if (dock && c.selected) continue;
    if (!c.selected && c.node.id !== focused.value && c.node.id !== hovered.value) continue;
    const pos = plotCenter(props.grid!, c.point);
    labels.push(plaque('centre-' + c.node.id, pos.x - offset.value.x, pos.y - offset.value.y - 115,
      caption(c.node.label, ''), c.selected, alert, progress, c.node.id === player));
  }
  for (const a of annotations.value) {
    if (a.key !== dock && a.icon && a.label && visibleCell(a.key)) {
      labels.push(plaque('item-' + a.key, a.x, a.y - (a.sprite ? 83 : 32), caption(a.label, '')));
    }
  }
  for (const d of streets.value?.propsOnMap ?? []) {
    if (d.key !== dock && d.action && visibleCell(d.key)) labels.push(plaque('place-' + d.key, d.x, d.y - d.size * .67 - 9 / props.scale, d.stall?.name || service[d.action].label));
  }
  // Avoid placing a caption across the sign face on the same edge.
  const unit = badgeScale.value;
  for (const label of labels) {
    for (const post of posts.value) {
      if (Math.abs(label.x - post.x) > label.width / (2 * props.scale) + 25 * unit) continue;
      if (label.y - 11 / props.scale < post.y && label.y + 16 / props.scale > post.y - 49 * unit)
        label.y = post.y - 49 * unit - 17 / props.scale;
    }
  }
  // A narrow viewport can put several names on the same roof. Lift the
  // farther caption while keeping the closer one just above its own object.
  if (labels.length <= 32) {
    labels.sort((a, b) => b.y - a.y);
    for (let i = 1; i < labels.length; ++i) {
      const current = labels[i];
      if (current.key.startsWith('place-')) continue; // label shares the service hit area
      for (let j = 0; j < i; ++j) {
        const near = labels[j];
        if (Math.abs(current.x - near.x) * props.scale >= (current.width + near.width) / 2 + 3) continue;
        if (Math.abs(current.y - near.y) * props.scale < 26) current.y = near.y - 29 / props.scale;
      }
    }
  }
  return labels;
});
const tools = useWorkTools(() => !painted.value ? [] : [
  ...visible.value.map(m => ({ node: m.node, transform: 'translate(' + m.x + ' ' + m.y + ')' })),
  ...centres.value.map(c => ({ node: c.node, transform: position(c.point) })),
]);
const usedSheets = computed(() => {
  const used = new Set<Sheet>();
  for (const { sprite } of visible.value) if (sprite) used.add(sprite.sheet);
  for (const { sprite } of centres.value) if (sprite) used.add(sprite.sheet);
  for (const prop of streets.value?.propsOnMap ?? []) used.add(prop.sprite.sheet);
  for (const { sprite } of annotations.value) if (sprite) used.add(sprite.sheet);
  if (terrain.value?.dressing.length) used.add('woodland');
  return [...used];
});
const sheetUrls = ref<Partial<Record<Sheet | 'grass', string>>>({});
watchEffect(cleanup => {
  let current = true;
  cleanup(() => { current = false; });
  function show(key: Sheet | 'grass', path: string) {
    const src = loadLandscape.source(path);
    if (typeof src === 'string') sheetUrls.value[key] = src;
    else src.then(url => { if (current && url) sheetUrls.value[key] = url; });
  }
  for (const sheet of usedSheets.value) show(sheet, sheets[sheet]);
  if (terrain.value?.grass) show('grass', meadow);
});
const icons = computed(() => [...new Set(visible.value.map(m => m.icon))]);
const badgeScale = computed(() => Math.min(1.7, Math.max(.85, 1 / props.scale)));

// On narrow screens Chromium can group two taps on different buildings into a double click.
let firstTap: string | undefined;

// Delegate interaction to the scene so entering/leaving the viewport doesn't
// allocate a new set of listeners for each marker.
function activate(e: KeyboardEvent | MouseEvent) {
  const button = (e.target as Element).closest<SVGGElement>('.landmark, .footprint');
  if (painted.value && e.type === 'click' && e.detail === 1) firstTap = button?.dataset.nodeId;
  if (!button) {
    if (!props.grid || 'key' in e) return;
    const matrix = (e.currentTarget as SVGSVGElement).getScreenCTM();
    if (!matrix) return;
    const local = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const point = plotAt(props.grid, { x: local.x + offset.value.x, y: local.y + offset.value.y });
    if (point) emit('plot', point, mapPick(e));
    return;
  }
  if ('key' in e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.key === 'Enter' && props.board) { landmarkAction(e); return; }
  }
  emit('choose', Number(button.dataset.targetId), mapPick(e));
}
function landmarkAction(event: MouseEvent | DragEvent | KeyboardEvent) {
  if (event.ctrlKey || event.shiftKey || event.metaKey) return;
  const id = (event.target as Element).closest<SVGGElement>('.landmark, .footprint')?.dataset.nodeId;
  if (painted.value && event.type === 'dblclick') {
    const same = id === firstTap;
    firstTap = undefined;
    if (!same) return;
  }
  const node = id && props.board?.map.items.find(n => n.id === Number(id));
  if (!node) return;
  if ('dataTransfer' in event) props.board?.dropSeed(event, node);
  else props.board?.openNode(node);
}
function focus(e: FocusEvent) {
  const button = e.target as SVGGElement;
  if (!button.matches(':focus-visible')) return;
  focused.value = Number(button.dataset.nodeId ?? button.dataset.sourceId) || undefined;
  focusCell.value = button.dataset.caption;
}
</script>
<template lang="pug">
svg.terrain(v-if="view.width && view.height" :viewBox="[frame.x, frame.y, view.width, view.height].join(' ')" preserveAspectRatio="none"
  role="group" tabindex="-1" aria-label="Участки и объекты на карте" @click="activate" @keydown="activate" @dblclick="landmarkAction" @dragover.prevent @drop.prevent="landmarkAction" @pointermove="hover" @pointerleave="clearHover" @pointercancel="clearHover" @focusin="focus" @focusout="focused = undefined; focusCell = undefined")
  defs
    image(v-for="sheet in usedSheets" :id="prefix + sheet" :key="sheet" :href="sheetUrls[sheet]" width="1254" height="1254" @load="loaded[sheet] = true" @error="loaded[sheet] = false")
    pattern(v-if="terrain?.grass" :id="prefix + 'grass'" width="512" height="512" patternUnits="userSpaceOnUse")
      image(:href="sheetUrls.grass" width="512" height="512" @load="loaded.grass = true" @error="loaded.grass = false")
    radialGradient(v-if="streets?.earth" :id="prefix + 'soil'")
      stop(offset="0" stop-color="#513224" stop-opacity=".85")
      stop(offset=".73" stop-color="#6e482b" stop-opacity=".69")
      stop(offset="1" stop-color="#584722" stop-opacity=".36")
    pattern(v-if="streets?.stones" :id="prefix + 'paving'" width="104" height="66" patternUnits="userSpaceOnUse" :patternTransform="'matrix(1 .60 -1 .60 ' + -offset.x + ' ' + -offset.y + ')'")
      rect(width="104" height="66" fill="#6c6459")
      g(v-for="(tone,i) in paving" :key="i" :transform="'translate(' + ((i % 4) * 26 + (i % 8 >= 4 ? -13 : 0)) + ' ' + Math.floor(i / 4) * 16.5 + ')'")
        rect(x=".65" y=".7" rx="3.3" width="24.7" height="14.6" :fill="tone")
        path(d="M2 12V5Q2 2 6 2H21" fill="none" stroke="#f8eaca" stroke-opacity=".44" stroke-width="1.5")
      rect(v-for="y in [16.5,49.5]" :key="'edge'+y" x="91.65" :y="y+.7" width="24.7" height="14.6" rx="3.3" fill="#b5a995")
    g(v-if="posts.length" :id="prefix + 'waypost'" stroke-linejoin="round")
      ellipse(cx="3" cy="0" rx="15" ry="4" fill="#23160db3")
      path(d="M-4 1L-3 -42L1 -45L5 -42L4 0Z" stroke="#38200f" stroke-width="2" fill="#835027")
      path(d="M-3 -42L1 -44L5 -42L1 -40Z M-3 -41L0 -39L-1 -1L-3 0Z" fill="#cc8b46")
      path(d="M-4 -1L-12 -8L-9 -2L-15 -3L-8 1Z M4 0L8 -8L9 -3L14 -5L9 1Z" fill="#8a9e37" stroke="#354115")
      path(d="M-8 0L-6 -4L-2 -3L0 1L-6 2Z" fill="#a69779" stroke="#4d4233")
      g(v-for="flip in [1, -1]" :key="flip" :transform="flip > 0 ? 'translate(0 -29)' : 'translate(0 -21) scale(-1 -1)'")
        path(d="M-26 -14L-17 -17L6 -4L6 8L-17 -5Z" fill="#70401f" stroke="#39220f" stroke-width="2.5")
        path(d="M-26 -14L-17 -17L6 -4L5 5L-17 -7Z" :fill="flip > 0 ? '#edb75f' : '#ce873b'")
        path(d="M-24 -14L-17 -16L5 -4 M-18 -9L-11 -5L-5 -3" fill="none" stroke="#ffe2a0" stroke-width="1.5")
        path(d="M-20 -13Q-15 -13 -10 -9L-4 -6M-12 -8L-7 -5" fill="none" stroke="#884422" stroke-width="1.2")
        circle(cx="0" cy="-2" r="1.7" fill="#433226" stroke="#ffda89" stroke-width=".6")
    g(v-for="icon in icons" :key="icon" :id="prefix + icon")
      path(:d="diamond" fill="transparent")
      circle.marker(cy="-7" r="32" vector-effect="non-scaling-stroke")
      font-awesome-icon(:icon="icon" x="-17" y="-24" width="34" height="34" aria-hidden="true")
  foreignObject(v-if="painted && art && paths" :x="frame.x" :y="frame.y" :width="view.width" :height="view.height" aria-hidden="true" pointer-events="none")
    canvas(ref="surface" xmlns="http://www.w3.org/1999/xhtml" style="width: 100%; height: 100%; display: block")
  g.plots(v-if="paths" :class="{ atlas: painted, landscape: painted && art }")
    path.unknown(v-if="paths.unknown" :d="paths.unknown" aria-hidden="true")
    path.blocks(v-if="paths.blocks" :d="paths.blocks" aria-hidden="true")
    path.closed(v-if="paths.closed" :d="paths.closed")
    path.edges(v-if="paths.edges" :d="paths.edges")
    path.open(v-if="paths.open" :d="paths.open")
    path.discovered(v-if="paths.discovered" :d="paths.discovered")
    path.meadow(v-if="terrain?.grass && loaded.grass" :d="terrain.grass" :fill="'url(#' + prefix + 'grass)'" aria-hidden="true")
    g.dressing(v-if="terrain && loaded.woodland" aria-hidden="true" pointer-events="none")
      svg(v-for="(d,i) in terrain.dressing" :key="i" :x="d.x" :y="d.y" :width="d.size" :height="d.size" :viewBox="d.box" preserveAspectRatio="none" overflow="hidden")
        use(:href="'#' + prefix + 'woodland'")
    g(v-if="streets" aria-hidden="true" pointer-events="none")
      path.paving(v-if="streets.stones" :d="streets.stones" :fill="'url(#' + prefix + 'paving)'")
      path.scrub(v-if="streets.earth" :d="streets.earth" :fill="'url(#' + prefix + 'soil)'")
    polygon.footprint(v-for="child in footprints" :key="child.id" :points="polygon(child.footprint || [])" :class="{ selected: child === selectedFootprint, locked: !painted && lockedBed(child) }" :data-node-id="child.id" :data-target-id="child.id")
    polygon.camp-border(v-for="b in borders" :key="'camp-' + b.key" :data-camp-id="b.id" :points="b.points" :aria-label="b.label")
    g.placement(v-if="placement" pointer-events="none" aria-hidden="true")
      path.blocked(v-if="placement.blocked" :d="placement.blocked")
      path.taken(v-if="placement.taken" :d="placement.taken")
    path.selected(v-if="selectedPath" :class="{ candidate: !!placement }" :d="selectedPath")
    polygon.selection-outline(v-if="selectedFootprint" :points="polygon(selectedFootprint.footprint || [])" pointer-events="none" aria-hidden="true")
    path.selection-outline(v-else-if="painted && selectedPath && !placement" :d="selectedPath" pointer-events="none" aria-hidden="true")
  g.civic(v-if="streets" pointer-events="none")
    g(v-for="d in streets.propsOnMap" :key="d.key" :data-art="d.index" :transform="'translate(' + d.x + ' ' + d.y + ')'")
      ellipse(aria-hidden="true" :rx="d.size * .37" :ry="d.size * .15" cy="10" fill="#291b1238")
      svg(v-if="loaded[d.sprite.sheet]" aria-hidden="true" :x="-d.size / 2" :y="-d.size * (d.index >= 12 ? .55 : .70)" :width="d.size" :height="d.size" :viewBox="d.sprite.box" :transform="d.flip ? 'scale(-1 1)' : undefined" overflow="hidden")
        use(:href="'#' + prefix + d.sprite.sheet")
      stall-awning(v-if="d.stall" :stall="d.stall" :transform="'scale(' + d.size / 134 + ')'")
      g.forum-pin(v-if="d.action" :data-caption="d.key" role="button" tabindex="0" :aria-label="d.stall?.name || service[d.action].title + ' · ' + service[d.action].label"
        @click.stop="emit('plot', d.cell, mapPick($event))"
        @keydown.enter.prevent.stop="emit('plot', d.cell, mapPick($event))"
        @keydown.space.prevent.stop="emit('plot', d.cell, mapPick($event))")
        rect(x="-50" y="-80" width="100" height="102" rx="8")
  g.signs(v-if="posts.length" pointer-events="none" aria-hidden="true")
    use.waypost(v-for="s in posts" :key="s.x + '/' + s.y" :href="'#' + prefix + 'waypost'"
      :transform="'translate(' + s.x + ' ' + s.y + ') scale(' + s.angle * badgeScale + ' ' + badgeScale + ')'")
  g.centre(v-for="c in centres" :key="'self-'+c.node.id" :transform="position(c.point)" :data-source-id="c.node.id" :aria-label="c.node.label + ' · центр объекта'" role="button" tabindex="0"
    @keydown.enter.prevent.stop="emit('plot', c.point, mapPick($event))" @keydown.space.prevent.stop="emit('plot', c.point, mapPick($event))")
    path(:d="'M0 0' + diamond" fill="transparent")
    svg(v-if="c.sprite && loaded[c.sprite.sheet]" x="-90" y="-111" width="180" height="154" :viewBox="c.sprite.box" preserveAspectRatio="none" overflow="hidden" pointer-events="none" aria-hidden="true")
      use(:href="'#' + prefix + c.sprite.sheet")
    font-awesome-icon(v-else :icon="sceneIcon(c.node, landmark(c.node))" x="-22" y="-35" width="44" height="44" color="#ffddaa" pointer-events="none")
  g.landmark(v-for="{ key, x, y, node, coordinates, kind, icon, active, target, name, label, sprite, stage, details, here, sparse, schematic } in visible" :key="key"
    :transform="'translate(' + x + ' ' + y + ')'" :class="[kind, { active, owned: node.owned_by_me, campsite: details?.home, locked: details?.locked }]" role="button" tabindex="0"
    :data-art="sprite?.sheet" :data-stage="stage?.stage" :aria-pressed="active" :aria-label="name" :data-node-id="node.id" :data-target-id="target.id")
    title {{ name }}
    template(v-if="sprite && loaded[sprite.sheet]")
      path.sprite-hit(:d="'M0 0' + diamond" fill="transparent")
      ellipse(cx="0" cy="12" rx="60" ry="24" fill="#12150855" pointer-events="none")
      svg.sprite(:transform="schematic ? 'scale(.52)' : undefined" :x="sparse ? -90 : -74" :y="sparse ? -111 : -89" :width="sparse ? 180 : 148" :height="sparse ? 154 : 132" :viewBox="sprite.box" preserveAspectRatio="none" overflow="hidden" pointer-events="none" aria-hidden="true")
        use(:href="'#' + prefix + sprite.sheet")
    use(v-else :href="'#' + prefix + icon")
  world-figures(v-if="painted && interactive !== false && grid && board?.tiles?.length" :tiles="board.tiles" :focus="board.node.id" :offset="offset" :view="view" :grid="grid" :scale="scale")
  g.labels(v-if="paths" pointer-events="none")
    g(v-if="placement" pointer-events="none" :transform="'translate(' + selectedPlots[0].x + ' ' + selectedPlots[0].y + ') scale(' + badgeScale + ')'")
      circle(r="15" fill="#11332b")
      font-awesome-icon(icon="hammer" x="-9" y="-9" width="18" height="18" color="#7dfbd0" aria-label="Место постройки")
    g.annotation(v-for="a in annotations" :key="a.key" :transform="'translate(' + a.x + ' ' + a.y + ')'" :aria-label="a.hint")
      title {{ a.title }}
      path(:d="diamond" fill="transparent")
      path.map-free(v-if="a.free && !painted" d="M-7 0H7 M0 -7V7")
      svg.furnishing(v-if="a.sprite && loaded[a.sprite.sheet]" x="-60" y="-83" width="120" height="120" :viewBox="a.sprite.box" overflow="hidden")
        use(:href="'#' + prefix + a.sprite.sheet")
      font-awesome-icon(v-else-if="a.icon" :icon="a.icon" x="-14" y="-14" width="28" height="28")
      text.label(v-if="!painted && a.label && scale >= .45 && !a.purchase" :transform="'translate(0 ' + (a.icon ? 30 : 4) + ') scale(' + badgeScale + ')'" text-anchor="middle" :style="{ font }") {{ caption(a.label, '') }}
  g.work-tools(v-for="t in tools" :key="'work-'+t.id" :data-work-id="t.id" :transform="t.transform + ' translate(0 -9) scale(' + badgeScale + ')'" pointer-events="none" aria-hidden="true")
    circle(r="17" fill="#211915e6" stroke="#ffc275" stroke-width="1.3")
    g.strike
      font-awesome-icon(:icon="t.repair ? 'wrench' : 'hammer'" x="-11" y="-12" width="22" height="22" color="#ffac46")
    path.sparks(d="M9 6l6 -2M9 8l5 4M7 9v5" stroke="#ffe597" stroke-width="2" stroke-linecap="round")
  g.overlay(v-for="{ key, x, y, node, coordinates, stage, details, here, label, sprite } in visible" :key="'overlay-'+key"
    :transform="'translate(' + x + ' ' + y + ')'" pointer-events="none" aria-hidden="true")
    template(v-if="details")
      g.status-icon(v-if="stage?.stage === 'repair' && !details.signs.some(s => s[0] === 'wrench')" :transform="'translate(-40 -45) scale(' + badgeScale + ')'" :aria-label="stage.label")
        circle(r="11")
        font-awesome-icon(icon="wrench" x="-7" y="-7" width="14" height="14" aria-hidden="true")
      g.here(v-if="here && !painted" :transform="'translate(-34 -6) scale(' + badgeScale + ')'" aria-label="Вы здесь")
        circle(r="10")
        font-awesome-icon(icon="user" x="-5" y="-6" width="10" height="12" aria-hidden="true")
      g.status-icon(v-for="([symbol, title], i) in details.signs" :key="title" :transform="'translate(' + (26 - i * 26) + ' -34)'" :aria-label="title")
        circle(r="11")
        font-awesome-icon(:icon="symbol" x="-7" y="-7" width="14" height="14" aria-hidden="true")
      g.population(v-if="details.count" :transform="'translate(23 -4) scale(' + badgeScale + ')'" :aria-label="'Персонажей в объекте и его ветке: ' + details.count")
        rect(y="-9" :width="22 + String(details.count).length * 7" height="18" rx="8")
        font-awesome-icon(icon="users" x="4" y="-5" width="12" height="10" aria-hidden="true")
        text(x="18" y="4") {{ details.count }}
      text.coordinates(v-if="scale >= 1.2" :y="sprite ? 65 : 54" text-anchor="middle") {{ coordinates.x }}, {{ coordinates.y }}
    text.label(v-if="!painted && label && (!sprite || !loaded[sprite.sheet])" :transform="'translate(0 27) scale(' + 1 / scale + ')'" y="13" text-anchor="middle" :style="{ font }") {{ label }}
  g(v-if="painted" aria-hidden="true" pointer-events="none")
    g.sprite-label(v-for="c in captions" :key="c.key" :class="{ active: c.active }" :transform="'translate(' + c.x + ' ' + c.y + ') scale(' + 1 / scale + ')'")
      rect.plate(:x="-c.width / 2" y="-11" :width="c.width" :height="c.progress === undefined ? 22 : 27" rx="5")
      font-awesome-icon.player-location(v-if="c.player" :icon="faLocationDot" :x="6 - c.width / 2" y="-7" width="13" height="14" color="#ff8a14")
      text(y="4" :x="(c.alert ? -8 : 0) + (c.player ? 8 : 0)" text-anchor="middle" :style="{ font }") {{ c.label }}
      g.attention(v-if="c.alert" :transform="'translate(' + (c.width / 2 - 11) + ' 0)'")
        circle(r="7" fill="#ffae37")
        text(y="4" text-anchor="middle" font-weight="900" font-size="12" fill="#1c1102") !
      g.work-bar(v-if="c.progress !== undefined" :data-progress="c.progress")
        rect(:x="5 - c.width / 2" y="9" :width="c.width - 10" height="4" rx="2" fill="#49433a")
        rect(:x="5 - c.width / 2" y="9" :width="(c.width - 10) * c.progress / 100" height="4" rx="2" fill="#ff9016")
  path.focus-outline(v-if="focusedSprite" :transform="'translate(' + focusedSprite.x + ' ' + focusedSprite.y + ')'" :d="'M0 0' + diamond" pointer-events="none" aria-hidden="true")
  g.checks(v-if="selectedPath && (board?.canAdd || selectedPlots.length > 1)" aria-hidden="true")
    g(v-for="{ x, y } in selectedPlots" :key="x + ',' + y" :transform="'translate(' + (x - 57) + ' ' + y + ') scale(' + badgeScale + ')'")
      circle(r="10")
      path(d="M-4 0l3 3 6-7")
  polyline.shared-edge(v-if="!painted && board?.boundary" :points="polygon(board.boundary)" aria-label="Общая граница")
  polygon.range(v-if="!painted && outline?.length" :points="polygon(outline)")
</template>
<style scoped>
.strike { transform-origin: -7px 8px; animation: strike 1.15s ease-in-out infinite; }
.sparks { animation: sparks 1.15s linear infinite; }
@keyframes strike { 0%, 85%, 100% { transform: rotate(12deg); } 50% { transform: rotate(-37deg); } 64% { transform: rotate(20deg); } }
@keyframes sparks { 0%, 62%, 85%, 100% { opacity: 0; } 65% { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .strike, .sparks { animation: none; } .sparks { display: none; } }
.terrain { position: absolute; inset: 0; width: 100%; height: 100%; }
.plots path { cursor: pointer; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.plots .meadow { pointer-events: none; stroke: #e8ba5899; stroke-width: 1; }
.forum-pin { cursor: pointer; pointer-events: all; fill: transparent; outline: none; }
.forum-pin:focus-visible rect { stroke: var(--primary); stroke-width: 2; vector-effect: non-scaling-stroke; }
.sprite-label .plate { fill: #070808f5; stroke: #ffffff70; }
.sprite-label > text { fill: #fff; }
.sprite-label.active .plate { stroke: var(--primary); stroke-width: 1.5; }

.landmark.active .sprite-hit, .landmark:focus-visible .sprite-hit { stroke: var(--primary); stroke-width: 2; vector-effect: non-scaling-stroke; }
.landmark:focus-visible .sprite-hit { stroke: white; }
@media (hover: hover) { .landmark:hover .sprite-hit { fill: #ffcc591f; } }
.plots .unknown { fill: #191a1c; stroke: #38393c; stroke-width: .8; pointer-events: none; }
.plots .blocks { fill: none; stroke: #777064; stroke-width: 1.1; pointer-events: none; }
.plots .closed { fill: #181819; }
.plots .edges { fill: none; stroke: var(--plot-closed); stroke-dasharray: 4 5; pointer-events: none; }
.plots .open { fill: #2b2118; stroke: var(--plot-open); }
.plots .discovered { fill: #142a29; stroke: var(--plot-discovered); }
.selection-outline, .focus-outline { fill: none; stroke: var(--primary); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.focus-outline { stroke: white; }
.checks { pointer-events: none; fill: var(--primary); }
.checks path { fill: none; stroke: #19130a; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.shared-edge { fill: none; stroke: #ffac35cb; stroke-width: 1.8; stroke-dasharray: 7 5; vector-effect: non-scaling-stroke; stroke-linecap: round; pointer-events: none; }
.landscape .closed, .landscape .unknown, .landscape .open, .landscape .discovered { fill: transparent; }
.landscape .closed, .landscape .unknown, .landscape .edges { stroke: #cfdbb426; stroke-width: .65; }
.landscape .open { stroke: #ffd8839c; stroke-width: .95; }
.landscape .discovered { stroke: none; }
.landscape .blocks { stroke: #ecd29351; stroke-width: .9; stroke-dasharray: 6 6; }
.plots.atlas :is(.unknown,.blocks,.edges,.closed,.open,.discovered,.meadow,.camp-border,.taken,.blocked,.footprint) { stroke: none; }
.plots.atlas .footprint:not(.selected) { fill: transparent; }
.centre { outline: none; cursor: pointer; }
.centre:focus-visible path { stroke: white; stroke-width: 3; vector-effect: non-scaling-stroke; }
.camp-border { fill: none; stroke: #edbe69b0; stroke-dasharray: 6 6; stroke-width: 1.15; pointer-events: none; vector-effect: non-scaling-stroke; }
.landscape .selected { vector-effect: non-scaling-stroke; stroke-linejoin: round; }
.plots .selected { fill: #ff800030; stroke: var(--primary); stroke-width: 2; }
.plots path.selected { pointer-events: none; }
.plots .candidate { fill: #44edb760; stroke: #7dfbd0; stroke-width: 3; }
.placement .taken { fill: #cf372c59; stroke: #ff8370; stroke-width: 1.8; }
.placement .blocked { fill: #11151d88; stroke: #ccc; stroke-width: 1.2; stroke-dasharray: 4 4; }
.here, .status-icon, .population, .coordinates, .range { pointer-events: none; }
.annotation { color: var(--plot-discovered); cursor: pointer; }
.labels .map-free { fill: none; stroke: var(--plot-open); stroke-width: 1.5; }
.here { color: #12221c; }
.here circle { fill: #77ecb0; stroke: #132d25; stroke-width: 1.5; }
.status-icon, .population { color: #ffac4e; }
.status-icon circle, .population rect { fill: #1d1b19; stroke: #78634c; }
.population text, .coordinates { fill: #fff3dc; font: 600 11px Inter, system-ui, sans-serif; }
.coordinates { fill: #cbbba9; font-size: 9px; }
.range, .footprint { stroke: #ffa64d; fill: #ff800024; vector-effect: non-scaling-stroke; }
.footprint { cursor: pointer; }
.footprint.locked { stroke: #939393; stroke-dasharray: 4 3; }
.range { stroke-width: 2; stroke-dasharray: 6 3; }
.landmark { cursor: pointer; outline: none; color: #e7ded2; }
.landmark:is(.forest, .meadow, .garden, .greenhouse) { color: #9ac891; }
.water { color: #85bde7; }
.landmark:is(.fire, .forge, .site, .sand) { color: #ffba67; }
.marker { fill: var(--marker-bg, #252525); stroke: var(--marker-border, #555); }
.label { fill: #e7e7e7; paint-order: stroke; stroke: #191716; stroke-width: 3px; stroke-linejoin: round; pointer-events: none; }
.landmark.owned { --marker-border: var(--primary); }
.landmark.campsite { --marker-bg: #1d4336; --marker-border: #8bd2ae; color: #b8f0d1; }
.landmark.locked { color: #aaa; --marker-border: #888; }
.landmark.active { --marker-bg: var(--primary); --marker-border: var(--primary); color: #19130a; }
.landmark.active .label { fill: var(--primary); }
.landmark:focus-visible { --marker-border: white; }
@media (hover: hover) { .landmark:hover { --marker-border: var(--primary); } }
</style>
