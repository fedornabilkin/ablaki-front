<script setup lang="ts">
import WorldHero from './WorldHero.vue';
import WorldAbsence from './WorldAbsence.vue';
import WorldActivityPanel from './WorldActivityPanel.vue';

import WorldGround from './WorldGround.vue';
import WorldTravel from './WorldTravel.vue';
import WorldPresenceBadge from './WorldPresenceBadge.vue';
import { useWorldPresence } from '@/hooks/useWorldPresence';
import AppFacts from '@/components/AppFacts.vue';
import AppPopover from '@/components/AppPopover.vue';
import WorldActionBar from './WorldActionBar.vue';
import WorldNextGoal from './WorldNextGoal.vue';
import WorldWorkspace from './WorldWorkspace.vue';
import type { MvpState } from '@/services/api/worldMvp';
import UserAvatar from '@/components/user/UserAvatar.vue';
import WorldWorkspaceNav from './WorldWorkspaceNav.vue';
import { worldActionButtonTheme } from '@/entities/world/theme';
import { computed, onScopeDispose, ref, watch } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter, type RouteLocationNormalized } from 'vue-router';
import { useStore } from 'vuex';
import { NAlert, NButton, NSpin } from 'naive-ui';
import { useWorldCommand } from '@/hooks/useWorldCommand';
import { useWorldStore } from '@/store/world';
import { nodeLabels, type NodeType } from '@/entities/world/types';
import { nodeFeatures, tabForHash, tabsForNode, type NodeTab } from '@/entities/world/nodeLayout';
import WorldNodeExtensions from './WorldNodeExtensions.vue';
import WorldMap from './WorldMap.vue';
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
const invalidId = computed(() => nodeId.value !== null && (!Number.isSafeInteger(nodeId.value) || nodeId.value < 1 || nodeId.value > 2147483647));
const session = computed(() => Number(auth.state.auth.revision));
const owner = computed(() => Number(auth.getters['auth/user']?.id ?? 0));
const presenceNode = computed(() => {
  const place = world.node;
  if (!place || !world.capabilities?.world_write || (nodeId.value && place.id !== nodeId.value)) return null;
  if (place.status === 'constructing') return place.parent_id;
  return place.status === 'active' ? place.id : null;
});
const presence = useWorldPresence(presenceNode, session);
const mapSelection = ref<{ x: number; y: number }[]>([]);
const purchasedRoom = ref<number | null>(null);
const activeWork = ref<Build | null>(null), workError = ref('');
const pauseRunner = useSimpleWorldCommand(computed(() => `${owner.value}.pause-build`), session);
async function refreshActiveWork() {
  const current = session.value;
  try { const result = await activeBuild(); if (current === session.value) activeWork.value = result; }
  catch (cause) { if (current === session.value) workError.value = worldError(cause); }
}
async function checkWork(to: RouteLocationNormalized) {
  if (!owner.value || !world.capabilities?.world_write || to.path === route.path) return true;
  const current = session.value;
  try {
    const active = await activeBuild();
    if (current !== session.value) return true;
    activeWork.value = active;
    if (active && to.path !== `/world/nodes/${active.node_id}` && to.path !== `/world/nodes/${active.parent_id}`) { workError.value = 'Сначала приостановите строительство, чтобы перейти на другую карту.'; return false; }
    return true;
  } catch (cause) { workError.value = worldError(cause); return !activeWork.value && world.node?.status !== 'constructing'; }
}
async function pauseWork(retry = false) {
  if (!activeWork.value) return;
  const workingNode = activeWork.value.node_id;
  const current = session.value;
  const result = retry ? await pauseRunner.retry() : await pauseRunner.submit(`builds/${activeWork.value.id}/stop`);
  if (result && current === session.value) { activeWork.value = null; workError.value = ''; changed([world.node?.id ?? workingNode]); }
}
onBeforeRouteUpdate(checkWork); onBeforeRouteLeave(checkWork);
watch(session, () => { activeWork.value = null; workError.value = ''; if (owner.value) void refreshActiveWork(); }, { immediate: true });
const command = useWorldCommand(session, owner, result => {
  if (result.room_id) purchasedRoom.value = result.room_id;
  if (result.return_node_id && nodeId.value === result.changed_node_ids[0] && result.changed_node_ids.includes(result.return_node_id)) {
    world.invalidate(result.changed_node_ids);
    void router.push(`/world/nodes/${result.return_node_id}`).catch(() => load());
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
watch([nodeId, session], () => { purchasedRoom.value = null; mapSelection.value = []; }, { flush: 'sync' });
onScopeDispose(() => world.cancel());
function changed(ids: number[]) { world.invalidate(ids, true); void load(true); void refreshActiveWork(); void auth.dispatch('auth/fetchData'); }

const features = computed(() => world.node ? nodeFeatures(world.node, world.capabilities) : null);
const tabs = computed<NodeTab[]>(() => world.node && features.value ? tabsForNode(world.node, features.value) : ['map']);
const activeTab = computed(() => tabForHash(route.hash, tabs.value));
type WorldView = NodeTab | 'build' | 'items' | 'craft';
const views = computed<WorldView[]>(() => [
  'map',
  ...(world.node?.can_contain_nodes !== false && world.node?.owned_by_me ? ['build' as const] : []),
  ...(features.value?.storage ? ['items' as const] : []),
  ...(features.value?.manufacturing ? ['craft' as const] : []),
  ...tabs.value.filter(tab => tab !== 'map'),
]);
const activeView = computed<WorldView>(() => {
  const requested = route.hash.slice(1) as WorldView;
  return views.value.includes(requested) ? requested : activeTab.value;
});
const primaryViews = computed<WorldView[]>(() => views.value.filter(view => view !== 'workshop' && view !== 'finance'));
const secondaryViews = computed<WorldView[]>(() => views.value.filter(view => view === 'workshop' || view === 'finance'));
const extraViewsOpen = ref(false);
watch(() => route.fullPath, () => { extraViewsOpen.value = false; });
const mapActive = computed(() => ['map', 'build', 'items'].includes(activeView.value));
const mapMode = computed<'map' | 'build' | 'items'>(() => activeView.value === 'build' || activeView.value === 'items' ? activeView.value : 'map');
const craftVisited = ref(false);
watch([nodeId, session], () => { craftVisited.value = false; }, { flush: 'sync' });
watch([activeView, nodeId, session], () => { if (activeView.value === 'craft') craftVisited.value = true; }, { immediate: true });
const progressSnapshot = ref<{ state: MvpState | null; loading: boolean; error: string }>({ state: null, loading: true, error: '' });
const viewDetails: Record<WorldView, { label: string; icon: string; hint: string }> = {
  map: { label: 'Карта', icon: 'map', hint: 'Выберите ячейку, чтобы исследовать её, купить или открыть объект.' },
  build: { label: 'Постройки', icon: 'house', hint: 'Выберите свободную ячейку на карте, затем постройку в каталоге.' },
  items: { label: 'Предметы', icon: 'cubes', hint: 'Выберите свободную ячейку, затем предмет для размещения из рюкзака.' },
  craft: { label: 'Крафт', icon: 'hammer', hint: 'Выберите рецепт, проверьте материалы и подтвердите изготовление.' },
  workshop: { label: 'Хранилища', icon: 'box', hint: 'Переносите вещи между рюкзаком и доступными хранилищами.' },
  finance: { label: 'Финансы', icon: 'coins', hint: 'Бюджет, казна и финансовые операции объекта.' },
};
const visitedTabs = ref<NodeTab[]>(['map']);
watch([nodeId, session], () => { visitedTabs.value = ['map']; }, { flush: 'sync' });
watch([activeTab, nodeId, session], ([tab]) => { if (!visitedTabs.value.includes(tab)) visitedTabs.value = [...visitedTabs.value, tab]; }, { immediate: true });
const statuses: Record<string, string> = { active: 'Действует', archived: 'Архив', planned: 'Запланирован', constructing: 'Строится', paused: 'Приостановлен', damaged: 'Повреждён', destroyed: 'Разрушен' };
const statusIcons: Record<string, string> = { active: 'check-circle', archived: 'box', planned: 'clock', constructing: 'hammer', paused: 'pause', damaged: 'exclamation-circle', destroyed: 'times-circle' };
const icons: Record<NodeType, string> = { WORLD: 'globe', REGION: 'mountain', SETTLEMENT: 'city', BUILDING: 'house', ROOM: 'house', PLOT: 'seedling', BED: 'seedling', CHEST: 'box', PLACE: 'cube' };
const nodeIcon = computed(() => world.node ? icons[world.node.type] : 'globe');
const nodeKind = computed(() => world.node ? nodeLabels[world.node.type] : 'Мир');
const parentName = computed(() => world.breadcrumbs.find(node => node.id === world.node?.parent_id)?.label ?? 'Родительский объект');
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
const extensionProps = computed(() => ({ node: world.node!, owner: owner.value, session: session.value, revision: world.dataRevision, writable: Boolean(world.capabilities?.world_write), command }));
function tabLink(tab: WorldView) { return { path: route.path, query: route.query, hash: `#${tab}` }; }
function changeMode(mode: 'map' | 'build' | 'items') { if (views.value.includes(mode)) void router.push(tabLink(mode)); }
</script>

<template lang="pug">
.container.world-page
  n-alert(closable v-if="workError" type="warning" role="alert")
    p {{ workError || 'Вы работаете на стройке. Перед переходом на другую карту приостановите работу.' }}
    n-button(:theme-overrides="worldActionButtonTheme" v-if="activeWork" :disabled="pauseRunner.busy.value" :loading="pauseRunner.busy.value" @click="pauseWork(!!pauseRunner.pending.value)") Остановить строительство
    p(v-if="pauseRunner.error.value") {{ pauseRunner.error.value }}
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
    world-hero(:title="world.node.label" :icon="nodeIcon" :parent-to="world.node.parent_id ? `/world/nodes/${world.node.parent_id}` : undefined" :parent-label="parentName" :aria-label="nodeKind + ': ' + world.node.label")
      world-presence-badge(v-if="presence.enabled.value && world.node.id === presenceNode" :count="presence.counts.value[world.node.id] || 0" :here="presence.current.value?.node_id === world.node.id")
      span.world-node-reference(:aria-label="`${nodeKind} №${world.node.id}`")
        span.world-node-kind {{ nodeKind }} ·
        | №{{ world.node.id }}
      font-awesome-icon(:icon="statusIcons[world.node.status] || 'question-circle'" :title="statuses[world.node.status] || world.node.status" :aria-label="statuses[world.node.status] || world.node.status")
      font-awesome-icon(:icon="world.node.visibility === 'private' ? 'lock' : 'globe'" :title="world.node.visibility === 'private' ? 'Личная территория' : 'Открытая территория'")
      font-awesome-icon(v-if="world.node.details.is_lodging" icon="bed" title="Ваш ночлег" aria-label="Ваш ночлег")
      template(#actions)
        world-page-actions(:node="world.node" @snapshot="progressSnapshot = $event")
        world-node-extensions(slot="header" v-bind="extensionProps" @changed="changed([world.node.id])")
    world-absence(v-if="owner" :owner="owner" :session="session")
    world-travel(v-if="presence.destination.value && presence.current.value" :current="presence.current.value" :destination="presence.destination.value" :destination-label="world.node.status === 'constructing' ? (parentName || 'стройплощадка') : world.node.label" :server-time="presence.serverTime.value" :busy="presence.busy.value" :error="presence.error.value" @go="presence.go")
    p(v-else-if="presence.error.value" role="alert") {{ presence.error.value }}
    world-ground(v-if="owner && presence.groundEnabled.value && world.capabilities?.storage_v2 && presence.current.value?.node_id === world.node.id" :key="owner + ':' + world.node.id" :node-id="world.node.id" :owner="owner" :session="session" @changed="changed([world.node.id])")
    world-start-panel(:node="world.node" :writable="Boolean(world.capabilities?.world_write)" :owner="owner" :session="session" :revision="world.dataRevision" @changed="changed([world.node.id])")
    .world-object-tabs
      world-action-bar.world-mode-nav(label="Разделы мира" :items="primaryViews.map(view => ({ id: view, to: tabLink(view), ...viewDetails[view], active: activeView === view }))")
        app-popover(v-if="secondaryViews.length" trigger="click" placement="bottom-end" :show="extraViewsOpen" @update:show="extraViewsOpen = $event")
          template(#trigger)
            button.world-extra-view(type="button" :class="{ active: secondaryViews.includes(activeView) }" :aria-expanded="extraViewsOpen" aria-label="Хранилища и финансы" title="Хранилища и финансы")
              font-awesome-icon(:icon="secondaryViews.includes(activeView) ? viewDetails[activeView].icon : 'ellipsis-v'" aria-hidden="true")
              span {{ secondaryViews.includes(activeView) ? viewDetails[activeView].label : 'Ещё' }}
          nav.world-extra-links(aria-label="Хранилища и финансы")
            router-link(v-for="view in secondaryViews" :key="view" :to="tabLink(view)" :aria-current="activeView === view ? 'page' : undefined" @click="extraViewsOpen = false")
              font-awesome-icon(:icon="viewDetails[view].icon" aria-hidden="true")
              span {{ viewDetails[view].label }}
        world-next-goal(v-if="owner" v-bind="progressSnapshot")
      section#map.world-panel.world-map-panel(v-show="mapActive" aria-label="Карта и объекты")
        .world-panel-heading
          .world-map-heading
            .world-map-owner(v-if="world.node.owner?.user" aria-label="Владелец объекта")
              span.world-owner-label Владелец
              user-avatar(:user="world.node.owner.user" :size="30" :show-rating="false")
          .world-map-tools
            n-button.world-refresh(size="small" :loading="world.loading" :disabled="world.loading || commandBusy || !!pendingCommand" title="Обновить карту и данные объекта" aria-label="Обновить" @click="changed([world.node.id])")
              template(#icon)
                font-awesome-icon(icon="rotate" aria-hidden="true")
              span.world-refresh-label Обновить
            world-help-hint(label="Параметры объекта" symbol="i")
              app-facts(:items="facts")
        .world-children
          world-map(:mode="mapMode" :can-build="views.includes('build')" :can-place="views.includes('items')" :presence="presence.counts.value" :location-id="presence.current.value?.node_id" :active="mapActive" :working-node-id="activeWork?.node_id" v-model:selection="mapSelection" :node="world.node" :map="world.map" :session="session" :writable="Boolean(world.capabilities?.world_write)" :command="command" @changed="changed" @change-mode="changeMode")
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
          world-workspace-nav(:node-id="features?.manufacturing ? world.node.id : undefined" :show-manufacturing="false")
        .world-content-grid.world-content-grid--workshop
          world-storage-panel.world-content-card.world-storage-card(v-if="features.storage" :node="world.node" :map="world.map" :node-id="world.node.id" :revision="world.dataRevision" :writable="Boolean(world.capabilities?.world_write)" :command="command" :session="session")
          world-node-extensions(slot="equipment" v-bind="extensionProps" @changed="changed([world.node.id])")

      section.world-tab-panel(v-if="visitedTabs.includes('finance') && features?.finance" v-show="activeView === 'finance'" aria-label="Бюджет и казна")
        world-economy-panel(v-if="world.node.permissions.manage" :node-id="world.node.id" :children="world.map?.items ?? []" :session="session" :command="command" :can-configure="world.node.permissions.administer")
          world-finance-policy.world-finance-card(v-if="world.node.permissions.administer" :node-id="world.node.id" :session="session" :writable="Boolean(world.capabilities?.world_write)" :command="command")
        p(v-else) Финансовые данные доступны владельцу объекта.

    world-activity-panel(v-if="world.node && owner" :node-id="world.node.id" :world="world.node.type === 'WORLD'" :session="session" :owner="owner")
</template>

<style scoped>
.world-page { display: grid; gap: 1rem; padding-block: 1rem 3rem; max-width: 1320px; }
.world-node-kind { display: none; margin-right: .25rem; }
@media(min-width: 64rem) { .world-node-kind { display: inline; } }
.world-object-tabs { min-width: 0; margin-inline: -.75rem; background: var(--bg-base); }
.world-mode-nav { padding: 0 .75rem .75rem; }
.world-extra-view { display: inline-flex; align-items: center; justify-content: center; gap: .45rem; min-width: 2.75rem; min-height: 2.75rem; padding: .55rem; border: 1px solid var(--border); border-radius: .5rem; background: var(--bg-surface); color: var(--text-muted); font: inherit; font-size: .8125rem; cursor: pointer; }
.world-extra-view.active, .world-extra-view:hover { color: var(--primary); border-color: var(--primary); background: var(--primary-soft); }
.world-extra-view:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
.world-extra-view > span { display: none; }
.world-extra-links { display: grid; gap: .35rem; min-width: 12rem; }.world-extra-links > a { display: flex; align-items: center; gap: .6rem; min-height: 2.75rem; padding: .5rem .75rem; border-radius: .5rem; }.world-extra-links > a:hover, .world-extra-links > [aria-current] { background: var(--primary-soft); }
.world-panel, .world-tab-panel { min-width: 0; }
.world-tab-panel { padding: 0; }
.world-workspace-links { padding-inline: .75rem; }
.world-map-panel > .world-panel-heading { padding: .25rem .75rem .65rem; }
.world-tab-panel { display: grid; gap: 1rem; }
.world-panel-heading { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: .5rem 1rem; }
.world-map-heading { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem 1rem; min-width: 0; }
.world-map-owner { display: flex; align-items: center; gap: .5rem; min-width: 0; font-size: .8125rem; }
.world-owner-label { display: none; color: var(--text-muted); }
.world-map-tools { display: flex; align-items: center; gap: .25rem; margin-left: auto; }
.world-refresh { min-width: 2.75rem; min-height: 2.75rem; padding-inline: .6rem; }
.world-refresh :deep(.n-button__icon) { margin-right: 0; }
.world-refresh-label { display: none; }
.world-children { display: grid; gap: 1rem; }
.world-content-grid { display: grid; gap: 1rem; min-width: 0; align-items: start; }
.world-content-grid > * { min-width: 0; }
.world-content-card { min-width: 0; padding: 1rem; border: 1px solid var(--border); border-radius: .9rem; background: var(--bg-surface); }
.world-storage-card { border: 0; padding: 0; }
.world-inline-links { display: grid; gap: .75rem; }
.world-inline-links .world-manufacturing-action { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; min-height: 2.75rem; padding: .65rem .9rem; border-radius: .5rem; background: var(--primary); color: var(--primary-contrast, #171717); font-weight: 650; }
@media(min-width: 48rem) {
  .world-object-tabs { margin-inline: 0; }
  .world-mode-nav { padding-inline: 0; }
  .world-map-panel > .world-panel-heading { padding-inline: 0; }
  .world-workspace-links { padding-inline: 0; }
  .world-content-grid { grid-template-columns: repeat(auto-fit, minmax(min(100%, 27rem), 1fr)); }
  .world-storage-card { grid-column: 1 / -1; }
  .world-inline-links { display: flex; flex-wrap: wrap; align-items: center; }
}
@media(min-width: 64rem) { .world-owner-label, .world-refresh-label, .world-extra-view > span { display: inline; }.world-extra-view { padding-inline: .75rem; }.world-refresh :deep(.n-button__icon) { margin-right: .4rem; } }
</style>
