<script setup lang="ts">
import { rememberBudgetReturn, restoreSelection, takeBudgetReturn } from '@/entities/world/atlasBudgetReturn';
import { describeAttention } from '@/entities/world/mapSignals';
import WorldGround from './WorldGround.vue';
import PublicGround from './PublicGround.vue';
import MarketStand from './MarketStand.vue';
import { civicCell, civicPlace, furnishing, service } from '@/entities/world/civicArt';
import { useAtlasStorage } from '@/hooks/useAtlasStorage';
import { faWarehouse, faArrowLeft, faArrowRight, faBagShopping, faRightLeft } from '@fortawesome/free-solid-svg-icons';
import { canViewBudget, nodeFeatures } from '@/entities/world/nodeLayout';
import { computed, defineAsyncComponent, nextTick, onScopeDispose, provide, ref, shallowRef, watch } from 'vue';
import { dockPosition } from './atlasDock';
import { atlasWorkKey, displayedProgress, type WorkSignal } from './atlasWork';
import { decodeCamera, encodeCamera } from '@/entities/world/atlasCamera';
import { ExteriorAddresses, publicAtlasQuery } from '@/entities/world/publicAtlasQuery';
import { useRoute, useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { loadWorldScreen, worldError } from '@/services/api/world';
import { territory, hasCentre, atlasTile, boundaryLink, campsite, localPoint, scenePoint, sharedEdge, shareSide, tileAt, type AtlasTile } from '@/entities/world/campAtlas';
import { useLandscapeLoader, landscapeKey } from './paintLandscape';
import { accessDenied, accessRevoked, useAtlas } from './useAtlas';
import { useAtlasUpdates } from './useAtlasUpdates';
import { useWorldPresence } from '@/hooks/useWorldPresence';
import { faCircleInfo, faLocationDot } from '@fortawesome/free-solid-svg-icons';
import { atlasPosition } from '@/entities/world/atlasPosition';
import { accessible, conflicts } from '@/entities/world/mapZoom';
import { occupiesCell, type MapPoint } from '@/entities/world/coordinates';
import { cellCapabilities, cellControls, type CellControl, type Palette } from '@/entities/world/atlasCellControls';
import { deposit, landNames, unknownNames } from '@/entities/world/landscape';
import { buildingStage, objectArt } from '@/entities/world/mapArt';
import { objectKind, sceneIcon, rowHeight } from '@/entities/world/mapScene';
import { nodeLabels, type WorldNode } from '@/entities/world/types';
import WorldMapBoard from './WorldMapBoard.vue';
import AtlasPlacement from './AtlasPlacement.vue';
import { useWorldCommand } from '@/hooks/useWorldCommand';
import { formatExactCredits } from '@/entities/world/credits';
import { explorationHint, territoryOffer } from '@/entities/world/cellSurvey';

const AtlasForum = defineAsyncComponent(() => import('./AtlasForum.vue'));
const AtlasCellActions = defineAsyncComponent(() => import('./AtlasCellActions.vue'));
const WorldBuildPalette = defineAsyncComponent(() => import('./WorldBuildPalette.vue'));
const WorldPlacementPalette = defineAsyncComponent(() => import('./WorldPlacementPalette.vue'));
const WorldMiningPanel = defineAsyncComponent(() => import('./WorldMiningPanel.vue'));
const WorldCultivationPanel = defineAsyncComponent(() => import('./WorldCultivationPanel.vue'));
const WorldTravelNotice = defineAsyncComponent(() => import('./WorldTravelNotice.vue'));
const ToolService = defineAsyncComponent(() => import('./ToolService.vue'));
const WorkOffer = defineAsyncComponent(() => import('./WorkOffer.vue'));
const WorldGardenPanel = defineAsyncComponent(() => import('./WorldGardenPanel.vue'));
const WorldRepairPanel = defineAsyncComponent(() => import('./WorldRepairPanel.vue'));

const AtlasMarketDialog = defineAsyncComponent(() => import('./AtlasMarketDialog.vue'));
const WorldEstatePanel = defineAsyncComponent(() => import('./WorldEstatePanel.vue'));
const WorldKitchenPanel = defineAsyncComponent(() => import('./WorldKitchenPanel.vue'));
const WorldBuildPanel = defineAsyncComponent(() => import('./WorldBuildPanel.vue'));

const WorldStartPanel = defineAsyncComponent(() => import('./WorldStartPanel.vue'));
provide(landscapeKey, useLandscapeLoader());
const props = defineProps<{ home?: boolean; spectator?: boolean; publicRevision?: number }>();
const spectator = !!props.spectator;
const emit = defineEmits<{ 'public-denied': [id: number]; 'public-open': [id: number] }>();
const publicNotice = ref('');
const exterior = new ExteriorAddresses();
const readScreen = (id: number | null) => spectator
  ? import('@/services/api/publicAtlas').then(api => api.loadPublicAtlas(id, exterior))
  : loadWorldScreen(id, false, true);
const route = useRoute(), router = useRouter(), auth = useStore();
const atlasId = computed(() => {
  if (!props.home && !spectator) return route.params.id;
  const id = exterior.from(route.query);
  // Old yard links contain a local key, never send it to player navigation.
  return !spectator && id && id < 0 ? exterior.yard(id)?.parent : id;
});
// Only the original, still loaded tile can supply details and actions to the card.
const mark = shallowRef<{ tile: AtlasTile; points: MapPoint[]; object?: WorldNode; path?: MapPoint[] }>();
const {
  tiles, active, geography, depth, bounds, sceneMap, gap, context, hold, levels, space, viewport,
  neighbourInfo, status, searching, otherPair, prepare, show, reset, read, refreshTile,
} = useAtlas(() => mark.value?.object ? mark.value.tile : undefined, readScreen, !spectator);
const screen = computed(() => active.value?.page);
const node = computed(() => active.value?.node);
const map = computed(() => active.value?.map);
const innerPair = computed(() => node.value && map.value && boundaryLink(node.value, map.value));
const issues = computed(() => map.value ? conflicts(map.value) : []);
const loading = ref(false), error = ref('');
// A shorter object list must not clamp the page scroll while changing levels.
const container = ref<HTMLElement>();
const minimum = ref(0);
watch([active, gap], () => {
  const box = container.value?.getBoundingClientRect();
  if (box && box.top < 0) minimum.value = Math.ceil(window.innerHeight - box.top);
});
const board = ref<InstanceType<typeof WorldMapBoard>>();
// A child and its parent can have the same coordinates. Never project the
// cached selection onto a different level or use its actions there.
const subdivision = computed(() => active.value && tiles.value.find(t => t.survey?.source === active.value)?.survey);
const sceneMark = computed(() => {
  const saved = mark.value;
  if (!saved) return;
  if (saved.path) {
    const tile = tileAt(tiles.value, saved.points[0]);
    if (tile?.survey?.source === saved.tile && tile.survey.path.length === saved.path.length) return saved;
    return;
  }
  if (!tiles.value.includes(saved.tile)) return;
  if (campsite(saved.tile.node) || (!gap.value && saved.tile === active.value)) return saved;
});
const localMark = computed(() => !gap.value && sceneMark.value?.tile === active.value ? sceneMark.value : undefined);
const selected = computed(() => localMark.value?.object);
const selection = computed(() => localMark.value?.points ?? []);
const focus = computed(() => selected.value ?? (!selection.value.length && !gap.value ? node.value : undefined));
const build = computed(() => focus.value && buildingStage(focus.value));
const observing = computed(() => spectator || !!node.value?.publicMap);
const owner = computed(() => observing.value ? 0 : Number(auth.getters?.['auth/user']?.id ?? 0));
// Plots, rooms and storage can have their own construction project too.
// A closed door while building is not permission to enter the finished object.
function pendingBuild(n?: WorldNode) {
  return !!n && ['planned', 'constructing', 'paused'].includes(n.status);
}
function ownProject(n: WorldNode) {
  return n.owned_by_me && pendingBuild(n) && n.parent_id === node.value?.id && writable.value;
}
const construction = computed(() => pendingBuild(focus.value));
const canOpen = computed(() => {
  const target = selected.value ?? node.value;
  return target && accessible(target);
});
const repairStarted = ref(false);
const managingRepair = computed(() => repairStarted.value || !!focus.value?.details.repair_active);
const canManageBuild = computed(() => (construction.value || managingRepair.value) && (canOpen.value || (selected.value && ownProject(selected.value))) && owner.value > 0 && screen.value?.capabilities?.world_write);
const buildOpen = ref(false);
const mapArea = ref<HTMLElement>();
const buildChanged = ref(false);
watch([focus, owner, () => auth.state.auth.revision], () => {
  repairStarted.value = false;
  buildOpen.value = false;
  buildChanged.value = false;
}, { flush: 'sync' });
function manageBuild() {
  if (loading.value || !canManageBuild.value) return;
  closeTools();
  hold();
  buildOpen.value = true;
  void nextTick(() => {
    const work = container.value?.querySelector<HTMLElement>?.('.worksite');
    work?.focus?.({ preventScroll: true });
    work?.scrollIntoView?.({ block: 'nearest' });
  });
}
function repairCreated() {
  repairStarted.value = true;
  manageBuild();
  buildChanged.value = true;
}
function returnToMap() {
  void closeBuild();
  scrollMapIntoView();
}
function scrollMapIntoView(force = false) {
  void nextTick(() => {
    const area = mapArea.value;
    if (!area) return;
    // On a small phone the card may have pushed the whole map out of sight.
    // Scroll the page, without asking the camera to centre or change its zoom.
    const rect = area.getBoundingClientRect();
    if (force || rect.bottom < rect.height / 2 || rect.top > window.innerHeight - rect.height / 2) {
      area.scrollIntoView({ block: 'center' });
    }
  });
}
function accessLost(id?: number) {
  if (id !== undefined && id !== node.value?.id && !(space.value ? geography.value : tiles.value).some(t => t.node.id === id)) return;
  // A cached neighbour can have a copy of the same branch. Invalidate both
  // cache layers and any unfinished navigation before displaying the denial.
  request++;
  refreshing = undefined;
  loading.value = false;
  anchor.value = null;
  reset();
  clear();
  error.value = spectator ? 'Публичная карта сейчас недоступна.' : 'Доступ к карте изменился. Откройте её заново.';
}
const { reconcile: reconcileMap, committed } = useAtlasUpdates(
  () => !loading.value && !gap.value && owner.value ? active.value : undefined,
  id => selected.value?.id === id || !!board.value?.markerVisible(id),
  buildOpen, (tile, changes, valid) => refreshTile(tile, changes, valid, () => accessLost(tile.node.id)),
);
function closeBuild() {
  buildOpen.value = false;
  repairStarted.value = false;
  const tile = active.value, target = focus.value;
  if (!buildChanged.value || !tile || !target) return;
  buildChanged.value = false;
  committed(target.id);
}
const pickedTile = computed(() => selection.value[0] && tileAt(tiles.value, selection.value[0]));
const cell = computed(() => pickedTile.value && localPoint(pickedTile.value, selection.value[0]));
const isCentre = computed(() => cell.value?.x === 0 && cell.value.y === 0 && hasCentre(pickedTile.value));
const ring = computed(() => cell.value && territory(pickedTile.value) ? Math.max(Math.abs(cell.value.x), Math.abs(cell.value.y)) : undefined);
const path = computed(() => localMark.value?.path);
const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
const equipment = (p: MapPoint) => sceneMap.value?.equipment_cells?.find(item => same(item, p));
const hits = (p: MapPoint) => sceneMap.value?.items.filter(n => n.status !== 'archived' && occupiesCell(n, p)) ?? [];
const occupied = (p: MapPoint) => !!equipment(p) || hits(p).length > 0;
const civicSelected = computed(() => {
  const tile = pickedTile.value, point = selection.value[0];
  if (!tile || (tile.survey?.source ?? tile) !== active.value || !point || selected.value || isCentre.value) return;
  const place = civicPlace(tile);
  if (place?.bench && place.kind === 'workshop' && same(place.bench, localPoint(tile, point))) return 'workshop';
  return place && !occupied(point) ? civicCell(place, point)?.decor?.action : undefined;
});
const stall = computed(() => {
  if (civicSelected.value !== 'market' || !pickedTile.value) return;
  const place = civicPlace(pickedTile.value);
  return place && civicCell(place, selection.value[0])?.decor?.stall;
});
const forumSelected = computed(() => civicSelected.value === 'forum');
const attention = computed(() => {
  const id = isCentre.value ? node.value?.id : focus.value?.id;
  return describeAttention(map.value?.attention?.find(a => a.id === id));
});
const item = computed(() => selection.value[0] && equipment(selection.value[0]));
const state = computed(() => pickedTile.value?.map.cells.find(c => cell.value && same(c, cell.value))?.state);
const session = computed(() => auth.state.auth.revision);
const workSignal = shallowRef<WorkSignal>();
provide(atlasWorkKey, workSignal);
watch(session, () => { workSignal.value = undefined; });
// A new server snapshot of the same object supersedes an earlier panel receipt.
// Drawing a neighbour shifts coordinates but preserves the details reference.
watch(sceneMap, (next, before) => {
  const id = workSignal.value?.id;
  if (!id) return;
  const previous = before?.items.find(n => n.id === id);
  const updated = next?.items.find(n => n.id === id);
  if (previous && updated && previous.details !== updated.details) workSignal.value = undefined;
});
const writable = computed(() => !!owner.value && !gap.value && !loading.value && !!screen.value?.capabilities?.world_write &&
  node.value?.owned_by_me && node.value.status === 'active' && accessible(node.value));
const capabilities = computed(() => cellCapabilities({
  node: node.value, map: map.value, point: cell.value, writable: !!writable.value && !subdivision.value?.civic,
  storage: !!screen.value?.capabilities?.storage_v2, centre: isCentre.value, virtual: !!subdivision.value,
  selected: !!selected.value, occupiedByNode: !!selection.value[0] && hits(selection.value[0]).length > 0,
  equipment: !!item.value, open: state.value === 'open',
}));
const placement = computed(() => capabilities.value.placement);
const placementKey = computed(() => [node.value?.id, ...(path.value?.map(p => p.x + '/' + p.y) ?? []), cell.value?.x, cell.value?.y, owner.value, session.value].join(':'));
const palette = ref<Palette>(), updating = ref(false);
const notice = ref('');
const budgetRevision = ref(0);
// A missing budget receipt must not lock the map or discard its own retry key.
const budgetCommand = useWorldCommand(session, owner, () => {
  budgetRevision.value++;
}, 'budget');
const command = useWorldCommand(session, owner, result => {
  if (result.packed) return;
  // Profession receipts affect the player's available actions, without listing a changed map.
  if (active.value && (!result.changed_node_ids.length || result.changed_node_ids.includes(active.value.node.id))) void updateCell();
}, 'actions');
async function updateCell(placedId?: number) {
  const tile = active.value;
  if (!tile || updating.value) return;
  const point = selection.value[0];
  const key = placementKey.value;
  updating.value = true;
  try {
    const changed = new Set([tile.node.id]);
    // A real child's newly surveyed row can unlock the adjacent plot on its parent.
    if (tile.map.exploration?.survey?.level === 6 && tile.node.parent_id) changed.add(tile.node.parent_id);
    const next = await refreshTile(tile, changed, () => active.value === tile, () => accessLost(tile.node.id));
    if (!next || key !== placementKey.value || !point) return;
    palette.value = undefined;
    preview(false);
    notice.value = 'Карта обновлена';
    if (path.value) return;
    const target = next.map.items.find(n => (!placedId || n.id === placedId) && occupiesCell(n, localPoint(next, point)));
    if (target && (accessible(target) || (target.id === placedId && ownProject(target)))) {
      mark.value = { tile: next, object: target, points: [point] };
      if (canManageBuild.value) manageBuild();
    }
  } finally { updating.value = false; }
}
const locked = computed(() => updating.value || command.busy.value || !!command.pending.value);
function setPalette(which: Palette) {
  if (locked.value) return;
  palette.value = palette.value === which ? undefined : which;
  preview(false);
}
watch(placementKey, () => {
  palette.value = undefined;
  preview(false);
  notice.value = '';
  command.error.value = '';
});
function canExplore(p: MapPoint) {
  const tile = tileAt(tiles.value, p);
  return !!capabilities.value.survey && !!active.value && !!tile && (tile.survey?.source ?? tile) === active.value && !occupied(p)
    && !explorationHint(active.value.map, tile.survey?.path ?? [], localPoint(tile, p));
}
// A fast second tap on Explore must not buy the newly discovered cell.
let lastSurveyTap = -Infinity;
function runSurvey(e: MouseEvent) {
  if (e.detail && performance.now() - lastSurveyTap < 550) return;
  lastSurveyTap = performance.now();
  void surveyTools.value?.action?.run();
}
const surveyTools = ref<InstanceType<typeof AtlasCellActions>>();
const controls = computed(() => cellControls(capabilities.value, {
  palette: palette.value, locked: locked.value, openObject: !!selected.value && !!canOpen.value,
  zoom: !!space.value, survey: surveyTools.value,
}));
function useControl(control: CellControl, event: MouseEvent) {
  if (control.disabled) return;
  switch (control.code) {
    case 'survey': return runSurvey(event);
    case 'object': case 'item': return setPalette(control.code);
    case 'open': if (selected.value) open(selected.value); return;
    case 'zoom': return board.value?.zoomCell(selection.value[0]);
    case 'clear': return clear();
  }
}
function cellPrice(p: MapPoint) {
  const tile = active.value;
  if (!capabilities.value.survey || !tile || tileAt(tiles.value, p) !== tile || occupied(p)) return '';
  const price = territoryOffer(tile.map, [], localPoint(tile, p))?.price;
  return price ? formatExactCredits(price) : '';
}
const previewing = ref(false);

function preview(enabled: boolean) {
  previewing.value = enabled;
  if (enabled) scrollMapIntoView();
}
// Reuse the existing presence channel. Browsing, preloading and selecting never move anyone.
const anchor = ref<number | null>(null);
const walkCell = computed(() => {
  const tile = pickedTile.value, point = cell.value;
  if (!owner.value || gap.value || !tile || tile.survey || !point || isCentre.value || !state.value ||
    (!point.x && !point.y) || occupied(selection.value[0]) || !screen.value?.capabilities?.world_write ||
    tile.node.publicMap || tile.node.status !== 'active' || !accessible(tile.node)) return;
  const parent = tile.page.navigation?.breadcrumbs.at(-2);
  if (!parent || !campsite(parent) || parent.id !== tile.node.parent_id) return;
  return { yard: tile.node.id, x: point.x, y: point.y };
});
const walkTarget = computed(() => {
  if (!owner.value || !cell.value || gap.value || subdivision.value || !screen.value?.capabilities?.world_write) return;
  const target = isCentre.value || walkCell.value ? pickedTile.value?.node : selected.value;
  if (target && !target.publicMap && target.status === 'active' && accessible(target)) return target;
});
const walkGeometry = computed(() => {
  const map = pickedTile.value?.map;
  if (!walkTarget.value || !map) return;
  // Exclude prices, balances, labels, camera changes and neighbouring map preloads.
  return JSON.stringify([map.cells.map(c => [c.x, c.y, c.state]),
    map.items.map(n => [n.id, n.status, n.coordinates, n.footprint]), map.equipment_cells?.map(c => [c.x, c.y])]);
});
const presence = useWorldPresence(computed(() => owner.value ? walkTarget.value?.id ?? anchor.value : null),
  computed(() => auth.state.auth.revision), { explicitOnly: true, cell: walkCell, geometry: walkGeometry });
const walk = computed(() => {
  const n = walkTarget.value, dest = presence.destination?.value, current = presence.current?.value;
  if (!n || !current || !dest || dest.node_id !== n.id || !presence.enabled.value) return;
  const via = dest.blocked && dest.via;
  const goal = via ? via.node_id : n.id;
  const tile = walkCell.value;
  const at = current.journey?.cell ?? current.cell;
  if (tile && (dest.cell?.yard !== tile.yard || dest.cell.x !== tile.x || dest.cell.y !== tile.y)) return;
  if (tile ? at?.yard === tile.yard && same(at, tile) : !at && (current.node_id === goal || current.journey?.target_node_id === goal)) return;
  const reason = dest.blocked && !via ? 'Нет прохода. Проверьте вход и исследование клеток по пути.' : '';
  const action = via ? 'Идти до площадки «' + via.name + '»' : tile ? 'Идти на свободную клетку' : 'Идти к объекту «' + n.label + '»';
  const route = via || dest;
  const hint = via || tile ? action : 'Подойти без задания';
  const time = current.journey ? '' : ' · ' + route.distance_m.toLocaleString('ru-RU') + ' м · ' + route.duration_seconds + ' с';
  return { reason, label: reason || action + time, hint: hint + time };
});
function startWalk() {
  if (!walk.value || walk.value.reason || loading.value || locked.value || presence.busy.value) return;
  void presence.go();
}
const location = computed(() => presence.enabled.value ? presence.current.value : null);
const visibleLocation = computed(() => location.value?.map_path?.length === 0 && !location.value.journey ? null : location.value);
const pinLocation = computed(() => visibleLocation.value ?? presence.pendingPin?.value);
const playerMark = computed(() => pinLocation.value && atlasPosition(tiles.value, pinLocation.value));
const here = (n: WorldNode) => location.value ? visibleLocation.value?.node_id === n.id : n.is_here;
// Trade belongs to a reachable market service, independent of who owns the plot.
const marketNode = computed(() => {
  const target = selected.value ?? node.value;
  if (owner.value && !gap.value && screen.value?.capabilities?.storage_v2 && target?.status === 'active' && accessible(target)
    && (target.extensions?.includes('market') || target.extensions?.includes('depot_trade'))) return target;
});
const workTarget = computed(() => {
  const n = selected.value ?? (!cell.value || isCentre.value ? node.value : undefined);
  if (!owner.value || gap.value || !screen.value?.capabilities?.world_write || !n || n.status !== 'active' || !accessible(n)) return;
  if (n.extensions?.includes('public_workspace')) return { n, type:'tools', label:'Починить инструмент', icon:'wrench' };
  if (n.extensions?.includes('mining')) return { n, type:'source', label:'Добыча', icon:'hammer' };
  if (n.extensions?.includes('cultivation')) return { n, type:'bed', label:'Работать на грядке', icon:'seedling' };
  if ((n.extensions?.includes('garden') || n.extensions?.includes('farm_work')) && n.id !== node.value?.id) return { n, type:'garden', label:'Выбрать грядку', icon:'seedling' };
});
const verifyTool = computed(() => !command.busy.value && command.pending.value?.path === '/storage/tool-repair'
  && command.pending.value.body.node_id === workTarget.value?.n.id);
const workOpen = ref(false);
const workBlock = ref<HTMLElement>();
watch([owner, session, () => workTarget.value?.n.id, () => workTarget.value?.type], () => { workOpen.value = false; });
async function toggleWork() {
  const target = workTarget.value;
  if (!target || loading.value || (locked.value && !verifyTool.value)) return;
  closeTools();
  if (target.type === 'garden') return open(target.n);
  workOpen.value = !workOpen.value;
  await nextTick();
  if (workOpen.value) workBlock.value?.scrollIntoView({block:'start'});
}
const directTrade = computed(() => !!marketNode.value?.extensions?.includes('depot_trade'));
const tradeLabel = computed(() => directTrade.value ? 'Торговать на складе без доставки' : 'Открыть рынок');
const showGround = ref(false);
const marketOpen = ref(false), marketRevision = ref(0);
const marketBudget = computed(() => {
  const target = marketNode.value;
  if (directTrade.value || !target?.owned_by_me || !canViewBudget(target)) return;
  return target.id === node.value?.id ? 'header' : 'selected';
});
function marketChanged(id: number, changes: Parameters<typeof reconcileMap>[1], recovered: boolean) {
  if ((!marketOpen.value && !stall.value) || id !== marketNode.value?.id) return;
  // Our own receipt and the cross-tab inventory signal already trigger a read.
  if (recovered || changes.some(e => e.node_id === id && (e.type === 'world.market.restocked'
      || ((!marketOpen.value || e.actor?.id !== owner.value) && (e.type === 'world.market.sold' || e.type === 'world.market.bought'))))) marketRevision.value++;
}
watch([owner, session, () => marketNode.value?.id], () => { marketOpen.value = false; });
const count = computed(() => !gap.value && node.value ? presence.counts.value[node.value.id] ?? node.value.presence_count ?? 0 : 0);
const remote = computed(() => {
  const pos = visibleLocation.value;
  if (!pos || (!gap.value && pos.node_id === node.value?.id)) return;
  if (pos.journey) {
    const target = pos.journey.target_node_name?.trim();
    return { label: target ? 'В пути · ' + target : 'В пути' };
  }
  if (!pos.node_id) return;
  const name = pos.node_name?.trim();
  return name ? { label: 'Персонаж · ' + name, name, id: pos.node_id } : { label: 'Персонаж в другом месте' };
});
const canSettle = computed(() => !!owner.value && screen.value?.capabilities?.world_write && map.value?.terrain &&
  node.value?.type === 'SETTLEMENT' && node.value.status === 'active' && node.value.visibility === 'public' &&
  cell.value && !occupied(selection.value[0]) && state.value !== 'discovered' && !screen.value.camps?.some(c => c.mine));
const description = computed(() => {
  if (subdivision.value?.civic) return node.value?.label;
  if (state.value === 'discovered') return 'Исследовано · нужно приобрести';
  if (node.value?.type === 'WORLD') {
    const items = map.value?.items;
    if (!items?.length || !items.every(n => n.type === 'COUNTRY')) return 'Неизведанная территория';
  }
  return node.value && unknownNames[node.value.type] || (state.value === 'open' ? 'Свободный участок' : 'Неисследованный участок');
});
const resource = computed(() => {
  const land = map.value?.terrain;
  if (!land || !node.value || selected.value || item.value) return;
  if (cell.value) return landNames[deposit(land, path.value?.[0] ?? cell.value)];
  if (subdivision.value) return;
  if (campsite(node.value)) return landNames[Number(land.tiles[12])];
});
const kind = (n: WorldNode) => n.details.plot_kind === 'campsite' ? 'Стоянка' : nodeLabels[n.type];
// The screen axes of the isometric map run along diagonals.
function direction(tile: AtlasTile) {
  if (!active.value || active.value === tile) return '';
  const dx = tile.offset.x - active.value.offset.x, dy = tile.offset.y - active.value.offset.y;
  return 'rotate(' + Math.atan2(dx - dy, dx + dy) + 'rad)';
}
const noop = () => {};
function clear() { mark.value = undefined; }
watch([active, gap, tiles, geography], () => {
  const saved = mark.value;
  if (!saved) return;
  const loaded = space.value ? geography.value : tiles.value;
  // Only an in-place replacement reuses this offset. Do not carry a card across
  // routes, sessions or levels, even if the same node is later loaded again.
  if (!loaded.includes(saved.tile)) {
    const tile = loaded.find(t => t.node.id === saved.tile.node.id && t.offset === saved.tile.offset);
    if (tile) {
      const object = tile.map.items.find(n => n.id === saved.object?.id && n.parent_id === tile.node.id);
      if (saved.object && (!object || (!accessible(object) && !ownProject(object)))) clear();
      else mark.value = { tile, path: saved.path, object, points: object ? [scenePoint(tile, object.coordinates)] : saved.points };
      return;
    }
  }
  if (saved.path) {
    if (!sceneMark.value || gap.value || saved.tile !== active.value) clear();
    return;
  }
  const remember = saved.object && (campsite(saved.tile.node) || campsite(saved.object)
    || (saved.tile.node.type === 'BUILDING' && saved.object.type === 'ROOM' && accessible(saved.object)));
  if (remember ? !loaded.includes(saved.tile) : !localMark.value || !tiles.value.includes(saved.tile)) clear();
}, { flush: 'pre' });
function focusTile(id: number) {
  if (loading.value) return;
  hold();
  gap.value = false;
  if (active.value?.node.id === id) return;
  const tile = tiles.value.find(t => t.node.id === id);
  if (tile) active.value = tile.survey?.source ?? tile;
}
function centre(tile: AtlasTile) {
  if (loading.value) return;
  focusTile(tile.node.id);
  clear();
  board.value?.locate(tile.offset);
}
const realTiles = computed(() => tiles.value.filter(t => !t.survey));
const adjoining = computed(() => {
  const tile = active.value;
  return tile && !gap.value ? realTiles.value.filter(t => sharedEdge(tile, t) && (space.value || shareSide(t.node, tile.node))) : [];
});
const chosen = ref<number>();
const neighbour = computed(() => adjoining.value.find(t => t.node.id === chosen.value) ?? adjoining.value[0]);
const boundary = computed(() => active.value && neighbour.value && sharedEdge(active.value, neighbour.value));
watch(() => node.value?.id, () => { chosen.value = undefined; }, { flush: 'sync' });
function showBoundary(a: AtlasTile, b: AtlasTile) {
  chosen.value = b.node.id;
  clear();
  board.value?.locate({ x: (a.offset.x + b.offset.x) / 2, y: (a.offset.y + b.offset.y) / 2 });
}
function chooseEdge(event: Event) {
  const id = Number((event.target as HTMLSelectElement).value);
  const target = adjoining.value.find(t => t.node.id === id);
  if (active.value && target) showBoundary(active.value, target);
}
// A link can request a particular side. It never authorizes or initiates a read by ID.
// Wait for the normal adjacency check and give up if the player already moved the map.
let requestedEdge: number | undefined;
function cancelEdge() { requestedEdge = undefined; }
watch([tiles, loading], () => {
  if (!requestedEdge || loading.value || !active.value) return;
  const target = adjoining.value.find(t => t.node.id === requestedEdge);
  if (!target) return;
  cancelEdge();
  showBoundary(active.value, target);
}, { flush: 'post' });
function pick(p: MapPoint) {
  const tile = tileAt(tiles.value, p);
  if (!tile || loading.value) return;
  focusTile(tile.node.id);
  const found = hits(p);
  const target = found.length === 1 && !equipment(p) ? found[0] : undefined;
  mark.value = { tile: tile.survey?.source ?? tile, path: tile.survey?.path, points: [p], object: tile.map.items.find(n => n.id === target?.id) };
  if (selected.value && accessible(selected.value)) prepare(selected.value.id);
}
function select(n: WorldNode) {
  if (loading.value && n.parent_id !== node.value?.id) return;
  const tile = tiles.value.find(t => t.node.id === n.parent_id);
  const original = tile?.map.items.find(child => child.id === n.id);
  if (!tile || !original) return;
  focusTile(tile.node.id);
  mark.value = { tile, points: [scenePoint(tile, original.coordinates)], object: original };
  if (accessible(original)) prepare(original.id);
}
function locate(n: WorldNode) { select(n); if (selection.value[0]) board.value?.locate(selection.value[0]); }

let request = 0;
let refreshing: AtlasTile | undefined;
watch([active, gap], () => {
  if (!refreshing) return;
  // A drag can change the active camp before the address settles.
  refreshing = undefined;
  request++;
  loading.value = false;
  error.value = '';
}, { flush: 'sync' });
function retry() {
  if (!loading.value) void load(!!refreshing);
}
// The route contains no cell contents, character, permissions or session state.
// Replace within one map, push only on a settled change of map. Never reload our own write.
let pendingAddress: ReturnType<typeof setTimeout> | undefined;
let ownAddress = '';
// A lazy route may take longer to import than the camera debounce.
// In particular a pending URL replace must never win over Back or Forward.
let navigating = false;
let budgetReturn = spectator ? undefined : takeBudgetReturn(router, router.options?.history.state.position, route.fullPath, owner.value, session.value);
let departure: unknown;
const removeBefore = router.beforeEach?.(to => {
  departure = router.options?.history.state.position;
  if (to.fullPath !== ownAddress) {
    navigating = true;
    clearTimeout(pendingAddress);
  }
});
const removeAfter = router.afterEach?.((to, from, failure) => {
  navigating = false;
  const tile = active.value;
  if (spectator || failure || !tile || gap.value || loading.value || to.hash !== '#finance'
    || to.path !== '/world/nodes/' + tile.node.id || !canViewBudget(tile.node)) return;
  const position = departure;
  if (typeof position !== 'number') return;
  const saved = localMark.value;
  rememberBudgetReturn(router, {
    position, address: from.fullPath, node: tile.node.id, owner: owner.value, session: session.value,
    camera: board.value?.readCamera?.(),
    selection: saved && !saved.path && saved.points.length === 1
      ? { point: localPoint(tile, saved.points[0]), object: saved.object?.id } : undefined,
  });
});
function encodeFromRoute() { const view = decodeCamera(route.query?.camera); return view && encodeCamera(view); }
function address(id: number, camera?: string) {
  if (props.home || spectator) return { path: '/', query: exterior.query(id, route.query, camera), hash: route.hash };
  const query = { ...route.query };
  delete query.edge;
  if (camera) query.camera = camera;
  else delete query.camera;
  return { path: '/world/atlas/' + id, query, hash: route.hash };
}
const dock = ref<HTMLElement>();
// Attach to the anchor of the actual sprite even when a different part of
// the building's footprint was tapped. Keep the selected plot unchanged.
const dockLabel = computed(() => {
  const tile = pickedTile.value, point = selection.value[0];
  if (spectator || !tile || !point) return;
  const target = isCentre.value ? tile.node : selected.value;
  if (target) {
    const anchor = isCentre.value ? point : scenePoint(tile, target.coordinates);
    const small = !isCentre.value && campsite(tile.node) && !target.details.exterior;
    const tall = isCentre.value || (tile.node.type === 'PLOT' && objectKind(tile.node) === 'camp' && tile.map.items.length <= 5);
    const factor = small ? .52 : 1;
    const sprite = objectArt(target);
    const count = hits(anchor).filter(n => same(n.coordinates, anchor)).length;
    return { anchor, text: target.label + (count > 1 ? ' ×' + count : ''),
      rise: sprite ? (tall ? 111 : 89) * factor : 39, base: sprite ? 43 * factor : 25,
      player: target.id === playerMark.value?.id, progress: displayedProgress(target, workSignal.value) };
  }
  if (item.value) {
    const sprite = furnishing(item.value);
    return { anchor: point, text: item.value.name || 'Предмет', rise: sprite ? 83 : 14, base: sprite ? 37 : 14 };
  }
  if (civicSelected.value) {
    const place = civicPlace(tile);
    const prop = place && civicCell(place, point)?.decor;
    const size = prop?.size ?? 100;
    return { anchor: point, text: stall.value?.name ?? service[civicSelected.value].title, rise: size * .7, base: size * .3 };
  }
});
let clip: { top: number; bottom: number } | undefined;
watch(dock, (element, _, cleanup) => {
  const area = mapArea.value;
  if (!element || !area?.getBoundingClientRect || typeof window === 'undefined') return;
  const header = document.querySelector('.site-header'), bar = document.querySelector('.mobile-nav');
  function measure() {
    const rect = area!.getBoundingClientRect();
    const top = header?.getBoundingClientRect().bottom ?? 0;
    const bottom = bar?.getBoundingClientRect().top || window.innerHeight;
    clip = { top: Math.max(0, top - rect.top), bottom: Math.min(rect.height, bottom - rect.top) };
    positionDock();
  }
  const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
  for (const item of [area, element, header, bar]) if (item) observer?.observe(item);
  window.addEventListener('scroll', measure, { passive: true });
  measure();
  cleanup(() => {
    clip = undefined;
    observer?.disconnect();
    window.removeEventListener('scroll', measure);
  });
}, { flush: 'post' });
function positionDock() {
  const el = dock.value, label = dockLabel.value, point = label?.anchor ?? selection.value[0];
  if (!el || !point) return;
  const p = board.value?.controlPoint?.(point);
  if (!p) return;
  const box = { width: el.offsetWidth, height: el.offsetHeight };
  const pad = Math.min(68, rowHeight * p.scale);
  const pos = dockPosition(p, box, label ? label.rise * p.scale : pad, label ? label.base * p.scale : pad, clip);
  el.dataset.side = pos.below ? 'below' : 'above';
  el.style.visibility = pos.visible ? 'visible' : 'hidden';
  el.toggleAttribute('data-level-right', pos.visible && pos.levelRight);
  el.toggleAttribute('data-zoom-left', pos.visible && pos.zoomLeft);
  el.style.transform = 'translate3d(' + Math.round(pos.x) + 'px,' + Math.round(pos.y) + 'px,0)';
}
watch([board, dock, () => selection.value[0], () => controls.value.length, dockLabel, marketNode, walk, () => workTarget.value?.type], positionDock, { flush: 'post' });
function rememberCamera() {
  positionDock();
  clearTimeout(pendingAddress);
  if (navigating || loading.value || !node.value || error.value || requestedEdge || transition) return;
  pendingAddress = setTimeout(async () => {
    if (navigating || loading.value || !node.value || error.value || transition || !router.resolve) return;
    const view = board.value?.readCamera?.();
    const camera = view && encodeCamera(view);
    if (!camera) return;
    const id = node.value.id;
    const to = address(id, camera);
    const expected = router.resolve(to).fullPath;
    if (route.fullPath === expected) return;
    ownAddress = expected;
    try {
      // Canonicalising a legacy yard must not trap Back on its old address.
      if (atlasId.value && Number(atlasId.value) !== id && !exterior.yard(Number(atlasId.value))) await router.push(to);
      else await router.replace(to);
    } finally { if (ownAddress === expected) ownAddress = ''; }
  }, 260);
}
watch(() => node.value?.id, rememberCamera);
let transition: { from: number; to: number; pivot?: MapPoint } | undefined;
function visit(id: number, pivot?: MapPoint) {
  if (loading.value || !node.value) return;
  const tile = tiles.value.find(t => !t.survey && t.node.id === id);
  if (tile && !spectator) { centre(tile); return; }
  if (Number(atlasId.value) === id && !route.query?.edge) { void load(); return; }
  clearTimeout(pendingAddress);
  transition = { from: node.value.id, to: id, pivot };
  void router.push(address(id));
}
function open(n: WorldNode) {
  if (accessible(n)) visit(n.id);
  else if (n.type === 'BED' || ownProject(n)) select(n);
}
async function load(refresh = false) {
  if (refresh && loading.value) return;
  const turn = ++request;
  const back = budgetReturn;
  budgetReturn = undefined;
  const previous = transition;
  transition = undefined;
  // Keep the authorised overview until a fresh response actually replaces it.
  refreshing = refresh ? active.value : undefined;
  const source = refreshing;
  // A late denial still matters if this exact snapshot remains in the camera.
  // A different session or a newer snapshot of the same ID must not be cleared.
  const deny = () => {
    if (turn === request || (source && (space.value ? geography.value : tiles.value).includes(source))) accessLost();
  };
  const id = source?.node.id ?? (atlasId.value == null ? null : Number(atlasId.value));
  if (spectator && node.value) publicNotice.value = '';
  loading.value = true; error.value = '';
  try {
    if (id !== null && (!Number.isSafeInteger(id) || (id < 1 && !(spectator && exterior.yard(id))))) throw new Error('invalid-node');
    // A preloaded screen is not a current permission check for a public URL.
    let page = spectator || id === null || refresh ? await readScreen(id) : await read(id);
    if (accessRevoked(page)) { deny(); return; }
    if (turn !== request) return;
    if (spectator && !page.navigation) {
      reset(); clear(); error.value = 'Пока нет открытой карты мира.'; return;
    }
    if (route.params.country) {
      const match = page.map?.items.find(n => n.type === 'COUNTRY' && n.code === route.params.country);
      if (!match) { error.value = 'Страна недоступна.'; return; }
      await router.replace(address(match.id, encodeFromRoute()));
      return;
    }
    if (props.home && !spectator && !refresh && route.query.yard && page.navigation?.node.type === 'SETTLEMENT') {
      const matches = page.map?.items.filter(n => campsite(n) && n.coordinates.x + ',' + n.coordinates.y === route.query.yard);
      if (matches?.length === 1) {
        await router.replace(address(matches[0].id, encodeFromRoute()));
        return;
      }
    }
    const first = id === null && page.camps?.[0];
    if (first && page.navigation?.node.id !== first.id) {
      page = await read(first.id);
      if (turn !== request) return;
      if (accessRevoked(page)) { deny(); return; }
    }
    const tile = atlasTile(page);
    if (!tile) { error.value = 'Карта недоступна.'; return; }
    refreshing = undefined;
    if (refresh) reset();
    if (spectator && tile.node.id > 0) emit('public-open', tile.node.id);
    clear();
    const edge = route.query?.edge;
    requestedEdge = typeof edge === 'string' && /^[1-9]\d*$/.test(edge) ? Number(edge) : undefined;
    show(tile, spectator);
    anchor.value = tile.node.id;
    const arrival = previous?.to === tile.node.id ? previous : undefined;
    const returning = arrival && tile.map.items.find(n => n.id === arrival.from);
    const resume = back?.node === tile.node.id && canViewBudget(tile.node) ? back : undefined;
    if (returning) select(returning);
    else if (resume?.selection && active.value) mark.value = restoreSelection(active.value, resume.selection, ownProject);
    await nextTick();
    if ((props.home || spectator) && turn === request && route.hash === '#atlas' && !refresh) container.value?.scrollIntoView?.({ block: 'start' });
    if (turn === request) board.value?.frameAt(arrival?.pivot, arrival || requestedEdge ? undefined : resume?.camera ?? decodeCamera(route.query?.camera));
  } catch (reason) {
    if (accessDenied(reason)) {
      if (spectator && turn === request && id) {
        if (id > 0) emit('public-denied', id);
        const prior = node.value?.id;
        if (prior && prior !== id && !refresh) {
          // Drop the whole snapshot (including a possibly revoked child).
          // Re-open the previous level only through another authorised GET.
          const camera = board.value?.readCamera?.();
          reset(); clear(); anchor.value = null;
          publicNotice.value = 'Место из ссылки больше недоступно.';
          await router.replace(address(prior, camera && encodeCamera(camera)));
          return;
        }
      }
      deny();
    } else if (turn === request) error.value = worldError(reason);
  } finally { if (turn === request) loading.value = false; }
}
watch(() => auth.state.auth.revision, () => {
  transition = undefined;
  anchor.value = null;
  reset();
  clear();
  // The home page remounts with a new transport on login or logout.
  if (!props.home) void load();
}, { flush: 'sync' });
watch(() => route.fullPath, path => {
  if (ownAddress && path === ownAddress) { ownAddress = ''; return; }
  clearTimeout(pendingAddress);
  ownAddress = '';
  void load();
}, { immediate: true });
onScopeDispose(() => { clearTimeout(pendingAddress); removeBefore?.(); removeAfter?.(); request++; });

// The existing public chronicle supplies invalidations. Keep polling bounded even
// when movement produces no chronicle entry. Never request a presence channel.
if (spectator && typeof document !== 'undefined' && typeof window !== 'undefined') {
  let timer: ReturnType<typeof setTimeout>;
  let disposed = false, running = false;
  function schedule(delay: number) {
    clearTimeout(timer);
    if (!disposed) timer = setTimeout(sync, delay);
  }
  async function sync() {
    if (running || disposed) return;
    running = true;
    const checkPlacement = pending;
    pending = false;
    try {
      if (document.visibilityState === 'hidden' || loading.value || gap.value) return;
      const tile = active.value;
      if (!tile) { await load(); return; }
      const version = request;
      const next = await refreshTile(tile, new Set(), () => !disposed && request === version,
        () => accessLost(tile.node.id), ids => import('@/services/api/publicAtlas')
          .then(api => api.publicFrames(tile.node.id, exterior, ids, checkPlacement)));
      const saved = mark.value;
      if (next && saved?.tile === tile) {
        if (stall.value) marketRevision.value++;
        const object = next.map.items.find(row => row.id === saved.object?.id);
        mark.value = saved.object && !object ? undefined : { ...saved, tile: next, object };
      }
    } finally { running = false; schedule(30000); }
  }
  let pending = false;
  function invalidate() {
    if (!pending && !running) { pending = true; schedule(5000); }
  }
  watch(() => props.publicRevision, invalidate);
  const resume = () => { if (document.visibilityState === 'visible') invalidate(); };
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', resume);
  schedule(30000);
  onScopeDispose(() => {
    disposed = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', resume);
  });
}

const AtlasChronicle = defineAsyncComponent(() => import('./AtlasChronicle.vue'));
const WorldPresenceUsers = defineAsyncComponent(() => import('./WorldPresenceUsers.vue'));
const WorldHeroFinances = defineAsyncComponent(() => import('./WorldHeroFinances.vue'));
const AtlasStorageDialog = defineAsyncComponent(() => import('./AtlasStorageDialog.vue'));
const storageNode = computed(() => {
  const n = node.value;
  return n && owner.value && !gap.value && n.owned_by_me && n.owner?.owned_by_me !== false &&
    nodeFeatures(n, screen.value?.capabilities ?? null).storage ? n.id : undefined;
});
const storage = useAtlasStorage({
  command,
  get nodeId() { return storageNode.value; },
  get scope() { return [owner.value, session.value, storageNode.value, location.value?.node_id, !!location.value?.journey].join(':'); },
  get selected() {
    if (!storageNode.value || subdivision.value || !cell.value || location.value?.journey) return;
    if (isCentre.value) return storageNode.value;
    if (selected.value?.owned_by_me && selected.value.status === 'active') return selected.value.id;
  },
  get revision() { return node.value?.revision; },
  get writable() { return !!writable.value && !updating.value && !loading.value && !!storageNode.value; },
});
const { open: storageOpen, selected: warehouse } = storage;
function reconcile(...args: Parameters<typeof reconcileMap>) {
  const [id, , recovered] = args;
  if (recovered && node.value?.id === id) storage.invalidate();
  reconcileMap(...args);
}
const movingDisabled = computed(() => !storage.writable.value || storage.loading.value || storage.locked.value || !!command.pending.value);
watch(warehouse, positionDock, { flush: 'post' });
const people = ref(false);
const menu = ref<HTMLDetailsElement>();
const trail = ref<HTMLElement>();
watch([active, gap, context], () => {
  if (trail.value) trail.value.scrollLeft = trail.value.scrollWidth;
}, { flush: 'post' });
const panel = ref<'info' | 'places' | 'items'>();
const info = ref<HTMLButtonElement>();
function dismissTools() {
  if (panel.value) info.value?.focus?.({ preventScroll: true });
  closeTools();
}
const level = computed(() => subdivision.value && !gap.value ? subdivision.value.level - 1 : space.value ? depth.value : Math.max(0, (screen.value?.navigation?.breadcrumbs.length ?? 1) - 1));
const title = computed(() => {
  const n = node.value;
  if (!n || gap.value) return (context.value.at(-1)?.label || 'Мир') + ' · Неизученная территория';
  return campsite(n) && !/стоянк/iu.test(n.label) ? 'Стоянка «' + n.label + '»' : n.label;
});
const mapTitle = computed(() => {
  const n = node.value;
  if (!n || gap.value) return 'Карта местности';
  switch (n.type) {
    case 'WORLD': return 'Карта мира';
    case 'COUNTRY': return 'Карта страны';
    case 'REGION': return 'Карта региона';
    case 'SETTLEMENT':
      if (n.details.settlement_kind === 'city') return 'Карта города';
      if (n.details.settlement_kind === 'village') return 'Карта деревни';
      return 'Карта поселения';
    case 'PLOT':
      if (campsite(n)) return 'Карта стоянки';
      if (n.details.plot_kind === 'garden') return 'Карта огорода';
      if (n.details.plot_kind === 'square') return 'Карта площади';
      return 'Карта участка';
    default: return 'Карта · ' + nodeLabels[n.type];
  }
});
const plural = new Intl.PluralRules('ru');
function players(count: number) {
  const form = plural.select(count);
  return count + (form === 'one' ? ' игрок' : form === 'few' ? ' игрока' : ' игроков');
}
function closeTools() {
  panel.value = undefined;
  if (menu.value?.open) menu.value.open = false;
}
function togglePanel(target: 'info' | 'places' | 'items') {
  const next = panel.value === target ? 'info' : target;
  closeTools();
  panel.value = next;
}
function locateItem(p: MapPoint) {
  if (!active.value) return;
  const point = scenePoint(active.value, p);
  pick(point);
  board.value?.locate(point);
}
watch([active, gap, subdivision], () => { closeTools(); people.value = false; });
</script>

<template lang="pug">
section.container.camp(id="atlas" ref="container" :class="{ spectator, 'home-atlas': home }" :style="{ minHeight: minimum + 'px' }" @keydown.esc="dismissTools")
  p(v-if="loading && !node" role="status" aria-label="Загрузка карты")
    font-awesome-icon(icon="spinner" spin)
  div(v-if="error && !node" :role="spectator ? 'status' : 'alert'")
    p {{ error }}
    button(:disabled="loading" @click="retry") Повторить
    router-link(v-if="spectator && atlasId" :to="{ path: '/', query: publicAtlasQuery(null, route.query) }") Весь мир
    router-link(v-else-if="home && atlasId" :to="{ path: '/', query: publicAtlasQuery(null, route.query) }") Моя карта
    router-link(v-else-if="!spectator" to="/world") К миру
  slot(v-if="spectator && error && !node" name="chronicle")
  template(v-if="node && map && map.bounds && screen?.navigation && bounds && sceneMap")
    nav.trail(data-atlas-trail ref="trail" aria-label="Уровни карты")
      span(v-if="!gap && screen.navigation.breadcrumbs.length === 1" aria-current="page") {{ node.label }}
      template(v-for="n in (gap ? context : screen.navigation.breadcrumbs)" :key="n.id")
        button(v-if="gap || n.id !== node.id" @click="visit(n.id)") {{ n.label }}
    h1.sr-only {{ title }}
    p(v-if="!spectator && !atlasId && !screen.camps?.length" role="status") Доступных стоянок нет. Показана доступная карта.
    .layout
      section.canvas(aria-label="Карта" @pointerdown.capture="cancelEdge" @wheel.capture="cancelEdge" @keydown.capture="cancelEdge")
        header.toolbar
          .facts
            span.occupants(v-if="observing && !gap" :aria-label="players(count)")
              font-awesome-icon(icon="users" aria-hidden="true")
              | {{ count }}
            button.occupants(v-if="!observing" type="button" aria-haspopup="dialog" :aria-label="players(count)" title="Персонажи в объекте и его ветке" :disabled="gap || !owner" @click="people = true")
              font-awesome-icon(icon="users" aria-hidden="true")
              | {{ count }}
            template(v-if="!gap && owner")
              .budget(v-if="canViewBudget(node)")
                world-hero-finances(:key="[owner, session, node.id].join(':')" :node="node" :owner="owner" :session="session" :revision="node.revision"
                :atlas-command="budgetCommand" :payment-revision="budgetRevision" :writable="!!writable && !updating" :disabled="loading")
              world-presence-users(v-if="people" :key="node.id" :node-id="node.id" :label="node.label" @close="people = false")
          button.storage-trigger(v-if="workTarget && !cell" type="button" :title="workTarget.label" :aria-label="workTarget.label" :aria-expanded="workTarget.type === 'garden' ? undefined : workOpen" :disabled="loading || (locked && !verifyTool)" @click="toggleWork")
            font-awesome-icon(:icon="workTarget.icon" aria-hidden="true")
          button.storage-trigger(v-if="marketNode && !cell" type="button" :aria-label="tradeLabel" :title="tradeLabel" aria-haspopup="dialog"
            :disabled="loading || locked" @click="closeTools(); marketOpen = true")
            font-awesome-icon(icon="store" aria-hidden="true")
            span Рынок
          template(v-if="storageNode")
            button.storage-trigger(type="button" aria-label="Хранилище объекта" title="Хранилище объекта" aria-haspopup="dialog"
              :aria-expanded="storageOpen" :disabled="loading || updating || storage.sending.value" @click="closeTools(); storage.show()")
              font-awesome-icon(:icon="faWarehouse" aria-hidden="true")
              span Хранилище
            atlas-storage-dialog(v-if="storageOpen" :storage="storage")
          button.info-trigger(ref="info" type="button" aria-label="Сведения о карте" :title="title" aria-controls="atlas-info" :aria-expanded="!!panel" @click="panel ? closeTools() : togglePanel('info')")
            font-awesome-icon(:icon="faCircleInfo" aria-hidden="true")
        atlas-market-dialog(v-if="marketOpen && marketNode" :key="[owner, session, marketNode.id].join(':')" :owner="owner" :session="session"
          :node-id="marketNode.id" :stall="stall" :direct="directTrade" :revision="marketRevision" :budget-mode="marketBudget"
          :wallet="String(auth.getters['auth/credits'] ?? '')" :position="location?.revision"
          :is-here="!!here(marketNode) && !location?.journey" :writable="!!screen.capabilities?.world_write && !locked && !loading" @close="marketOpen = false")
        .objects#atlas-info(v-if="panel" role="region" aria-label="Сведения о карте")
          strong {{ title }}
          button.away(v-if="remote?.id" type="button" :disabled="loading" :aria-label="remote.label + '. Показать на карте'" @click="visit(remote.id); closeTools()")
            font-awesome-icon(:icon="faLocationDot" aria-hidden="true")
            | {{ remote.label }}
          p(v-else-if="remote") {{ remote.label }}
          p(v-else-if="!gap && here(node)") Вы здесь
          .lists(v-if="!gap && !subdivision")
            button(:aria-expanded="panel === 'places'" :aria-label="campsite(node) ? 'Постройки' : 'Объекты'" @click="togglePanel('places')")
              font-awesome-icon(icon="house" aria-hidden="true")
              | {{ campsite(node) ? 'Постройки' : 'Объекты' }}
            button(v-if="!observing" :aria-expanded="panel === 'items'" aria-label="Предметы" @click="togglePanel('items')")
              font-awesome-icon(icon="cube" aria-hidden="true")
              | Предметы
          template(v-if="panel === 'places'")
            p(v-if="!map.items.length") Здесь пока нет объектов.
            button(v-for="n in map.items" :key="n.id" :aria-pressed="selected?.id === n.id" @click="locate(n); closeTools()")
              font-awesome-icon(:icon="sceneIcon(n, objectKind(n))")
              | {{ n.label }}
              span {{ n.coordinates.x }}, {{ n.coordinates.y }}
            p(v-if="capabilities.canBuild") Для размещения выберите свободную клетку.
          template(v-else-if="panel === 'items'")
            p(v-if="!map.equipment_cells?.length") На карте нет размещённых предметов.
            button(v-for="p in map.equipment_cells" :key="p.x + ',' + p.y" @click="locateItem(p); closeTools()")
              font-awesome-icon(:icon="p.icon || 'cube'")
              | {{ p.name || 'Предмет' }}
              span {{ p.x }}, {{ p.y }}
            p(v-if="capabilities.canPlace") Для размещения выберите свободную клетку.
        .viewport(ref="mapArea" @pointerdown.capture="closeTools" @wheel.capture="closeTools")
          span.level(:title="mapTitle")
            span.long Уровень
            span.short Ур.
            |  {{ level + 1 }}
          .dock(v-if="!spectator && cell" ref="dock" role="group" aria-label="Действия на карте"
            @pointerdown="board?.toolStart($event)" @pointerup="board?.toolEnd($event)" @pointercancel="board?.toolEnd($event)"
            @lostpointercapture="board?.toolEnd($event)" @click.capture="board?.toolClick($event)")
            .dock-actions
              button.walk-to(v-if="walk" type="button" :title="walk.label" :aria-label="walk.label"
                :disabled="loading || locked || presence.busy.value || !!walk.reason" @click="startWalk")
                font-awesome-icon(:icon="presence.busy.value ? 'spinner' : 'person-walking'" :spin="presence.busy.value" aria-hidden="true")
              button(v-if="workTarget" type="button" :title="workTarget.label" :aria-label="workTarget.label" :aria-expanded="workTarget.type === 'garden' ? undefined : workOpen" :disabled="loading || (locked && !verifyTool)" @click="toggleWork")
                font-awesome-icon(:icon="workTarget.icon" aria-hidden="true")
              button(v-if="marketNode" type="button" :title="tradeLabel" :aria-label="tradeLabel" aria-haspopup="dialog"
                :disabled="loading || locked" @click="closeTools(); marketOpen = true")
                font-awesome-icon(icon="store" aria-hidden="true")
              template(v-if="warehouse")
                button.bulk(type="button" title="Забрать всё в рюкзак" aria-label="Забрать всё в рюкзак" :disabled="movingDisabled" @click="storage.transfer(false)")
                  font-awesome-icon(:icon="faBagShopping" aria-hidden="true")
                  font-awesome-icon(:icon="faArrowLeft" aria-hidden="true")
                button.bulk(type="button" title="Выгрузить всё на склад" aria-label="Выгрузить всё на склад" :disabled="movingDisabled" @click="storage.transfer(true)")
                  font-awesome-icon(:icon="faArrowRight" aria-hidden="true")
                  font-awesome-icon(:icon="faWarehouse" aria-hidden="true")
                button(type="button" title="Перенести предметы" aria-label="Перенести предметы" aria-haspopup="dialog" :disabled="storage.locked.value" @click="storage.show(warehouse.id)")
                  font-awesome-icon(:icon="faRightLeft" aria-hidden="true")
              button(v-for="control in controls" :key="control.code" type="button" :class="{ 'clear-cell': control.code === 'clear' }"
                :title="control.label" :aria-label="control.progress || control.label" :disabled="control.disabled" :aria-expanded="control.expanded"
                :aria-busy="control.code === 'survey' ? !!control.progress : undefined" @click="useControl(control, $event)")
                font-awesome-icon(:icon="control.progress ? 'spinner' : control.icon" :spin="!!control.progress" aria-hidden="true")
            .dock-caption(v-if="dockLabel" :title="dockLabel.text")
              font-awesome-icon.player-location(v-if="dockLabel.player" :icon="faLocationDot" color="#ff8a14" aria-label="Вы здесь")
              span {{ dockLabel.text }}
              b.attention(v-if="attention" :title="attention" :aria-label="attention") !
              .work-bar(v-if="dockLabel.progress !== undefined" role="progressbar" :aria-valuenow="dockLabel.progress" aria-label="Готовность" :style="{ '--done': dockLabel.progress + '%' }")
          world-map-board(@camera-change="rememberCamera" :key="space?.entry" ref="board" overview single :docked="!!dockLabel" :location-id="visibleLocation?.node_id ?? null" :player-mark="playerMark?.id" :presence="presence.counts.value" :space="space" :levels="levels" :viewport="viewport" :tiles="tiles" :geography="geography" :boundary="boundary" :focus-tile="focusTile" :prepare="prepare" :node="node" :map="sceneMap" :bounds="bounds" :selection="sceneMark?.points ?? selection" :selected-node="sceneMark?.object" :can-add="false"
            :placement-preview="previewing" :choose="pick" :select-marker="select" :select-area="noop" :clear-selection="clear" :show-actions="noop" :open-node="open" :drop-seed="noop"
            :cell-price="cellPrice" :can-explore-cell="canExplore" :occupied="occupied" :equipment="equipment" :navigate="visit")
          span.progress(v-if="loading || searching || updating" role="status" aria-label="Загрузка карты")
            font-awesome-icon(icon="spinner" spin)
          .failed(v-if="error" role="alert")
            span {{ error }}
            button(:disabled="loading" @click="retry") Повторить
          p.warning(v-if="!gap && issues.length" role="alert") Пересечение объектов или выход за карту · {{ issues.join(' · ') }}
        p.warning(v-if="!storageOpen && (storage.sending.value || storage.error.value)" role="status")
          font-awesome-icon(v-if="storage.sending.value" icon="spinner" spin aria-hidden="true")
          | {{ storage.progress.value || storage.error.value }}
        p.warning(v-if="status" role="status") {{ status }}
      aside
        details.surroundings(ref="menu" @pointerdown.capture="cancelEdge" @keydown.capture="cancelEdge" @toggle="menu?.open && (panel = undefined)")
          summary(title="Соседние карты и стоянки" aria-label="Соседние карты и стоянки") •••
          .drawer
            .layouts(role="group" aria-label="Доступные стоянки")
              button(v-for="camp in screen.camps" :key="camp.id" :aria-pressed="!gap && node.id === camp.id" @click="visit(camp.id); closeTools()") {{ camp.mine ? 'Моя · ' + camp.label : camp.npc ? 'Стоянка бота' : camp.label }}
              button(:disabled="loading" @click="load(true); closeTools()")
                font-awesome-icon(icon="rotate")
                | Обновить карту
            p(v-if="neighbourInfo && !gap && !adjoining.length") {{ neighbourInfo }}
            .neighbours(v-if="realTiles.length > 1" role="group" aria-label="Объекты на общей карте")
              button(v-for="t in realTiles" :key="t.node.id" :aria-pressed="!gap && t.node.id === node.id" @click="centre(t); closeTools()")
                font-awesome-icon(v-if="t !== active" icon="arrow-right" aria-hidden="true" :style="{ transform: direction(t) }")
                | {{ t.node.label }}
            .edges(v-if="!gap && active && neighbour")
              button(@click="showBoundary(active, neighbour); closeTools()") Показать границу
              select(v-if="adjoining.length > 1" aria-label="Соседняя карта" :value="neighbour.node.id" @change="chooseEdge")
                option(v-for="t in adjoining" :key="t.node.id" :value="t.node.id") {{ t.node.label }}
              span(v-else) {{ neighbour.node.label }}
            router-link.pair(v-if="!spectator && !gap && otherPair" :to="otherPair.to") {{ campsite(node) ? 'Граница других стоянок' : 'Граница других объектов' }} · {{ otherPair.label }}
            router-link.pair(v-if="!spectator && !gap && innerPair" :to="innerPair.to") {{ campsite(node) ? 'Граница внутри стоянки' : 'Граница стоянок' }} · {{ innerPair.label }}
        section.card(v-if="gap" aria-live="polite")
          h2 {{ searching ? 'Загружаем участок…' : 'Нет открытого объекта' }}
          p Двигайте карту дальше или отдалите её, чтобы увидеть окрестности.
          button(@click="load()") Вернуться к исходному объекту
        section.card(v-else-if="observing || selected?.publicMap" aria-live="polite")
          .kicker
            font-awesome-icon(:icon="selected ? sceneIcon(selected, objectKind(selected)) : 'map'")
            | {{ selected ? 'Выбрано на карте' : 'Обзор' }}
          p.warning(v-if="publicNotice" role="status") {{ publicNotice }}
          h2 {{ selected?.label ?? node.label }}
          market-stand(v-if="stall" :node-id="node.id" :stall="stall" :owner="0" :session="session" :revision="marketRevision")
          public-ground(v-if="!selected && !stall && node.id > 0 && !subdivision" :key="node.id" :node="node.id")
          p(v-if="selected?.details.exterior") {{ canOpen ? 'Внешний вид стоянки' : 'Без доступа внутрь' }}
          p(v-else-if="selected") {{ kind(selected) }}{{ selected.presence_count != null ? " · Внутри " + selected.presence_count : "" }}
          p(v-else) Объектов на карте · {{ map.items.length }}
          p(v-if="(selected ?? node).details.working") Идёт работа на стройке
          p(v-else-if="(selected ?? node).status === 'constructing'") Строится
          button(v-if="selected && canOpen" @click="open(selected)") Приблизить
        section.card(v-else aria-live="polite")
          .kicker
            font-awesome-icon(:icon="forumSelected ? 'comments' : build ? 'hammer' : selected ? sceneIcon(selected, objectKind(selected)) : item?.icon || 'map'")
            | {{ selection.length ? 'Выбрано на карте' : 'Обзор' }}
          h2 {{ civicSelected ? item?.name || service[civicSelected].title : isCentre ? node.label : selected?.label ?? item?.name ?? (cell ? (occupied(selection[0]) ? 'Занятый участок' : description) : node.label) }}
          p.alert-note(v-if="attention") {{ attention }}
          section.worksite(v-if="workOpen && workTarget" ref="workBlock" :key="[owner, session, workTarget.n.id].join(':')" :aria-label="workTarget.label")
            world-travel-notice(v-if="workTarget.type === 'bed' && !here(workTarget.n)" :node-id="workTarget.n.id" :session="session" message="Для работы на грядке нужно подойти к ней.")
            tool-service(v-if="workTarget.type === 'tools'" :node-id="workTarget.n.id" :session="session" :command="command" :here="!!here(workTarget.n)" :loading="loading")
            world-mining-panel(v-if="workTarget.type === 'source'" :node-id="workTarget.n.id" :session="session" :owner="owner" :revision="workTarget.n.revision" :writable="!loading && !locked" @changed="updateCell()")
            world-cultivation-panel(v-if="workTarget.type === 'bed'" :bed-id="workTarget.n.id" :session="session" :command="command")
          work-offer(v-if="focus?.owned_by_me && focus.status === 'active' && typeof focus.details.garden_rate === 'string' && owner && canOpen"
            :key="[owner,session,focus.id].join(':')" :owner="owner" :node-id="focus.id" :session="session"
            :enabled="!!focus.details.garden_hire" :rate="focus.details.garden_rate" :writable="!!screen.capabilities?.world_write && !locked && !loading" @changed="updateCell()")
          market-stand(v-if="stall && marketNode && !marketOpen" :node-id="marketNode.id" :stall="stall" :owner="owner" :session="session" :revision="marketRevision" :budget="!!marketBudget")
          p(v-if="selected && !build") {{ here(selected) ? 'Вы здесь · ' : '' }}{{ selected.owned_by_me ? 'Ваш объект' : selected.owner?.user?.username ?? kind(selected) }} · Внутри {{ selected.child_count }}
          p(v-else-if="item?.quantity") Количество · {{ item.quantity }}
          p(v-else-if="!cell && subdivision") Выберите клетку на карте.
          p(v-else-if="!cell && !build") Объектов на карте · {{ map.items.length }}. Выберите объект или участок. Осмотр не перемещает персонажа.
          p(v-if="isCentre") Центр объекта · {{ kind(node) }}
          p(v-else-if="ring === 1") Двор · место для декора
          p(v-else-if="ring === 2") Внешний край участка
          p.land-info(v-if="resource && !civicSelected") {{ cell ? 'Местность' : 'Преобладает' }} · {{ resource }}
          p(v-if="walkTarget && (presence.error?.value || walk?.reason)" role="status") {{ presence.error?.value || walk?.reason }}
          small.walk-hint(v-else-if="walk")
            font-awesome-icon(icon="person-walking" aria-hidden="true")
            |  {{ walk.hint }}
          p(v-if="notice" role="status") {{ notice }}
          p(v-if="command.error.value" role="alert") {{ command.error.value }}
          button(v-if="command.pending.value && !command.busy.value && writable && (command.pending.value.path.startsWith('/nodes/' + node.id + '/map-') || command.pending.value.path === '/storage/transfer' || command.pending.value.path.startsWith('/professions/') || command.pending.value.path === '/nodes/' + node.id + '/garden-expand')" @click="storage.ownPending.value ? storage.transfer() : command.retry()") Проверить предыдущую операцию
          button(v-if="command.pending.value?.path === '/storage/tool-repair' && !command.busy.value && !workOpen" @click="command.retry()") Проверить предыдущий ремонт инструмента
          p(v-if="selected?.type === 'BED' && selected.status === 'active' && !selected.details.unlocked && (!writable || !node.permissions?.storage || node.details.plot_kind !== 'garden')") Грядка закрыта. Покупка доступна владельцу в огороде с поочерёдным открытием грядок.
          world-garden-panel(v-if="selected?.type === 'BED' && selected.status === 'active' && !selected.details.unlocked && writable && node.permissions?.storage && node.details.plot_kind === 'garden'" :key="selected.id" existing-only :atlas-bed-id="selected.id" :node-id="node.id" :session="session" :writable="!updating" :command="command")
          atlas-cell-actions(ref="surveyTools" :revision="node.revision" docked v-if="capabilities.showSurvey && cell" :key="placementKey" :map="map" :point="cell" :command="command" :disabled="updating" :path="path")
          template(v-if="placement")
            atlas-placement(v-if="capabilities.canBuild && palette === 'object'" :key="placementKey" :node-id="node.id" :point="placement" @preview="preview" @clear="clear")
              template(#default="choice")
                world-build-palette(:key="choice.template.id" :preset="choice.template" :node="node" :map="map" :selection="[placement]" :owner="owner" :session="session" :revision="node.revision" :writable="!locked" @changed="updateCell")
            world-placement-palette(v-if="capabilities.canPlace && palette === 'item'" :key="placementKey" :node="node" :map="map" :selection="[placement]" :session="session" :revision="node.revision" :command="command" :writable="!updating")
          p(v-if="resource && cell && node.type === 'SETTLEMENT'") На новой стоянке будет преобладать этот ресурс.
          world-start-panel(v-if="canSettle && cell" :key="node.id" :node="node" :spot="cell" :owner="owner" :writable="true" :session="auth.state.auth.revision" @placed="id => router.push('/world/atlas/' + id)")
          .building-state(v-if="build && !buildOpen" :data-stage="build.stage")
            .phase
              font-awesome-icon(:icon="build.icon" aria-hidden="true")
              | {{ build.label }}
            template(v-if="focus && typeof focus.details.condition === 'number' && Number(focus.details.max_condition) > 0")
              .meta
                span Прочность
                strong {{ focus.details.condition }}/{{ focus.details.max_condition }}
              progress(:value="focus.details.condition" :max="focus.details.max_condition" aria-label="Прочность")
          button.atlas-action.primary(v-if="canManageBuild && !buildOpen" :disabled="loading" :aria-expanded="buildOpen" :aria-label="managingRepair ? 'К ремонту' : 'К строительству'" @click="manageBuild")
            font-awesome-icon(:icon="managingRepair ? 'wrench' : 'hammer'" aria-hidden="true")
            span {{ managingRepair ? 'К ремонту' : 'К строительству' }}
          p(v-else-if="construction && !canManageBuild" role="status") Стройка доступна только для просмотра.
          world-repair-panel(v-if="focus?.status === 'active' && Number(focus.details.max_condition) > Number(focus.details.condition) && !managingRepair && canOpen && focus?.owned_by_me && owner && screen.capabilities?.world_write" embedded :key="focus.id" :node="focus" :owner="owner" :session="session" :writable="!loading" @changed="repairCreated")
          section.worksite(v-if="buildOpen && focus && canManageBuild" tabindex="-1" :aria-label="focus.label")
            world-build-panel(:key="focus.id" embedded :node-id="focus.id" :revision="focus.revision" :session="session" :owner="owner" @changed="buildChanged = true")
              p Здесь сейчас нет доступной стройки.
            button.back-to-map(type="button" aria-label="Вернуться к карте" @click="returnToMap")
              font-awesome-icon(icon="map")
              span Вернуться к карте
          world-estate-panel(v-if="owner && !spectator && !gap && campsite(node) && node.owned_by_me && node.status === 'active'" :key="node.id" :site="node.id" :owner="owner" :session="session" :revision="node.revision" :writable="!!writable && !loading && !updating" @changed="updateCell()")
          details.ground-items(v-if="owner && here(node) && !gap && !subdivision && screen.capabilities.storage_v2 && presence.groundEnabled.value" :key="'ground'+node.id" @toggle="showGround = $event.target.open")
            summary Предметы на земле
            world-ground(v-if="showGround" :key="owner + ':' + node.id" :owner="owner" :session="session" :node-id="node.id" @changed="load(true)" compact)
          template(v-if="civicSelected && owner && !gap")
            world-kitchen-panel(v-if="civicSelected === 'kitchen'" :key="node.id" :node-id="node.id" :owner="owner" :writable="!loading && screen.capabilities.world_write" :session="session" @changed="updateCell()")
            router-link(v-if="civicSelected === 'workshop' && screen.capabilities.storage_v2" :to="'/world/workspace/' + node.id") Открыть мастерскую
          atlas-forum(v-if="forumSelected" :key="node.id + ':' + session")
          router-link(v-if="!selected && node.details.plot_kind === 'square' && node.status === 'active' && accessible(node)" :to="{ name: 'square-topics', params: { id: node.id } }") {{ forumSelected ? 'Все темы форума' : 'Доска объявлений · Форум' }}
          button(v-if="level !== 4 && selected && canOpen" @click="open(selected)") Приблизить
        slot(v-if="spectator" name="chronicle")
        atlas-chronicle(v-if="owner && !gap && accessible(node)" :owner="owner" :observe-node="marketOpen || stall ? marketNode?.id : undefined" @observed="marketChanged"
          :place="node" :children="map.items" :node-id="node.id" :world="node.type === 'WORLD'" :session="auth.state.auth.revision" @return-to-map="scrollMapIntoView(true)" @reconcile="reconcile" @revoked="accessLost")
</template>
<style scoped>
/* Prevent the browser anchoring on the footer when the sticky bar shrinks.
   On a short page keep enough scroll range to remain past the threshold. */
:global(body:has([data-atlas-trail])) { overflow-anchor: none; }
:global(body:has(.site-header.compact) .camp:has([data-atlas-trail])) { margin-bottom: 1.5rem; }
.camp { width: 100%; max-width: 100rem; padding: .15rem clamp(.8rem, 1.3vw, 1.6rem) 2rem; color: var(--text); overflow-wrap: anywhere; }
.camp h1, .camp h2, .camp p { margin: 0; line-height: 1.22; }
.camp h1 { font-size: clamp(1.55rem,2.7vw,2.45rem); letter-spacing: -.025em; font-weight: 800; }
.camp h2 { font-size: 1.4rem; }
.camp p { color: var(--text-muted); line-height: 1.45; }
button, .atlas-action, .objects a, .drawer a, select {
  display: inline-flex; align-items: center; justify-content: center; gap: .6rem; padding: .5rem .85rem;
  font: inherit; font-weight: 650; color: var(--text); background: var(--bg-surface-2); cursor: pointer;
  min-height: 2.5rem; border: 1px solid #ffffff36; border-radius: .5rem; text-decoration: none;
}
button:hover, button[aria-expanded=true], button[aria-pressed=true], summary:hover, .objects a:hover, .drawer a:hover { color: var(--primary); }
.trail, .facts, .budget, .toolbar, .meta, .phase, .kicker { display: flex; align-items: center; gap: .75rem; }
.meta { justify-content: space-between; }
.sr-only { position:absolute; width:1px; height:1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
.trail { padding: 0 .75rem; gap: .55rem; flex-wrap: nowrap; overflow-x: auto; min-height: 1.8rem; scrollbar-width: none; white-space: nowrap; }
.lists { display:flex; gap:.35rem; }
.lists button { flex:1; padding-inline:.4rem; font-size:.85rem; min-height:44px; }
.toolbar .info-trigger { width:44px; padding-inline:0; flex:none; }
.objects .away { color:#78ebc8; }
.trail > span { font-size:.85rem; color:var(--text-muted); }
.trail button { flex-shrink: 0; }
.trail button, .facts button { padding: 0; background: none; border: 0; min-height: 1.7rem; }
.trail button { font-size: .9rem; color: var(--text-muted); }
.trail button:hover { color: var(--text); }
.trail button:not(:last-child)::after { content: '›'; padding-left: .1rem; }
.facts { gap: 1rem; flex: 1; min-width: 0; min-height: 44px; flex-wrap: nowrap; }
.facts .occupants { color: var(--text-muted); flex:none; min-width:44px; justify-content:flex-start; font-variant-numeric:tabular-nums; }
.budget { min-width: 0; overflow: auto; font-weight: 700; }
.budget :deep(.hero-finances-trigger) { padding: 0; min-height: 44px; font-size: 1.05rem; background: none; }

.budget:hover { color: var(--primary); }
.layout { display: grid; grid-template-columns: minmax(0,1fr) minmax(19rem,31%); gap: 1rem; align-items: start; }
.canvas, .card, .chronicle, .objects, .drawer { min-width: 0; background: var(--bg-surface); border: 1px solid #ffffff26; border-radius: .75rem; }
.canvas, .viewport, aside { position: relative; }
.dock { position: absolute; left: 0; top: 0; z-index: 2; display: flex; flex-direction: column; max-width: calc(100% - 8px); background: #080909f5; border-radius: 10px; visibility: hidden; box-shadow: 0 2px 7px #0006; }
.dock[data-side="below"] { flex-direction: column-reverse; }
.dock-actions { display: flex; flex-wrap: wrap; padding: 3px; gap: 3px; }
.dock:has(.dock-caption) { min-width: 7.5rem; box-shadow: inset 0 0 0 1px var(--primary), 0 2px 7px #0006; }
.dock-caption { display: flex; justify-content: center; align-items: center; gap: 4px; position: relative; min-height: 24px; padding: 3px 7px; color: white; font: 600 12px/1.2 Inter, system-ui, sans-serif; }
.dock-caption span { max-width: 9rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.dock-caption .attention { background: #ffae37; color: #1c1102; border-radius: 50%; width: 14px; text-align: center; }
.dock-caption:has(.work-bar) { padding-bottom: 8px; }
.dock-caption .work-bar { position: absolute; inset: auto 8px 4px; height: 3px; border-radius: 2px; background: linear-gradient(to right, #ff9016 var(--done), #49433a var(--done)); }
.dock button { flex: 1 0 44px; min-width: 44px; min-height: 44px; padding: 0; justify-content: center; background: #101214ed; color: #ffac45; border: 1px solid #ffffff52; box-shadow: 0 1px 6px #0006; touch-action: manipulation; }
.card .alert-note { color: #ffc574; }
.dock .bulk { gap:3px; font-size:.94rem; }
.dock .bulk .fa-arrow-left, .dock .bulk .fa-arrow-right { font-size:.7rem; }
.dock .clear-cell { color: white; }
.dock button[aria-expanded=true] { color: #15110c; background: var(--primary); }
.dock button:focus-visible { outline: 2px solid white; outline-offset: 1px; }
.viewport:has(.dock[data-level-right]) .level { left: auto; right: 3.25rem; }
.viewport:has(.dock[data-zoom-left]) :deep(.map-tools) { right: auto; left: 4px; }
.level .short { display: none; }
@media(max-width: 640px) { .level .long { display:none; } .level .short { display:inline; } }
@media(prefers-reduced-motion: reduce) { .camp :deep(.fa-spin) { animation: none; } }
.canvas, .chronicle { overflow: hidden; }
.toolbar { padding: .18rem .7rem; border-bottom: 1px solid var(--border); }
/* Keep the map at the same height when the tools disappear over an empty tile. */
.toolbar button { min-height: 44px; padding-block: .3rem; font-size: .94rem; background: #ffffff04; }
.toolbar button svg { font-size: 1.08rem; }
@media (min-width:39.01rem) and (max-width:70rem) {
  .toolbar > button.storage-trigger span { display:none; }
}
.canvas :deep(.board) { border-radius: 0; border: 0; position: relative; }
.canvas :deep(.pan-map) { height: clamp(25rem,calc(100svh - 15rem),46rem); max-height: none; aspect-ratio: auto; }
.canvas :deep(.map-tools), .canvas :deep(.zoom) { flex-direction: row-reverse; gap: 3px; }
.canvas :deep(.map-tools) { position: absolute; bottom: 4px; right: 4px; padding: 0; }
.canvas :deep(.map-tools button) { width: 44px; min-height: 44px; min-width: 0; padding: 0; background: #121214ed; border: 1px solid #ffffff65; border-radius: .48rem; font-size: 1.2rem; }
.canvas :deep(.map-tools .percent) { display: none; }
.level, .progress { position: absolute; top: .7rem; left: .7rem; z-index: 1; pointer-events: none; border-radius: .42rem; padding: .35rem .55rem; background: #0c0d0ed1; font-size: .8rem; font-weight: 650; }
.progress { left: auto; right: .7rem; }
.failed, .camp .warning { color: #ffc98f; padding: .75rem; }
.objects, .drawer { position: absolute; z-index: 3; top: 3.4rem; right: .5rem; min-width: min(18rem,94%); max-width: 96%; max-height: min(20rem,45vh); overflow: auto; padding: .75rem; box-shadow: 0 .6rem 2rem #0008; }
.objects, .drawer, .drawer > div, aside, .card, .building-state { display: grid; gap: .8rem; }
.drawer, .drawer > div, .objects { gap: .45rem; }
.objects button { justify-content: flex-start; }
.objects button span { margin-left: auto; white-space: nowrap; color: var(--text-muted); }
aside { min-width: 0; align-self: stretch; grid-template-rows: auto 1fr; }
.surroundings { position: absolute; top: .15rem; right: .3rem; z-index: 2; }
.surroundings > summary { display: grid; place-content: center; width: 2.7rem; height: 2.7rem; cursor: pointer; list-style: none; letter-spacing: .12em; }
.surroundings > summary::-webkit-details-marker { display: none; }
.ground-items > summary { min-height: 44px; padding-block: .7rem; cursor: pointer; font-weight: 600; }
.ground-items[open] > summary { color: var(--primary); }
.drawer { top: 2.6rem; width: min(20rem,88vw); max-width: none; }
.card { padding: clamp(1rem, 1.4vw, 1.45rem); gap: 1rem; align-content: start; }
.card h2 { font-size: clamp(1.4rem, 2.1vw, 1.95rem); font-weight: 800; letter-spacing: -.022em; }
.kicker { font-size: .89rem; text-transform: uppercase; color: var(--primary); font-weight: 750; padding-right: 2rem; }
.kicker svg, .phase svg { color: var(--primary); font-size: 1.2rem; }
.phase { font-weight: 550; }
.meta { font-weight: 650; }
.meta strong { font-size: 1.15rem; }
progress { appearance: none; border: 0; background: #ffffff21; border-radius: 1rem; height: .87rem; width: 100%; overflow: hidden; }
progress::-webkit-progress-bar { background: transparent; }
progress::-webkit-progress-value { background: var(--primary); border-radius: 1rem; }
progress::-moz-progress-bar { background: var(--primary); border-radius: 1rem; }
.primary { padding: .77rem .5rem; font-size: 1.08rem; color: #180e03; background: var(--primary); font-weight: 800; border: none; }
.primary:hover { background: var(--primary-hover); }
@media (max-width: 54rem) {
  .layout { grid-template-columns: minmax(0,1fr); gap: .8rem; }
  .canvas :deep(.pan-map) { height: clamp(19rem, min(91vw,48svh),33rem); }
  .camp { padding: .1rem .6rem .6rem; }
  .trail { padding: 0 .25rem; gap: .4rem; }
  .facts { gap: .6rem; font-size: .87rem; }

  .budget :deep(.hero-finances-trigger) { font-size: .9rem; }
  .card { gap: .75rem; }
  .card .building-state { gap: .45rem; }
}
@media (max-width: 39rem) {
  .toolbar { gap: .4rem; padding: .1rem .5rem; }
  .toolbar .facts .occupants { width: auto; min-width: 44px; gap: .35rem; }
  .toolbar button { width: 44px; padding-inline: 0; }
  .toolbar .facts { gap: .3rem; }
  .toolbar button span { display: none; }
  .trail { gap: .3rem; }
  .trail button { font-size: .77rem; gap: .25rem; }
}
@media (max-width: 22.5rem) {
  .trail { gap: .2rem; }
  .trail button { font-size: .72rem; gap: .15rem; }
}
@media (max-height: 31rem) {
  .canvas :deep(.pan-map) {
    height: 70svh;
    max-height: calc(100dvh - var(--site-header-height, 4rem) - var(--bottom-bar, 0px) - 5.75rem);
  }
}
.worksite { display: grid; gap: .6rem; min-width: 0; }
@media (max-width: 640px) { .back-to-map span, .atlas-action span { display:none; } }
/* The breadcrumbs scroll away. Keep the board below the measured header
   through the compact transition, then allow the rest of the page to scroll. */
.home-atlas { scroll-margin-block-start: var(--site-header-height, 4rem); }
.home-atlas .layout { position: sticky; top: var(--site-header-height, 4rem); }
.home-atlas:has(.layout)::after { content: ''; display: block; height: 9rem; }
.spectator .occupants { display: inline-flex; gap: .6rem; align-items: center; }
.home-atlas .canvas :deep(.pan-map) {
  max-height: calc(100dvh - var(--site-header-height, 4rem) - var(--bottom-bar, 0px) - 5.75rem);
}
@media (max-width: 63.99rem) {
  .camp { --bottom-bar: var(--mobile-nav-height); }
}
</style>

<style scoped>
.worksite { min-width:0; scroll-margin-top:5rem; overflow-wrap:anywhere }
</style>
