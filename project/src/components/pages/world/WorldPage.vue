<script setup lang="ts">
import { defineAsyncComponent } from 'vue';
import { atlasLayer, boundaryLink, campsite } from '@/entities/world/campAtlas';
import WorldHero from './WorldHero.vue';
import WorldObjectNameEditor from './WorldObjectNameEditor.vue';
import WorldActivityPanel from './WorldActivityPanel.vue';

import WorldGround from './WorldGround.vue';
import AppDialog from '@/components/AppDialog.vue';
import WorldTravelNotice from './WorldTravelNotice.vue';
import WorldTravel from './WorldTravel.vue';
import WorldPresenceBadge from './WorldPresenceBadge.vue';
import WorldPresenceUsers from './WorldPresenceUsers.vue';
import { useWorldPresence, worldTravelKey } from '@/hooks/useWorldPresence';
import AppFacts from '@/components/AppFacts.vue';
import WorldActionBar from './WorldActionBar.vue';
import WorldNextGoal from './WorldNextGoal.vue';
import WorldWorkspace from './WorldWorkspace.vue';
import type { MvpState } from '@/services/api/worldMvp';
import WorldWorkspaceNav from './WorldWorkspaceNav.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, provide, ref, shallowRef, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter, type RouteLocationNormalized } from 'vue-router';
import { useStore } from 'vuex';
import { NAlert, NButton, NSpin } from 'naive-ui';
import { useWorldCommand } from '@/hooks/useWorldCommand';
import { useWorldStore } from '@/store/world';
import { nodeLabels, worldMapIcon } from '@/entities/world/types';
import { mapToolbarViews, nodeFeatures, tabForHash, tabsForNode, type NodeTab, type WorldView } from '@/entities/world/nodeLayout';
import WorldNodeExtensions from './WorldNodeExtensions.vue';
import WorldMap from './WorldMap.vue';
import { linkedCell } from '@/entities/world/mapSelection';
import WorldStartPanel from './WorldStartPanel.vue';
import WorldStoragePanel from './WorldStoragePanel.vue';
import WorldEconomyPanel from './WorldEconomyPanel.vue';
import WorldFinancePolicy from './WorldFinancePolicy.vue';
import WorldBuildPanel from './WorldBuildPanel.vue';
import WorldRepairPanel from './WorldRepairPanel.vue';
import WorldPlacementPalette from './WorldPlacementPalette.vue';
import WorldPageActions from './WorldPageActions.vue';
import WorldHelpHint from './WorldHelpHint.vue';
import WorldBuildPalette from './WorldBuildPalette.vue';
import { activeBuild, type Build } from '@/services/api/simpleWorld';
import { worldError } from '@/services/api/world';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';

const route = useRoute(), router = useRouter(), auth = useStore(), world = useWorldStore();
const nodeId = computed(() => route.params.id === undefined ? null : Number(route.params.id));
const nodeLink = (id: number) => `/world/nodes/${id}`;
const invalidId = computed(() => nodeId.value !== null && (!Number.isSafeInteger(nodeId.value) || nodeId.value < 1 || nodeId.value > 2147483647));
const session = computed(() => Number(auth.state.auth.revision));
const owner = computed(() => Number(auth.getters['auth/user']?.id ?? 0));
const presenceNode = computed(() => {
  const place = world.node;
  if (!place || !world.capabilities?.world_write || (nodeId.value && place.id !== nodeId.value)) return null;
  if (place.status === 'constructing') return place.parent_id;
  return place.status === 'active' ? place.id : null;
});
const presence = useWorldPresence(presenceNode, session, { onWorkBlocked: blockedDeparture });
const userListOpen = ref(false);
const mapSelection = ref<{ x: number; y: number }[]>([]);
const purchasedRoom = ref<number | null>(null);
const activeWork = ref<Build | null>(null), workError = ref('');
const resumeAfterPause = shallowRef<(() => Promise<unknown>) | null>(null);
const workDialog = ref(false);
function closeWorkDialog() { workDialog.value = false; resumeAfterPause.value = null; }
function promptToPause(resume: () => Promise<unknown>) {
  workError.value = ''; resumeAfterPause.value = resume; workDialog.value = true;
}
async function blockedDeparture(resume: () => Promise<void>) {
  const account = session.value, page = nodeId.value;
  try {
    const active = await activeBuild();
    if (!active || account !== session.value || page !== nodeId.value) return false;
    activeWork.value = active; promptToPause(resume);
    return true;
  } catch { return false; }
}
const pauseRunner = useSimpleWorldCommand(computed(() => `${owner.value}.pause-build`), session);
async function refreshActiveWork() {
  const current = session.value;
  try { const result = await activeBuild(); if (current === session.value) activeWork.value = result; }
  catch (cause) { if (current === session.value) workError.value = worldError(cause); }
}
async function checkWork(to: RouteLocationNormalized) {
  const sameObject = to.path === route.path || (to.matched[0] === route.matched[0] && to.params.id === route.params.id);
  if (!owner.value || !world.capabilities?.world_write || sameObject) return true;
  const current = session.value;
  try {
    const active = await activeBuild();
    if (current !== session.value) return true;
    activeWork.value = active;
    if (active && ![active.node_id, active.parent_id].some(id => id && to.path === nodeLink(id))) {
      promptToPause(() => router.push(to.fullPath));
      return false;
    }
    return true;
  } catch (cause) {
    if (current !== session.value) return true;
    const blocked = !!activeWork.value || world.node?.status === 'constructing';
    if (blocked) promptToPause(() => router.push(to.fullPath));
    workError.value = worldError(cause);
    return !blocked;
  }
}
async function pauseWork(retry = false) {
  if (!activeWork.value) return;
  const workingNode = activeWork.value.node_id, resume = resumeAfterPause.value;
  const current = session.value;
  const result = retry ? await pauseRunner.retry() : await pauseRunner.submit(`builds/${activeWork.value.id}/stop`);
  if (result && current === session.value) {
    if (retry) {
      await refreshActiveWork();
      if (current !== session.value || activeWork.value) return;
    }
    activeWork.value = null; workError.value = ''; closeWorkDialog();
    changed([world.node?.id ?? workingNode]);
    await resume?.();
  }
}
onBeforeRouteUpdate(checkWork); onBeforeRouteLeave(checkWork);
watch(session, () => { activeWork.value = null; workError.value = ''; closeWorkDialog(); if (owner.value) void refreshActiveWork(); }, { immediate: true });
const command = useWorldCommand(session, owner, result => {
  if (result.room_id) purchasedRoom.value = result.room_id;
  if (result.return_node_id && nodeId.value === result.changed_node_ids[0] && result.changed_node_ids.includes(result.return_node_id)) {
    world.invalidate(result.changed_node_ids);
    void router.push(nodeLink(result.return_node_id)).catch(() => load());
    void auth.dispatch('auth/fetchData');
  } else changed(result.changed_node_ids);
});
const { busy: commandBusy, pending: pendingCommand, error: commandError } = command;
let homeRedirect: number | null = null;
async function load(preserve = false) {
  homeRedirect = null;
  if (invalidId.value) { world.cancel(); return; }
  const requested = nodeId.value;
  await world.load(requested, preserve);
  if (requested === null && nodeId.value === null && world.node) {
    homeRedirect = world.node.id;
    void router.replace({ path: `/world/nodes/${world.node.id}`, hash: route.hash }).finally(() => { homeRedirect = null; });
  }
}
watch(session, value => { homeRedirect = null; world.setSession(value); }, { immediate: true, flush: 'sync' });
watch([nodeId, session], () => {
  if (homeRedirect !== null && nodeId.value === homeRedirect && world.node?.id === homeRedirect) { homeRedirect = null; return; }
  void load();
}, { immediate: true });
watch([nodeId, session], () => { purchasedRoom.value = null; mapSelection.value = []; userListOpen.value = false; }, { flush: 'sync' });
// Apply a linked coordinate once its own map is loaded. Later refreshes must
// preserve any selection the player has made in the meantime.
watch([nodeId, () => world.map?.node_id, () => route.query?.cell], ([id, loaded, value]) => {
  if (!id || id !== loaded) return;
  const cell = linkedCell(value, world.map?.bounds);
  if (cell) mapSelection.value = [cell];
}, { immediate: true });
onScopeDispose(() => world.cancel());
function changed(ids: number[]) { world.invalidate(ids, true); void load(true); void refreshActiveWork(); void auth.dispatch('auth/fetchData'); }

const features = computed(() => world.node ? nodeFeatures(world.node, world.capabilities) : null);
const tabs = computed<NodeTab[]>(() => world.node && features.value ? tabsForNode(world.node, features.value) : ['map']);
const activeTab = computed(() => tabForHash(route.hash, tabs.value));
const views = computed<WorldView[]>(() => [
  'map',
  ...(world.node?.can_contain_nodes !== false && world.node?.owned_by_me ? ['build' as const] : []),
  ...(features.value?.storage ? ['items' as const] : []),
  ...(features.value?.manufacturing ? ['craft' as const] : []),
  ...tabs.value.filter(tab => tab !== 'map'),
]);
const squareForum = computed(() => world.node?.id === nodeId.value && world.node?.details.plot_kind === 'square' && world.node.status === 'active');
const SquareTopics = defineAsyncComponent(() => import('../forum/Forum.vue'));
const casinoGames = [
  { id: 'five', label: '5 яблок', icon: 'apple-alt' },
  { id: 'orel', label: 'Орлянка', icon: 'coins' },
  { id: 'saper', label: 'Сапёр', icon: 'bomb' },
  { id: 'duel', label: 'Дуэль', icon: 'crosshairs' },
];
const isCasino = computed(() => world.node?.id === nodeId.value && world.node?.extensions?.includes('casino'));
const game = computed(() => route.meta.casinoGame);
const isHere = computed(() => presence.current.value ? presence.current.value.node_id === world.node?.id : Boolean(world.node?.is_here));
const atCasino = computed(() => isCasino.value && isHere.value);
const activeView = computed<WorldView>(() => {
  if (game.value) return 'map';
  const requested = route.hash.slice(1) as WorldView;
  return views.value.includes(requested) ? requested : activeTab.value;
});
const innerPair = computed(() => world.node && world.map && boundaryLink(world.node, world.map));
const hasAtlasLayer = computed(() => {
  const parent = world.breadcrumbs.at(-2);
  return parent && world.node && atlasLayer(parent, world.node);
});
const mapActive = computed(() => !game.value && ['map', 'build', 'items'].includes(activeView.value));
const campScreen = computed(() => Boolean(mapActive.value && world.node && campsite(world.node)));
const parentLink = computed(() => world.node?.parent_id && !(campScreen.value && world.breadcrumbs.at(-2)?.id === world.node.parent_id)
  ? nodeLink(world.node.parent_id) : undefined);
const campChronicle = ref<HTMLElement | null>(null);
const mapMode = computed<'map' | 'build' | 'items'>(() => activeView.value === 'build' || activeView.value === 'items' ? activeView.value : 'map');
const craftVisited = ref(false);
watch([nodeId, session], () => { craftVisited.value = false; }, { flush: 'sync' });
watch([activeView, nodeId, session], () => { if (activeView.value === 'craft') craftVisited.value = true; }, { immediate: true });
const progressSnapshot = ref<{ state: MvpState | null; loading: boolean; error: string }>({ state: null, loading: true, error: '' });
const viewDetails = {
  map: { label: 'Карта', icon: 'map', hint: 'Выберите ячейку, чтобы исследовать её, купить или открыть объект.' },
  build: { label: 'Постройки', icon: 'house', hint: 'Выберите свободную ячейку на карте, затем постройку в каталоге.' },
  items: { label: 'Предметы', icon: 'cubes', hint: 'Выберите свободную ячейку, затем предмет для размещения из рюкзака.' },
  workshop: { label: 'Хранилища', icon: 'box', hint: 'Переносите вещи между рюкзаком и доступными хранилищами.' },
};
const visitedTabs = ref<NodeTab[]>(['map']);
watch([nodeId, session], () => { visitedTabs.value = ['map']; }, { flush: 'sync' });
watch([activeTab, nodeId, session], ([tab]) => { if (!visitedTabs.value.includes(tab)) visitedTabs.value = [...visitedTabs.value, tab]; }, { immediate: true });
const statuses: Record<string, string> = { active: 'Действует', archived: 'Архив', planned: 'Запланирован', constructing: 'Строится', paused: 'Приостановлен', damaged: 'Повреждён', destroyed: 'Разрушен' };
const statusIcons: Record<string, string> = { active: 'check-circle', archived: 'box', planned: 'clock', constructing: 'hammer', paused: 'pause', damaged: 'exclamation-circle', destroyed: 'times-circle' };
const nodeIcon = computed(() => world.node ? worldMapIcon(world.node) : 'globe');
const nodeKind = computed(() => world.node ? nodeLabels[world.node.type] : 'Мир');
const parentName = computed(() => world.breadcrumbs.find(node => node.id === world.node?.parent_id)?.label ?? 'Родительский объект');
const countries = computed(() => world.node?.type === 'WORLD' && world.map?.node_id === world.node.id
  ? world.map.items.filter(item => item.type === 'COUNTRY' && item.status !== 'archived') : []);
const travelLabel = computed(() => world.node?.status === 'constructing' ? parentName.value : world.node?.label ?? '');
provide(worldTravelKey, { node: presenceNode, label: travelLabel, presence, onWorkBlocked: blockedDeparture });
const detail = computed(() => world.node?.details ?? {});
const facts = computed(() => {
  const current = world.node;
  if (!current) return [];
  const exposure = String(detail.value.exposure_class ?? '—');
  const exposureLabels: Record<string, string> = { outdoor: 'Под открытым небом', covered: 'Под навесом', indoor: 'В помещении', carried: 'В рюкзаке' };
  return [
    { key: 'object', label: 'Объект', icon: nodeIcon.value, value: `${current.label} · №${current.id}` },
    { key: 'status', label: 'Статус', icon: statusIcons[current.status] || 'check-circle', value: statuses[current.status] || current.status },
    { key: 'access', label: 'Доступ', icon: current.visibility === 'private' ? 'lock' : 'globe', value: current.visibility === 'private' ? 'Личный' : 'Открытый' },
    { key: 'coordinates', label: 'Координаты', icon: 'crosshairs', value: `${current.coordinates.x}, ${current.coordinates.y}` },
    { key: 'condition', label: 'Прочность', icon: 'shield-halved', value: `${detail.value.condition ?? '—'} / ${detail.value.max_condition ?? '—'}` },
    { key: 'area', label: 'Площадь', icon: 'map', value: String(detail.value.area ?? '—') },
    { key: 'exposure', label: 'Защита', icon: 'house', value: exposureLabels[exposure] ?? exposure },
  ];
});
const extensionProps = computed(() => ({ node: world.node!, isHere: isHere.value, owner: owner.value, session: session.value, revision: world.dataRevision, writable: Boolean(world.capabilities?.world_write), command }));
function tabLink(tab: WorldView) {
  return { path: `/world/nodes/${world.node?.id}`, query: game.value ? {} : route.query, hash: `#${tab}` };
}
const objectActions = computed(() => [
  ...mapToolbarViews(views.value).map(view => ({ id: view, to: tabLink(view), ...viewDetails[view], active: !game.value && activeView.value === view })),
  ...(squareForum.value ? [{ id: 'forum', label: 'Разговоры', icon: 'comments', to: `/world/nodes/${nodeId.value}/forum`, active: false }] : []),
  ...(isCasino.value ? casinoGames.map(item => ({ ...item, to: `/world/nodes/${nodeId.value}/casino/${item.id}`, active: game.value === item.id })) : []),
]);
function changeMode(mode: 'map' | 'build' | 'items') { if (views.value.includes(mode)) void router.push(tabLink(mode)); }
</script>

<template lang="pug">
.container.world-page
  app-dialog(:show="workDialog" @update:show="closeWorkDialog" title="Работа на стройке" icon="hammer" :closable="!pauseRunner.busy.value" :mask-closable="!pauseRunner.busy.value" :close-on-esc="!pauseRunner.busy.value")
    p {{ workError || 'Чтобы уйти, приостановите работу.' }}
    p(v-if="pauseRunner.error.value" role="alert") {{ pauseRunner.error.value }}
    template(#footer)
      .work-dialog-actions
        n-button(:disabled="pauseRunner.busy.value" @click="closeWorkDialog") Остаться
        n-button(v-if="activeWork" type="primary" :loading="pauseRunner.busy.value" :disabled="pauseRunner.busy.value" @click="pauseWork(!!pauseRunner.pending.value)")
          template(#icon)
            font-awesome-icon(icon="pause" aria-hidden="true")
          | Приостановить и перейти
  n-alert(closable v-if="workError && !workDialog" type="warning" @close="workError = ''") {{ workError }}
  n-alert(closable v-if="commandError && activeView !== 'craft'" type="error" role="alert") {{ commandError }}
  n-alert(closable v-if="pendingCommand && !commandBusy && activeView !== 'craft'" type="info")
    p Ответ на прошлое действие ещё не получен. Можно повторить тот же запрос.
    n-button(:theme-overrides="worldActionButtonTheme" :loading="commandBusy" @click="command.retry") Повторить запрос
  n-alert(closable v-if="purchasedRoom" type="success")
    p Помещение оплачено. Откройте его, чтобы разместить вещи и назначить ночлег, если в покупке есть койка.
    router-link(:to="`/world/nodes/${purchasedRoom}`") Открыть купленное помещение
  n-alert(closable v-if="invalidId" type="error") Некорректный адрес объекта.
  n-alert(closable v-else-if="world.error && !world.node" type="error" role="alert")
    p {{ world.error }}
    template(v-if="world.closedTest")
      p Можно сообщить на форуме о желании принять участие в тестировании.
      router-link(to="/forum") Участие в тестировании →
    router-link(to="/world") Вернуться к карте мира
  n-spin(v-else-if="world.loading && !world.node" size="large" aria-label="Загрузка мира")
  n-alert(closable v-else-if="!world.capabilities?.world_read" type="info")
    p Мир пока закрыт. Ваши вещи и кредиты доступны в мастерской и профиле.
    p Можно сообщить на форуме о желании принять участие в тестировании.
    router-link(to="/forum") Участие в тестировании →
  n-alert(closable v-else-if="!world.node" type="info") В этом мире пока нет опубликованных объектов.
  template(v-else)
    n-alert(closable v-if="world.error" type="error" role="alert") {{ world.error }}
    world-hero(:class="{ 'camp-hero': campScreen }" :title="world.node.label" :icon="nodeIcon" :parent-to="parentLink" :parent-label="parentName" :aria-label="nodeKind + ': ' + world.node.label")
      template(#title-action)
        span.camp-here(v-if="campScreen && isHere") Вы здесь
        world-object-name-editor(v-if="world.node.owned_by_me && world.capabilities?.world_write" :key="owner + '.' + session + '.' + world.node.id" :node="world.node" :owner="owner" :session="session" @refresh="load(true)" @saved="changed([world.node.id, ...(world.node.parent_id ? [world.node.parent_id] : [])])")
      world-presence-badge(v-if="(presence.counts.value[world.node.id] ?? world.node.presence_count) !== undefined" :count="presence.counts.value[world.node.id] ?? world.node.presence_count ?? 0" :here="isHere && !campScreen" @click="userListOpen = true")
      router-link(:to="'/world/atlas/' + world.node.id" :title="campScreen && hasAtlasLayer ? 'Соседние стоянки в атласе' : undefined") Открыть атлас
      router-link(to="/world/camp") Стоянки
      span.world-node-reference(v-if="!campScreen" :aria-label="`${nodeKind} №${world.node.id}`")
        span.world-node-kind {{ nodeKind }} ·
        | №{{ world.node.id }}
      font-awesome-icon(v-if="!campScreen || world.node.status !== 'active'" :icon="statusIcons[world.node.status] || 'question-circle'" :title="statuses[world.node.status] || world.node.status" :aria-label="statuses[world.node.status] || world.node.status")
      font-awesome-icon(:icon="world.node.visibility === 'private' ? 'lock' : 'globe'" :title="world.node.visibility === 'private' ? 'Личная территория' : 'Открытая территория'")
      font-awesome-icon(v-if="world.node.details.is_lodging" icon="bed" title="Ваш ночлег" aria-label="Ваш ночлег")
      template(#actions)
        world-page-actions(:node="world.node" @snapshot="progressSnapshot = $event")
        world-node-extensions(slot="header" v-bind="extensionProps" @changed="changed([world.node.id])")
    nav.country-links(v-if="countries.length" aria-label="Страны мира")
      router-link(v-for="country in countries" :key="country.id" :to="nodeLink(country.id)")
        font-awesome-icon(icon="flag" aria-hidden="true")
        |  {{ country.label }}
    world-presence-users(v-if="userListOpen" :key="world.node.id" :node-id="world.node.id" :label="world.node.label" @close="userListOpen = false")
    p(v-if="world.node.details.inn_capacity") {{ world.node.details.inn_capacity }} мест · {{ Number(world.node.details.inn_price_cr) }} Cr за ночь. Если своей кровати нет, ночью место оплачивается при прибытии.
    world-travel(v-if="presence.destination.value && presence.current.value" :current="presence.current.value" :destination="presence.destination.value" :destination-label="travelLabel" :server-time="presence.serverTime.value" :busy="presence.busy.value" :error="presence.error.value" @go="presence.go")
    p(v-else-if="presence.error.value" role="alert") {{ presence.error.value }}
    world-ground(v-if="owner && presence.groundEnabled.value && world.capabilities?.storage_v2 && presence.current.value?.node_id === world.node.id" :key="owner + ':' + world.node.id" :node-id="world.node.id" :owner="owner" :session="session" @changed="changed([world.node.id])")
    world-start-panel(:node="world.node" :writable="Boolean(world.capabilities?.world_write)" :owner="owner" :session="session" :revision="world.dataRevision" @changed="changed([world.node.id])")
    .world-object-tabs
      world-action-bar.world-mode-nav(:class="{ 'camp-modes': campScreen }" :show-labels="campScreen" label="Разделы мира" :items="objectActions")
        world-next-goal(v-if="owner" v-bind="progressSnapshot")
        .world-map-tools(v-show="mapActive")
          n-button.world-refresh(size="small" :loading="world.loading" :disabled="world.loading || commandBusy || !!pendingCommand" title="Обновить карту и данные объекта" aria-label="Обновить" @click="changed([world.node.id])")
            template(#icon)
              font-awesome-icon(icon="rotate" aria-hidden="true")
          world-help-hint.map-info(label="Параметры объекта" symbol="i")
            app-facts(:items="facts")
      square-topics(v-if="squareForum && isHere && mapActive && activeView === 'map'" :square-id="world.node.id")
      section.world-panel.casino-game(v-if="game" :aria-label="casinoGames.find(item => item.id === game)?.label")
        router-view(v-if="atCasino" :key="String(game) + ':' + session")
        world-travel-notice(v-else-if="isCasino" :node-id="world.node.id" :session="session" message="Для игры дойдите до казино.")
        p(v-else role="alert") Игры доступны в казино на стоянке бота.
      section#map.world-panel.world-map-panel(v-show="mapActive" aria-label="Карта и объекты")
        nav.atlas-links(v-if="!campScreen && activeView === 'map' && !world.loading && (innerPair || hasAtlasLayer)" aria-label="Соседние карты")
          router-link(v-if="hasAtlasLayer" :to="'/world/atlas/' + world.node.id") {{ campsite(world.node) ? 'Соседние стоянки в атласе' : 'Соседние участки в атласе' }}
          router-link(v-if="innerPair" :to="innerPair.to") Показать границу · {{ innerPair.label }}
        .world-children
          world-map(:camp-screen="campScreen" :mode="mapMode" :can-build="views.includes('build')" :can-place="views.includes('items')" :presence="presence.counts.value" :location-id="presence.current.value?.node_id" :active="mapActive" :working-node-id="activeWork?.node_id" v-model:selection="mapSelection" :node="world.node" :map="world.map" :session="session" :refreshing="world.loading || !!world.error" :writable="Boolean(world.capabilities?.world_write)" :command="command" @changed="changed" @change-mode="changeMode")
            template(#map-links v-if="campScreen && activeView === 'map' && innerPair && !world.loading")
              router-link.camp-edge(:to="innerPair.to") Показать границу · {{ innerPair.label }}
            template(#placement)
              div(v-if="campScreen && owner" ref="campChronicle")
            template(#information)
              world-build-panel(v-if="(world.node.status === 'constructing' || world.node.details.repair_active || world.node.details.last_build_id) && world.capabilities?.world_write" :active="mapActive" :node-id="world.node.id" :revision="world.dataRevision" :session="session" :owner="owner" @changed="changed([world.node.id])")
              world-repair-panel(v-if="!mapSelection.length" :node="world.node" :owner="owner" :session="session" :writable="Boolean(world.capabilities?.world_write)" @changed="changed([world.node.id])")
              world-node-extensions(slot="map" :active="mapActive" v-bind="extensionProps" @changed="changed([world.node.id])")
            template(#objects)
              world-build-palette(:node="world.node" :map="world.map" :selection="mapSelection" :owner="owner" :session="session" :revision="world.dataRevision" :writable="Boolean(world.capabilities?.world_write)" @changed="changed([world.node.id])")
            template(#items)
              world-placement-palette(:writable="Boolean(world.capabilities?.world_write)" :node="world.node" :map="world.map" :selection="mapSelection" :session="session" :revision="world.dataRevision" :command="command")

      world-node-extensions(v-show="mapActive" :active="mapActive" slot="content" v-bind="extensionProps" @changed="changed([world.node.id])")

      world-workspace(v-if="craftVisited && features?.manufacturing" v-show="activeView === 'craft'" embedded :context-node-id="world.node.id" :active="activeView === 'craft'" :revision="world.dataRevision" :command="command")


      section.world-tab-panel(v-if="visitedTabs.includes('workshop')" v-show="activeView === 'workshop'" aria-label="Хранилища и оборудование")
        .world-workspace-links
          world-workspace-nav(:node-id="features?.manufacturing ? world.node.id : undefined")
        .world-content-grid.world-content-grid--workshop
          world-storage-panel.world-content-card.world-storage-card(v-if="features.storage" :node="world.node" :map="world.map" :node-id="world.node.id" :revision="world.dataRevision" :writable="Boolean(world.capabilities?.world_write)" :command="command" :session="session")
          world-node-extensions(slot="equipment" v-bind="extensionProps" @changed="changed([world.node.id])")

      section.world-tab-panel(v-if="visitedTabs.includes('finance') && features?.finance" v-show="activeView === 'finance'" aria-label="Бюджет объекта")
        world-economy-panel(v-if="world.node.permissions.storage" :revision="world.dataRevision" :node-id="world.node.id" :session="session" :command="command" :can-configure="world.node.permissions.administer")
          world-finance-policy.world-finance-card(v-if="world.node.permissions.administer" :node-id="world.node.id" :session="session" :writable="Boolean(world.capabilities?.world_write)" :command="command")
        p(v-else) Финансовые данные доступны владельцу объекта.

    //- Keep one feed, its cursor and its socket subscription when switching tabs.
    teleport(v-if="world.node && owner" :to="campChronicle" :disabled="!campChronicle")
      world-activity-panel(:compact="campScreen" :node-id="world.node.id" :world="world.node.type === 'WORLD'" :session="session" :owner="owner")
</template>

<style scoped>
.camp-hero { gap: .25rem .75rem; padding: 0; border: 0; background: none; }
.camp-hero :deep(.world-hero-surface__heading) { gap: 0 1rem; }
.camp-hero :deep(.world-hero-surface__icon) { display: none; }
.camp-hero :deep(h1) { font-size: clamp(1.35rem, 3vw, 2rem); }
.camp-hero :deep(.world-hero-surface__meta) { gap: .75rem; font-size: .85rem; }
.camp-hero :deep(.world-hero-surface__meta a), .camp-edge { display: inline-flex; align-items: center; min-height: 2.75rem; }
.camp-here { display: inline-flex; align-items: center; gap: .45rem; color: var(--location); font-size: .85rem; font-weight: 600; }
.camp-here::before { content: ''; width: .5rem; height: .5rem; border-radius: 50%; background: currentColor; }
.camp-edge { justify-self: start; font-size: .875rem; overflow-wrap: anywhere; }
.country-links { display: flex; flex-wrap: wrap; gap: .5rem; }
.country-links a { display: flex; align-items: center; gap: .5rem; min-height: 44px; padding-inline: .85rem; border-radius: var(--control-radius); background: var(--primary-soft); overflow-wrap: anywhere; }
.work-dialog-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .5rem; }
.world-page { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--gutter); padding-block: var(--gutter) 3rem; max-width: 1320px; }
.world-node-kind { display: none; margin-right: .25rem; }
@media(min-width: 64rem) { .world-node-kind { display: inline; } }
.world-object-tabs { min-width: 0; background: var(--bg-base); }
.world-mode-nav { padding-bottom: var(--gutter); }
.world-panel, .world-tab-panel { min-width: 0; }
.casino-game { display: grid; gap: var(--gutter); }
.world-tab-panel { display: grid; gap: var(--gutter); }
.atlas-links { display: flex; flex-wrap: wrap; gap: 0 1.25rem; }
.atlas-links a { display: flex; align-items: center; min-height: 44px; font-size: .9rem; color: var(--primary); overflow-wrap: anywhere; }
.world-map-tools { display: flex; align-items: center; gap: .5rem; margin-left: auto; }
.world-mode-nav :deep(.map-info) { background: var(--bg-surface); border: 1px solid var(--border); border-radius: var(--control-radius); }
.world-mode-nav :deep(.map-info:hover) { color: var(--primary); }
.world-refresh { background: var(--bg-surface); min-width: 2.75rem; min-height: 2.75rem; padding-inline: .6rem; }
.world-refresh :deep(.n-button__icon) { margin-right: 0; }
.world-children { display: grid; gap: var(--gutter); }
.world-content-grid { display: grid; gap: var(--gutter); min-width: 0; align-items: start; }
.world-content-grid > * { min-width: 0; }
.world-content-card { min-width: 0; padding: var(--panel-inset); border: 1px solid var(--border); border-radius: var(--panel-radius); background: var(--bg-surface); }
.world-storage-card { border: 0; padding: 0; }
.world-inline-links { display: grid; gap: .75rem; }
.world-inline-links .world-manufacturing-action { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 2.75rem; padding: .65rem .9rem; border-radius: .5rem; background: var(--primary); color: var(--primary-contrast, #171717); font-weight: 650; }
@media(max-width: 26.99rem) {
  .world-mode-nav { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .5rem; }
  .world-map-tools { display: contents; }
  .world-mode-nav :deep(.next-goal-button), .world-mode-nav :deep(.map-info) { width: 100%; }
}
@media(min-width: 23rem) and (max-width: 47.99rem) {
  .camp-modes { display: flex; gap: .25rem; }
  .camp-modes .world-map-tools { display: flex; gap: .25rem; }
  .camp-modes :deep(.next-goal-button), .camp-modes :deep(.map-info) { width: 2.75rem; }
}
@media(min-width: 48rem) {
  .world-content-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 27rem), 1fr)); }
  .world-storage-card { grid-column: 1 / -1; }
  .world-inline-links { display: flex; flex-wrap: wrap; align-items: center; }
}
</style>
