// @module-tag slow
// Broad component/rendering checks: use test:slow or test:full.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, markRaw, reactive, ref } from 'vue';
import { buildMapScene, plotCenter } from '../src/entities/world/mapScene';
import WorldMapScene from '../src/components/pages/world/WorldMapScene.vue';
import WorldMapBoard from '../src/components/pages/world/WorldMapBoard.vue';
import PanMap from '../src/components/pages/world/PanMap.vue';
import { readFileSync } from 'node:fs';
import { parse as parseSfc } from '@vue/compiler-sfc';
import postcss from 'postcss';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import WorldHarvestPanel from '../src/components/pages/world/WorldHarvestPanel.vue';
import WorldMap from '../src/components/pages/world/WorldMap.vue';
import WorldPresenceBadge from '../src/components/pages/world/WorldPresenceBadge.vue';
import WorldHelpHint from '../src/components/pages/world/WorldHelpHint.vue';
import WorldPaymentSources from '../src/components/pages/world/WorldPaymentSources.vue';
import WorldObjectPreview from '../src/components/pages/world/WorldObjectPreview.vue';
import WorldStoragePanel from '../src/components/pages/world/WorldStoragePanel.vue';
import WorldStorageGrid from '../src/components/pages/world/WorldStorageGrid.vue';
import WorldCreditInput from '../src/components/pages/world/WorldCreditInput.vue';
import EmploymentFields from '../src/components/pages/world/EmploymentFields.vue';
import WorldPlacedItemPanel from '../src/components/pages/world/WorldPlacedItemPanel.vue';
import WorldWorkspace from '../src/components/pages/world/WorldWorkspace.vue';
import WorldGardenPanel from '../src/components/pages/world/WorldGardenPanel.vue';
import WorldEquipmentExpansionPanel from '../src/components/pages/world/WorldEquipmentExpansionPanel.vue';
import WorldCultivationPanel from '../src/components/pages/world/WorldCultivationPanel.vue';
import WorldCampsiteSupplies from '../src/components/pages/world/WorldCampsiteSupplies.vue';
import SimpleBuildPanel from '../src/components/pages/world/SimpleBuildPanel.vue';
import WorldMiningPanel from '../src/components/pages/world/WorldMiningPanel.vue';
import WorldHeroGather from '../src/components/pages/world/WorldHeroGather.vue';
import CraftGatherButton from '../src/components/pages/craft/CraftGatherButton.vue';
import WorldWorkProgress from '../src/components/pages/world/WorldWorkProgress.vue';
import WorldStartPanel from '../src/components/pages/world/WorldStartPanel.vue';
import WorldBuildPalette from '../src/components/pages/world/WorldBuildPalette.vue';
import WorldBuildPanel from '../src/components/pages/world/WorldBuildPanel.vue';
import WorldHousingPanel from '../src/components/pages/world/WorldHousingPanel.vue';
import WorldTransferForm from '../src/components/pages/world/WorldTransferForm.vue';
import WorldEconomyPanel from '../src/components/pages/world/WorldEconomyPanel.vue';
import WorldHeroFinances from '../src/components/pages/world/WorldHeroFinances.vue';
import WorldBudgetGrant from '../src/components/pages/world/WorldBudgetGrant.vue';
import { budgetBranch } from '../src/entities/world/budgetTree';
import WorldBudgetCollection from '../src/components/pages/world/WorldBudgetCollection.vue';
import BuildSettingsModal from '../src/components/pages/world/modals/BuildSettingsModal.vue';
import WorldChecklist from '../src/components/pages/world/WorldChecklist.vue';
import WorldMvpProgress from '../src/components/pages/world/WorldMvpProgress.vue';
import WorldBuildResults from '../src/components/pages/world/WorldBuildResults.vue';
import WorldCharacterProgress from '../src/components/pages/world/WorldCharacterProgress.vue';
import WorldCharacterButton from '../src/components/pages/world/WorldCharacterButton.vue';
import WorldCharacterPage from '../src/components/pages/world/WorldCharacterPage.vue';
import WorldActivityPanel from '../src/components/pages/world/WorldActivityPanel.vue';
import * as activityApi from '../src/services/api/worldActivity';
import { checklistKey, parseChecklist } from '../src/entities/world/checklist';
import type { StorageView } from '../src/services/api/worldStorage';
import type { WorldNode } from '../src/entities/world/types';

const mocks = vi.hoisted(() => ({ children: vi.fn(), navigation: vi.fn(), startFunding: null as any, activeBuild: vi.fn(), objects: vi.fn(), character: vi.fn(), progression: vi.fn(), onboarding: vi.fn(), nights: vi.fn(), mvp: vi.fn(), housing: vi.fn(), housingPreview: vi.fn(), nodeEconomy: vi.fn(), object: vi.fn(), mining: vi.fn(), gather: vi.fn(), budget: vi.fn(), builds: vi.fn(), templates: vi.fn(), startState: vi.fn(), push: vi.fn(), storageList: vi.fn(), storage: vi.fn(), transfer: vi.fn(), workspace: vi.fn(), preview: vi.fn(), mapPreview: vi.fn(), explorer: vi.fn(), garden: vi.fn(), gardenPreview: vi.fn(), equipment: vi.fn(), equipmentPreview: vi.fn(), cultivation: vi.fn(), crops: vi.fn(), cultivationPreview: vi.fn(), supplies: vi.fn(), suppliesPreview: vi.fn(), harvest: vi.fn(), harvestPreview: vi.fn(), runner: null as any, route: null as any }));
vi.mock('naive-ui', () => {
  const block = (tag: string) => ({ setup: (_: unknown, { slots, attrs }: any) => () => h(tag, attrs, slots.default?.()) });
  const popover = { props: ['to'], setup: (_: unknown, { slots, attrs }: any) => () => h('div', attrs, [slots.trigger?.(), slots.default?.()]) };
  const modal = { props: { show: Boolean }, setup: (props: any, { slots }: any) => () => props.show ? h('section', { role: 'dialog' }, slots.default?.()) : null };
  return { NTabs: block('div'), NTabPane: block('div'), NSkeleton: block('span'), NModal: modal, NPopover: popover, NTooltip: popover, NPopconfirm: popover, NCard: block('section'), NProgress: block('progress'), NAlert: block('aside'), NButton: block('button'), NInputNumber: block('input'), NInput: block('input'), NSelect: block('select'), NSpin: block('span'), NCheckbox: block('input') };
});
vi.mock('vue-router', () => ({ useRoute: () => mocks.route, useRouter: () => ({ push: mocks.push }) }));
vi.mock('vuex', () => ({ useStore: () => ({ state: { auth: { revision: 1 } }, getters: { 'auth/user': { id: 1 } }, dispatch: vi.fn() }) }));
vi.mock('../src/hooks/useWorldCommand', () => ({ useWorldCommand: (_session: unknown, _owner: unknown, completed: unknown) => { mocks.runner.completed = completed; return mocks.runner; } }));
vi.mock('../src/hooks/useSimpleWorldCommand', () => ({ useSimpleWorldCommand: () => mocks.runner }));
// Presence has its own tests; these control scenarios use a renderer without document.
vi.mock('../src/hooks/useWorldPresence', () => ({ useWorldPresence: () => ({ enabled: ref(false), groundEnabled: ref(false), counts: ref({}), current: ref(null), error: ref('') }) }));
// These child panels are outside the scenarios below; avoid empty SSR-only client renders.
vi.mock('../src/components/pages/world/WorldRepairPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/pages/world/WorldNightsPanel.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/pages/world/WorldStorageExpansion.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/components/pages/world/WorldWorkspaceHero.vue', () => ({ default: { setup: (_: unknown, {slots}: any) => () => h('header', slots.default?.()) } }));
vi.mock('../src/components/pages/world/WorldWorkspaceNav.vue', () => ({ default: { render: () => null } }));
vi.mock('../src/services/api/simpleWorld', () => ({ activeBuild: mocks.activeBuild, objects: mocks.objects, object: mocks.object, gatherState: mocks.gather, budget: mocks.budget, builds: mocks.builds, templates: mocks.templates, startState: mocks.startState, startOverview: async () => ({node: await mocks.startState(), funding: mocks.startFunding, starter_funding: null}), node: (value: unknown) => value, build: (value: unknown) => value }));
vi.mock('../src/services/api/worldHousing', () => ({loadHousing: mocks.housing, previewHousing: mocks.housingPreview}));
const previewCollection = vi.hoisted(() => vi.fn());
vi.mock('../src/services/api/worldEconomy', () => ({ loadNodeEconomy: mocks.nodeEconomy, previewBudgetCollection: previewCollection }));
vi.mock('../src/services/api/worldCharacter', () => ({loadProgression: mocks.progression, loadCharacterOverview: mocks.character}));
vi.mock('../src/services/api/worldNights', () => ({loadNights: mocks.nights}));
vi.mock('../src/services/api/worldMvp', async importOriginal => ({ ...await importOriginal<any>(), loadMvp: mocks.mvp }));
vi.mock('../src/services/api/worldMining', () => ({ loadMining: mocks.mining, parseMining: (value: unknown) => value }));
vi.mock('../src/services/api/worldStorage', () => ({ loadStorageList: mocks.storageList, loadStorageContents: mocks.storage, previewTransfer: mocks.transfer }));
vi.mock('../src/services/api/worldWorkspace', () => ({ loadWorkspace: mocks.workspace, previewWorkspace: mocks.preview }));
vi.mock('../src/services/api/worldHarvest', () => ({ loadHarvest: mocks.harvest, previewHarvest: mocks.harvestPreview }));
vi.mock('../src/services/api/worldGarden', () => ({ loadGarden: mocks.garden, previewGarden: mocks.gardenPreview }));
vi.mock('../src/services/api/worldEquipmentExpansion', () => ({ loadEquipmentExpansion: mocks.equipment, previewEquipmentExpansion: mocks.equipmentPreview }));
vi.mock('../src/services/api/worldCultivation', () => ({ loadCultivation: mocks.cultivation, loadCrops: mocks.crops, previewCultivation: mocks.cultivationPreview }));
vi.mock('../src/services/api/worldCampsite', () => ({ loadCampsiteSupplies: mocks.supplies, previewCampsiteSupplies: mocks.suppliesPreview }));
vi.mock('../src/services/api/world', async (original) => ({ ...await original<typeof import('../src/services/api/world')>(), loadWorldChildren: mocks.children, loadWorldPath: mocks.navigation, loadWorldOnboarding: mocks.onboarding, loadExplorer: mocks.explorer, previewProfession: async () => quote, previewMapCells: mocks.mapPreview, worldError: () => 'Ошибка запроса' }));

clientView(WorldMiningPanel, 'components/pages/world/WorldMiningPanel.vue');
clientView(WorldHeroGather, 'components/pages/world/WorldHeroGather.vue');
clientView(CraftGatherButton, 'components/pages/craft/CraftGatherButton.vue');
clientView(WorldWorkProgress, 'components/pages/world/WorldWorkProgress.vue');
clientView(WorldStorageGrid, 'components/pages/world/WorldStorageGrid.vue');
clientView(WorldCreditInput, 'components/pages/world/WorldCreditInput.vue');
clientView(EmploymentFields, 'components/pages/world/EmploymentFields.vue');
clientView(WorldPlacedItemPanel, 'components/pages/world/WorldPlacedItemPanel.vue');
clientView(WorldStoragePanel, 'components/pages/world/WorldStoragePanel.vue');
clientView(WorldHarvestPanel, 'components/pages/world/WorldHarvestPanel.vue');
clientView(WorldMap, 'components/pages/world/WorldMap.vue');
clientView(WorldMapScene, 'components/pages/world/WorldMapScene.vue');
clientView(WorldMapBoard, 'components/pages/world/WorldMapBoard.vue');
clientView(PanMap, 'components/pages/world/PanMap.vue');
clientView(WorldPresenceBadge, 'components/pages/world/WorldPresenceBadge.vue');
clientView(WorldWorkspace, 'components/pages/world/WorldWorkspace.vue');
clientView(WorldGardenPanel, 'components/pages/world/WorldGardenPanel.vue');
clientView(WorldHelpHint, 'components/pages/world/WorldHelpHint.vue');
clientView(WorldPaymentSources, 'components/pages/world/WorldPaymentSources.vue');
clientView(WorldObjectPreview, 'components/pages/world/WorldObjectPreview.vue');
clientView(WorldEquipmentExpansionPanel, 'components/pages/world/WorldEquipmentExpansionPanel.vue');
clientView(WorldCultivationPanel, 'components/pages/world/WorldCultivationPanel.vue');
clientView(WorldCampsiteSupplies, 'components/pages/world/WorldCampsiteSupplies.vue');
clientView(SimpleBuildPanel, 'components/pages/world/SimpleBuildPanel.vue');
clientView(WorldStartPanel, 'components/pages/world/WorldStartPanel.vue');
clientView(WorldBuildPalette, 'components/pages/world/WorldBuildPalette.vue');
clientView(WorldTransferForm, 'components/pages/world/WorldTransferForm.vue');
clientView(WorldEconomyPanel, 'components/pages/world/WorldEconomyPanel.vue');
clientView(WorldHeroFinances, 'components/pages/world/WorldHeroFinances.vue');
clientView(WorldBudgetGrant, 'components/pages/world/WorldBudgetGrant.vue');
clientView(WorldBudgetCollection, 'components/pages/world/WorldBudgetCollection.vue');
clientView(WorldBuildPanel, 'components/pages/world/WorldBuildPanel.vue');
clientView(WorldHousingPanel, 'components/pages/world/WorldHousingPanel.vue');
clientView(BuildSettingsModal, 'components/pages/world/modals/BuildSettingsModal.vue');
clientView(WorldChecklist, 'components/pages/world/WorldChecklist.vue');
clientView(WorldMvpProgress, 'components/pages/world/WorldMvpProgress.vue');
clientView(WorldBuildResults, 'components/pages/world/WorldBuildResults.vue');
clientView(WorldCharacterProgress, 'components/pages/world/WorldCharacterProgress.vue');
clientView(WorldCharacterButton, 'components/pages/world/WorldCharacterButton.vue');
clientView(WorldCharacterPage, 'components/pages/world/WorldCharacterPage.vue');
clientView(WorldActivityPanel, 'components/pages/world/WorldActivityPanel.vue');
const quote = { quote_id: 'a'.repeat(32), expected_revisions: {}, server_time: 1, expires_at: 99999999, terms: {} };
const node: WorldNode = { id: 1, type: 'PLOT', label: 'Усадьба', name: 'Усадьба', code: '', root_id: 1, parent_id: null, status: 'active', visibility: 'private', revision: 1, portable: false, coordinates: { x: 0, y: 0 }, child_count: 0, descendant_count: 0, population_total: 0, owned_by_me: true, footprint: null, details: {}, permissions: { administer: false, manage: true, storage: true }, actions: [] };
let apps: { unmount: () => void }[] = [];
function mount(component: any, props?: () => Record<string, unknown>) {
  if (component === WorldMap) {
    vi.stubGlobal('ResizeObserver', class {
      constructor(private resize: () => void) {}
      observe(el: any) {
        if (!el.props.class?.includes('pan-map')) return;
        Object.assign(el, { clientWidth: 580, clientHeight: 420, setPointerCapture: vi.fn(),
          getBoundingClientRect: () => ({ left: 0, top: 0, width: 580, height: 420 }) });
        this.resize();
      }
      disconnect() {}
    });
  }
  const result = mountView(component, props);
  apps.push(result.app);
  return result;
}
type MapView = ReturnType<typeof mountView>;
function boardKey(view: MapView, key: string) {
  findView(view.root, n => n.props.class?.includes('board'))!.props.onKeydownCapture({
    key, shiftKey: true, target: { closest: () => true }, preventDefault: vi.fn(), stopPropagation: vi.fn(),
  });
}
function markerEvent(view: MapView, type: 'onClick' | 'onDblclick') {
  const tile = findView(view.root, n => n.tag === 'g' && n.props.role === 'button')!;
  const dataset = { nodeId: tile.props['data-node-id'], targetId: tile.props['data-target-id'] };
  findView(view.root, n => n.props.class === 'terrain')!.props[type]({ target: { closest: () => ({ dataset }) } });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.navigation.mockResolvedValue([{name: 'Объект', id: 1,label: 'Home'}]);
  mocks.startFunding = null; mocks.activeBuild.mockResolvedValue(null); mocks.progression.mockResolvedValue({craft: [], professions: []});
  mocks.housing.mockResolvedValue({supported: false, active: false, writable: false, place: null, lodging: null, current: null, nightsEnabled: true});
  mocks.budget.mockResolvedValue({ available: '0.0000', reserved: '0.0000' });
  mocks.explorer.mockResolvedValue(null);
  mocks.runner = markRaw({ busy: ref(false), travelNode: ref(null), pending: ref(null), error: ref(''), submit: vi.fn().mockResolvedValue(undefined), submitTransfer: vi.fn().mockResolvedValue(undefined), retry: vi.fn() });
  mocks.route = reactive({ path: '/world/workspace/1', params: { id: '1' }, query: {} });
  mocks.push.mockImplementation(async value => { if (typeof value === 'object') mocks.route.query = value.query; });
});
afterEach(() => { apps.forEach(app => app.unmount()); apps = []; vi.useRealTimers(); vi.unstubAllGlobals(); });
function deferred<T>() { let resolve!: (value: T) => void; const promise = new Promise<T>(done => { resolve = done; }); return { promise, resolve }; }
it('renders one plain-text row per event with a timestamp and an icon to change scope', async () => {
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  const history = vi.spyOn(activityApi, 'activityHistory').mockResolvedValue({
    items: [{ id: 'event-1:object', cursor: 1, version: 1, server_time: 100, type: 'world.source.completed',
      node_id: 4, node_name: 'Шахта', actor: { id: 7, name: '<b>demix</b>' }, rank: 3,
      items: [{ code: 'stone', name: 'Камень', quantity: 2 }] },
      { id: 'build', cursor: 2, version: 1, server_time: 101, type: 'world.build.hiring', node_id: 8, labor_budget: '3.0000' },
      { id: 'arrival', cursor: 3, version: 1, server_time: 102, type: 'world.mine.stock-arrived', node_id: 4, resource: { code: 'ore', name: 'Руда' } }],
    cursor: 3, next_cursor: null, reset: false, stream_enabled: false,
  });
  try {
    const view = mount(WorldActivityPanel, () => ({ nodeId: 4, session: 1, owner: 7 }));
    await flushView();
    const narrative = findView(view.root, n => n.props.class === 'event-story' && viewText(n).includes('demix'))!;
    expect(viewText(narrative)).toContain('<b>demix</b> закончил работу');
    expect(narrative.props.innerHTML).toBeUndefined();
    expect(findView(view.root, n => n.tag === 'ol')!.children.filter(n => n.tag === 'li')).toHaveLength(3);
    const time = findView(view.root, n => n.tag === 'time')!;
    expect(time.props.datetime).toBe(new Date(102000).toISOString());
    const hint = findView(view.root, n => n.props.trigger === 'manual')!;
    expect(hint.props.show).toBe(false);
    time.props.onFocus(); await flushView();
    expect(hint.props.show).toBe(true);
    expect(viewText(hint)).toContain(time.props['aria-label']);
    time.props.onKeydown({ key: 'Escape' }); await flushView();
    expect(hint.props.show).toBe(false);
    time.props.onPointerenter({ pointerType: 'mouse' }); await flushView();
    expect(hint.props.show).toBe(true);
    time.props.onPointerleave(); await flushView();
    expect(hint.props.show).toBe(false);
    expect(findView(view.root, n => n.tag === 'details' || n.props.to || n.props.href)).toBeUndefined();
    const toggle = findView(view.root, n => n.props['aria-label'] === 'Личная хроника')!;
    await toggle.props.onClick(); await flushView();
    expect(history.mock.lastCall?.[0]).toBe('personal');
  } finally { history.mockRestore(); }
});
it('shows live public stories immediately and fades them only after a visible reading interval', async () => {
  vi.useFakeTimers();
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', doc);
  let onIntersection: (changes: { target: object; isIntersecting: boolean; intersectionRatio: number }[]) => void;
  const observe = vi.fn();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: typeof onIntersection) { onIntersection = callback; }
    observe = observe; unobserve = vi.fn(); disconnect = vi.fn();
  });
  const page = { items: [], cursor: 0, next_cursor: null, reset: false, stream_enabled: true };
  const history = vi.spyOn(activityApi, 'activityHistory').mockResolvedValue(page);
  const socket = vi.spyOn(await import('../src/services/worldSocket'), 'subscribeSocket').mockReturnValue(() => {});
  try {
    const view = mount(WorldActivityPanel, () => ({ publicFeed: true, session: 0 }));
    await flushView();
    expect(history.mock.calls[0].slice(0, 2)).toEqual(['chronicle', null]);
    expect(findView(view.root, n => n.props['aria-label'] === 'Личная хроника')).toBeUndefined();
    const receive = socket.mock.calls[0][2];
    const batch = { ...page, cursor: 5, items: [{ id: 'five', cursor: 5, version: 1, type: 'world.character.arrived', server_time: 100,
      node_id: 4, world_id: 1, node_name: 'Стоянка бота', actor: { id: 2, name: 'demix' }, items: [] }] };
    receive(batch); await flushView();
    const row = findView(view.root, n => n.tag === 'li')!;
    expect(viewText(row)).toContain('demix добрался до стоянки бота.');
    const startOfStory = findView(row, n => n.tag === 'time')!;
    expect(observe).toHaveBeenCalledWith(startOfStory);
    await vi.advanceTimersByTimeAsync(2000);
    expect(row.props.class).toContain('is-new');
    onIntersection!([{ target: startOfStory, isIntersecting: true, intersectionRatio: 1 }]);
    await vi.advanceTimersByTimeAsync(750);
    doc.visibilityState = 'hidden'; doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(2000);
    expect(row.props.class).toContain('is-new');
    doc.visibilityState = 'visible'; doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(1500); await flushView();
    expect(row.props.class).not.toContain('is-new');
    receive(batch); await flushView();
    expect(row.props.class).not.toContain('is-new');
    expect(findView(view.root, n => n.tag === 'ol')!.children.filter(n => n.tag === 'li')).toHaveLength(1);
  } finally { history.mockRestore(); socket.mockRestore(); }
});

describe('selected object child thumbnails', () => {
  const page = (items: WorldNode[], total = items.length) => ({ items, total, pageSize: 8, currentPage: 1, pageCount: Math.ceil(total / 8) });
  it('hides the preview for an empty object without a request', async () => {
    const view = mount(WorldObjectPreview, () => ({ node })); await flushView();
    expect(mocks.children).not.toHaveBeenCalled();
    expect(findView(view.root, n => n.props['aria-label'] === 'Дочерние объекты')).toBeUndefined();
  });
  it('shows real child links and ignores an old response after selection changes', async () => {
    const old = deferred<any>(); mocks.children.mockReturnValueOnce(old.promise);
    const props = reactive({ node: { ...node, child_count: 1 }, session: 1 });
    const view = mount(WorldObjectPreview, () => props); await flushView();
    mocks.children.mockResolvedValue(page([{ ...node, id: 30, parent_id: 2, label: 'Новая грядка' }], 10));
    props.node = { ...node, id: 2, child_count: 10 }; await flushView();
    old.resolve(page([{ ...node, id: 20, parent_id: 1, label: 'Старая грядка' }])); await flushView();
    expect(viewText(view.root)).toContain('Новая грядка'); expect(viewText(view.root)).not.toContain('Старая грядка');
    expect(findView(view.root, n => n.tag === 'a' && n.props.to === '/world/nodes/30')).toBeDefined();
    expect(viewText(view.root)).toContain('Все объекты (10)');
    props.node = { ...node, id: 3, child_count: 0 }; await flushView();
    expect(viewText(view.root)).not.toContain('Новая грядка');
  });
  it('clears private thumbnails during session changes and handles empty or failed responses', async () => {
    mocks.children.mockResolvedValue(page([{ ...node, id: 20, label: 'Комната' }]));
    const props = reactive({ node: { ...node, child_count: 1 }, session: 1 });
    const view = mount(WorldObjectPreview, () => props); await flushView();
    const pending = deferred<any>(); mocks.children.mockReturnValueOnce(pending.promise);
    props.session = 2; await flushView(); expect(viewText(view.root)).not.toContain('Комната');
    pending.resolve(page([])); await flushView(); expect(findView(view.root, n => n.props['aria-label'] === 'Дочерние объекты')).toBeUndefined();
    mocks.children.mockRejectedValueOnce(new Error('offline')); props.node.revision++; await flushView();
    expect(viewText(view.root)).toContain('Не удалось загрузить');
    mocks.children.mockResolvedValue(page([{ ...node, id: 20, label: 'Комната' }]));
    findView(view.root, n => n.tag === 'button')!.props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Комната');
  });
});

describe('world acceptance checklist modal', () => {
  function setupChecklist() {
    const values = new Map<string,string>();
    const storage = {getItem: (key: string) => values.get(key) ?? null, setItem: (key: string,value: string) => values.set(key,value)};
    vi.stubGlobal('window', {localStorage: storage, addEventListener: vi.fn(), removeEventListener: vi.fn()});
    const snapshot = reactive({state: {enabled: true, worldInstance: '1:100', starterPaid: false, goals: [], checklistSteps: []} as any, loading: false, error: ''});
    const owner = ref(1), session = ref(1), refresh = vi.fn();
    const view = mount(WorldChecklist, () => ({owner: owner.value, session: session.value, snapshot, onRefresh: refresh}));
    const open = async () => {findView(view.root,n => n.tag === 'button' && n.props['aria-label'] === 'Чеклист проверки MVP')!.props.onClick(); await flushView();};
    return {...view, owner, session, snapshot, values, refresh, open};
  }
  it('saves a manual result and comment, restores on reopening, isolates the next account and world', async () => {
    const view = setupChecklist(); await view.open();
    expect(findView(view.root,n => n.props.role === 'dialog')).toBeTruthy();
    findView(view.root,n => n.props.role === 'tab' && viewText(n) === 'Проверки MVP')!.props.onClick(); await flushView();
    findView(view.root,n => n.tag === 'select' && n.props['aria-label'] === 'Результат: Поработать в шахте NPC с буровой')!.props['onUpdate:value']('fail');
    findView(view.root,n => n.tag === 'input' && n.props['aria-label'] === 'Комментарий: Поработать в шахте NPC с буровой')!.props['onUpdate:value']('Не начислена оплата');
    await flushView();
    expect(parseChecklist(view.values.get(checklistKey(1,'1:100'))!).entries.npc).toMatchObject({result: 'fail',note: 'Не начислена оплата'});
    view.owner.value = 2; view.session.value++; await flushView();
    expect(findView(view.root,n => n.props.role === 'dialog')).toBeUndefined();
    await view.open(); expect(viewText(view.root)).toContain('Ошибок: 0');
    view.owner.value = 1; view.session.value++; await flushView(); await view.open();
    expect(viewText(view.root)).toContain('Ошибок: 1');
    view.snapshot.state = {...view.snapshot.state,worldInstance: '1:101'}; await flushView();
    expect(viewText(view.root)).toContain('Ошибок: 0');
    expect(view.values.has(checklistKey(1,'1:100'))).toBe(true);
  });
  it('filters open checks, folds passes and keeps the result and note in one row across tabs', async () => {
    const view = setupChecklist(); await view.open();
    view.snapshot.state = {...view.snapshot.state, starterPaid: true}; await flushView();
    const passed = findView(view.root, n => n.tag === 'details' && String(n.props.class).includes('result-pass'))!;
    expect(passed.props.open).toBe(false);
    const row = findView(passed, n => n.props.class === 'checklist-result')!;
    expect(row.children.some(n => n.tag === 'select')).toBe(false); expect(row.children.some(n => n.tag === 'input')).toBe(true);
    findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Открытые')!.props.onClick(); await flushView();
    expect(findView(view.root, n => n.tag === 'details' && String(n.props.class).includes('result-pass'))).toBeUndefined();
    findView(view.root, n => n.props.role === 'tab' && viewText(n) === 'Лагерь')!.props.onClick(); await flushView();
    expect(findView(view.root, n => n.props['aria-label'] === 'Лагерь')).toBeDefined();
    findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Все')!.props.onClick(); await flushView();
    expect(parseChecklist(view.values.get(checklistKey(1,'1:100'))!).entries.starter!.autoAt).not.toBeNull();
  });
  it('uses shared server facts and refresh events without issuing game commands', async () => {
    const view = setupChecklist(); await view.open();
    view.snapshot.state = {...view.snapshot.state,starterPaid: true}; await flushView();
    expect(viewText(view.root)).toContain('Пройдено 1 из');
    expect(parseChecklist(view.values.get(checklistKey(1,'1:100'))!).entries.starter!.autoAt).not.toBeNull();
    findView(view.root,n => n.tag === 'button' && viewText(n) === 'Обновить факты')!.props.onClick();
    expect(view.refresh).toHaveBeenCalledTimes(2); expect(mocks.runner.submit).not.toHaveBeenCalled();
    findView(view.root,n => n.tag === 'button' && viewText(n) === 'Сбросить отметки')!.props.onClick(); await flushView();
    findView(view.root,n => n.tag === 'button' && viewText(n) === 'Сбросить')!.props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Пройдено 1 из'); expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
});
describe('world panel request budgets', () => {
  it.each([false,true])('checks one spoilage deadline once even when the worker or request is delayed: %s', async fail => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000));
    const snapshot = {owned_by_me: true,writable: true,allow_sales: true,capacity: 5,server_time: 100,items: [{inventory_id: 5,position: 1,name: 'Морковь',quantity: 7,price: null,fresh_until: 101,spoiled: false}]};
    mocks.harvest.mockResolvedValueOnce(snapshot);
    if (fail) mocks.harvest.mockRejectedValue(new Error('offline')); else mocks.harvest.mockResolvedValue(snapshot);
    mount(WorldHarvestPanel, () => ({nodeId: 10,session: 1,revision: 1,command: mocks.runner})); await flushView();
    await vi.advanceTimersByTimeAsync(60_000); await flushView();
    expect(mocks.harvest).toHaveBeenCalledTimes(2); expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('defers a hidden stock panel and catches up its deadline when opened', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000));
    const active = ref(false);
    mocks.harvest.mockResolvedValue({owned_by_me: true,writable: true,allow_sales: true,capacity: 5,server_time: 100,items: [{inventory_id: 5,position: 1,name: 'Морковь',quantity: 7,price: null,fresh_until: 101,spoiled: false}]});
    mount(WorldHarvestPanel, () => ({nodeId: 10,session: 1,revision: 1,command: mocks.runner,active: active.value})); await flushView();
    await vi.advanceTimersByTimeAsync(10_000); expect(mocks.harvest).not.toHaveBeenCalled();
    active.value = true; await flushView(); expect(mocks.harvest).toHaveBeenCalledTimes(1);
    active.value = false; await flushView(); await vi.advanceTimersByTimeAsync(10_000); expect(mocks.harvest).toHaveBeenCalledTimes(1);
    active.value = true; await flushView(); expect(mocks.harvest).toHaveBeenCalledTimes(2);
  });
  it('reuses the culture catalogue across lifecycle deadlines and clears it for a new session', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000)); const session = ref(1);
    const cycle = {id: 1,name: 'Морковь',state: 'growing',ready_at: 101,expires_at: 2000,water_due_at: 102,water_deadline_at: 103,can_water: false};
    mocks.cultivation.mockImplementation(async () => ({bed_id: 1,dug: true,writable: true,server_time: Math.floor(Date.now()/1000),cycle}));
    mocks.crops.mockResolvedValue({items: [],pageCount: 0}); mocks.cultivationPreview.mockResolvedValue(quote);
    mount(WorldCultivationPanel, () => ({bedId: 1,session: session.value,command: mocks.runner})); await flushView();
    await vi.advanceTimersByTimeAsync(5000); await flushView();
    expect(mocks.cultivation).toHaveBeenCalledTimes(4); expect(mocks.crops).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(30_000); expect(mocks.cultivation).toHaveBeenCalledTimes(4);
    session.value++; await flushView(); expect(mocks.crops).toHaveBeenCalledTimes(2);
  });
  it('polls construction only for active helpers and only while the panel is visible', async () => {
    vi.useFakeTimers(); const active = ref(false), revision = ref(1);
    const project = {id: 5,node_id: 1,status: 'building',owner_user_id: 1,required_seconds: 120,worked_seconds: 0,labor_budget: '0',server_time: 100,live_work: [] as any[]};
    mocks.builds.mockResolvedValue({items: [project]});
    mount(SimpleBuildPanel, () => ({node: {name: 'Объект', id: 1,status: 'constructing',revision: revision.value},owner: 1,session: 1,active: active.value})); await flushView();
    expect(mocks.builds).not.toHaveBeenCalled();
    active.value = true; await flushView();
    await vi.advanceTimersByTimeAsync(30_000); expect(mocks.builds).toHaveBeenCalledTimes(1); expect(mocks.runner.submit).not.toHaveBeenCalled();
    mocks.builds.mockResolvedValue({items: [{...project,live_work: [{accounted_at: 100,last_seen_at: 100}]}]}); revision.value++; await flushView();
    await vi.advanceTimersByTimeAsync(10_000); expect(mocks.builds).toHaveBeenCalledTimes(3);
    active.value = false; await flushView(); await vi.advanceTimersByTimeAsync(30_000); expect(mocks.builds).toHaveBeenCalledTimes(3);
  });
  it('refreshes goals once when the same successful command also invalidates the parent revision', async () => {
    const revision = ref(1);
    mocks.mvp.mockResolvedValue({enabled: true,worldInstance: '1:100',serverTime: 100,health: {hp: 100,maximum: 100,foods: []},quotas: [],goals: [{code: 'day-1',claimed: false,funded: true,canClaim: true,credits: '50.0000',steps: []}],feedback: '/forum'});
    const view = mount(WorldMvpProgress, () => ({owner: 1,session: 1,revision: revision.value,writable: true,onChanged: () => revision.value++})); await flushView();
    expect(mocks.mvp).toHaveBeenCalledTimes(1);
    findView(view.root,n => n.tag === 'button' && n.props['aria-label'] === 'Задания')!.props.onClick(); await flushView();
    mocks.runner.submit.mockResolvedValue({});
    findView(view.root,n => n.tag === 'button' && viewText(n) === 'Получить')!.props.onClick(); await flushView();
    expect(mocks.mvp).toHaveBeenCalledTimes(3);
  });
  it('invalidates the parent once when construction stops', async () => {
    const project = {id: 5,node_id: 1,status: 'building',owner_user_id: 1,required_seconds: 120,worked_seconds: 0,labor_budget: '0'};
    mocks.builds.mockResolvedValue({items: [project]}); const changed = vi.fn();
    const view = mount(SimpleBuildPanel, () => ({node: {name: 'Объект', id: 1,status: 'constructing'},owner: 1,session: 1,onChanged: changed})); await flushView();
    mocks.runner.submit.mockResolvedValue({build: project,work: {ended_at: null}});
    findView(view.root,n => n.tag === 'button' && viewText(n) === 'Строить')!.props.onClick(); await flushView();
    changed.mockClear(); mocks.runner.submit.mockResolvedValue({build: project,work: {ended_at: 101}});
    findView(view.root,n => n.tag === 'button' && viewText(n) === 'Остановить')!.props.onClick(); await flushView();
    expect(changed).toHaveBeenCalledOnce();
  });
});

describe('credit input precision', () => {
  it('keeps an exact fractional wage after editing and blur', async () => {
    const value = ref('0.0001'), change = (next: string) => { value.value = next; };
    const view = mount(WorldCreditInput, () => ({value: value.value, exact: true, 'onUpdate:value': change})); await flushView();
    const input = () => findView(view.root, n => n.tag === 'input')!;
    expect(input().props.value).toBe('0.0001'); input().props.onFocus(); input().props['onUpdate:value']('1.25'); input().props.onBlur(); await flushView();
    expect(value.value).toBe('1.25'); expect(input().props.value).toBe('1.25');
  });
  it('formats values and placeholders while leaving an untouched exact amount unchanged', async () => {
    const value = ref('12.3499'), change = vi.fn((next: string) => { value.value = next; });
    const view = mount(WorldCreditInput, () => ({ value: value.value, placeholder: '10.0000', 'onUpdate:value': change }));
    const input = () => findView(view.root, node => node.tag === 'input')!;
    expect(input().props.value).toBe('12.3'); expect(input().props.placeholder).toBe('10');
    input().props.onFocus(); await flushView(); input().props.onBlur(); await flushView();
    expect(change).not.toHaveBeenCalled(); expect(value.value).toBe('12.3499');
    input().props.onFocus(); input().props['onUpdate:value']('15.99'); input().props.onBlur(); await flushView();
    expect(value.value).toBe('16'); expect(input().props.value).toBe('16');
  });
});
describe('placement construction flow', () => {
  const catalog = [{ id: 7, name: 'Огород', build_seconds: 60, world_build_seconds: 3600, material_summary: '', available: true }, { id: 8, name: 'Дом', build_seconds: 300, material_summary: 'Доска: 12', available: false, unavailable_reason: 'Не хватает досок' }];
  const response = { build: { id: 11, node_id: 12, labor_budget: '0.0000', status: 'building' }, node: { name: 'Огород' } };
  function setup() {
    const parent = ref({ ...node }), session = ref(1), selection = ref<{ x: number; y: number }[]>([]), revision = ref(1);
    mocks.templates.mockResolvedValue(catalog);
    const changed = vi.fn(() => { parent.value = { ...parent.value }; revision.value++; });
    const view = mount(WorldBuildPalette, () => ({ node: parent.value, map: { node_id: 1, items: [], cells: [{ x: 0, y: 0, state: 'open' }], can_expand: true }, selection: selection.value, owner: 1, session: session.value, revision: revision.value, writable: true, onChanged: changed }));
    return { ...view, parent, session, selection, changed };
  }
  it('collects settings before placing once in the chosen cell', async () => {
    const view = setup(); await flushView();
    const tile = () => findView(view.root, n => n.tag === 'button' && viewText(n).includes('Огород'))!;
    expect(tile().props.disabled).toBe(true);
    view.selection.value = [{ x: 0, y: 0 }]; await flushView(); expect(tile().props.disabled).toBe(false);
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).includes('Дом'))!.props.disabled).toBe(true);
    mocks.runner.submit.mockResolvedValue(response); tile().props.onClick(); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    expect(findView(view.root, n => n.props.role === 'dialog')).toBeDefined();
    const save = findView(view.root, n => n.tag === 'button' && viewText(n) === 'Сохранить')!;
    expect(save.props.disabled).toBeFalsy(); save.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('builds', { parent_id: 1, template_id: 7, name: '', labor_budget: '0', top_up: false, x: 0, y: 0 });
    expect(view.changed).toHaveBeenCalledOnce();
    expect(findView(view.root, n => n.props.role === 'dialog')).toBeUndefined();
  });
  it('ignores an old placement response after changing sessions', async () => {
    const view = setup(); const pending = deferred<typeof response>(); await flushView();
    view.selection.value = [{ x: 0, y: 0 }]; mocks.runner.submit.mockReturnValue(pending.promise); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Огород'))!.props.onClick();
    await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Сохранить')!.props.onClick();
    view.session.value++; await flushView(); pending.resolve(response); await flushView();
    expect(view.changed).not.toHaveBeenCalled(); expect(findView(view.root, n => n.props.role === 'dialog')).toBeUndefined();
  });
  it.each([{ price: '50.0000', available: '10.0000', contribution: true }, { price: '50.0000', available: '50.0000', contribution: false }, { price: '0.0000', available: '0.0000', contribution: false }])('builds with the selected personal contribution: $price / $available', async ({ price, available, contribution }) => {
    mocks.budget.mockResolvedValue({ available, reserved: '0.0000' });
    const view = setup();
    mocks.templates.mockResolvedValue([{ ...catalog[0], economy: { price_cr: price, terms_digest: 'a'.repeat(64), profile_version: 1 } }]);
    view.session.value++; await flushView();
    view.selection.value = [{ x: 0, y: 0 }]; await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Огород'))!.props.onClick(); await flushView();
    const checkbox = findView(view.root, n => n.tag === 'input' && viewText(n).includes('Баланс аккаунта'));
    const save = () => findView(view.root, n => n.tag === 'button' && viewText(n) === 'Сохранить')!;
    expect(Boolean(checkbox)).toBe(contribution);
    if (contribution) { expect(save().props.disabled).toBe(true); checkbox!.props['onUpdate:checked'](true); await flushView(); }
    expect(save().props.disabled).toBeFalsy(); save().props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('builds', expect.objectContaining({ top_up: contribution, terms_digest: 'a'.repeat(64) }));
  });
});
describe('restored world core panels', () => {
  it('shows loading instead of an unavailable construction before the response', async () => {
    const pending = deferred<any>(); mocks.builds.mockReturnValue(pending.promise);
    const view = mount(SimpleBuildPanel, () => ({ node: {name: 'Объект',  id: 1, status: 'constructing' }, owner: 1, session: 1 }));
    await flushView();
    expect(viewText(view.root)).not.toContain('Стройка недоступна');
    expect(findView(view.root, n => n.props.size === 'small')).toBeDefined();
    pending.resolve({ items: [{ id: 5, node_id: 1, status: 'building', owner_user_id: 1, required_seconds: 30, worked_seconds: 0, labor_budget: '0' }] });
    await flushView();
    expect(findView(view.root, n => n.tag === 'button' && viewText(n) === 'Отменить')).toBeDefined();
  });
  it('requires confirmation before cancelling an unstarted build and returns to its parent map', async () => {
    const build = { id: 5, node_id: 1, parent_id: 9, status: 'building', owner_user_id: 1, required_seconds: 30, worked_seconds: 0, labor_budget: '0' };
    mocks.builds.mockResolvedValue({ items: [build] });
    const view = mount(SimpleBuildPanel, () => ({ node: {name: 'Объект',  id: 1, status: 'constructing' }, owner: 1, session: 1 }));
    await flushView();
    const click = (label: string) => findView(view.root, n => n.tag === 'button' && viewText(n) === label)!.props.onClick();
    click('Отменить'); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    expect(viewText(findView(view.root, n => n.props.role === 'dialog')!)).toContain('30% ресурсов не будут возвращены');
    click('Продолжить строительство'); await flushView();
    expect(findView(view.root, n => n.props.role === 'dialog')).toBeUndefined();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    click('Отменить'); await flushView();
    mocks.runner.submit.mockResolvedValue({ build: { ...build, status: 'cancelled' }, return_node_id: 9 });
    findView(findView(view.root, n => n.props.role === 'dialog')!, n => n.tag === 'button' && viewText(n) === 'Отменить')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledExactlyOnceWith('builds/5/cancel', {});
    expect(mocks.push).toHaveBeenCalledWith('/world/nodes/9#map');
    expect(findView(view.root, n => n.props.role === 'dialog')).toBeUndefined();
  });
  it('closes construction cancellation confirmation when the session changes', async () => {
    mocks.builds.mockResolvedValue({ items: [{ id: 5, node_id: 1, status: 'building', owner_user_id: 1, required_seconds: 30, worked_seconds: 0, labor_budget: '0' }] });
    const session = ref(1);
    const view = mount(SimpleBuildPanel, () => ({ node: {name: 'Объект',  id: 1, status: 'constructing' }, owner: 1, session: session.value }));
    await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Отменить')!.props.onClick(); await flushView();
    session.value++; await flushView();
    expect(findView(view.root, n => n.props.role === 'dialog')).toBeUndefined();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it.each(['start', 'stop'])('reconciles an old build %s receipt with the current session', async action => {
    const project = { id: 5, node_id: 1, status: 'building', owner_user_id: 1, required_seconds: 30, worked_seconds: 1, labor_budget: '2' };
    mocks.builds.mockResolvedValue({ items: [project] });
    mocks.activeBuild.mockResolvedValue(action === 'stop' ? project : null);
    mocks.runner.pending.value = { path: 'builds/5/' + action, body: {} };
    mocks.runner.retry.mockImplementation(async () => {
      mocks.runner.pending.value = null;
      return { build: project, work: { ended_at: action === 'start' ? null : 100 } };
    });
    const view = mount(SimpleBuildPanel, () => ({ node: { name: 'Дом', id: 1, status: 'constructing' }, owner: 1, session: 1 }));
    await flushView();
    const reads = mocks.activeBuild.mock.calls.length;
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Повторить запрос'))!.props.onClick();
    await flushView();
    expect(mocks.activeBuild.mock.calls.length).toBeGreaterThan(reads);
    expect(viewText(view.root)).toContain(action === 'stop' ? 'Остановить' : 'Строить');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('rounds construction payments without changing the underlying amount', async () => {
    mocks.templates.mockResolvedValue([]);
    mocks.builds.mockResolvedValue({ items: [{ id: 5, status: 'building', owner_user_id: 1, required_seconds: 30, worked_seconds: 1, labor_budget: '6.7800' }] });
    const view = mount(SimpleBuildPanel, () => ({ node: {name: 'Объект',  id: 1, status: 'constructing', owner_user_id: 1 }, owner: 1, session: 1 }));
    await flushView();
    expect(viewText(view.root)).toContain('6.8');
    expect(viewText(view.root)).not.toContain('6.7800');
  });
  it('places the campsite reactively and keeps the current map open', async () => {
    mocks.startState.mockResolvedValue(null);
    mocks.runner.submit.mockResolvedValue({ node: {name: 'Объект',  id: 23 } });
    const view = mount(WorldStartPanel, () => ({ node: { ...node, type: 'SETTLEMENT' }, owner: 1, session: 1, writable: true }));
    await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Начать здесь'))!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('start', { city_id: 1 });
    expect(mocks.push).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain('Стоянка размещена. Карта обновлена.');
  });
});
function storage(id: number): StorageView {
  return { storage: { id, kind: 'backpack', name: `Хранилище ${id}`, capacity: 3, revision: 1, node_id: 1, container_inventory_id: null }, items: id === 1 ? [{ id: 10, item_id: 2, name: 'Доска', icon: 'cube', quantity: 5, position: 1, revision: 1, instances: [], inner_storage_id: null }] : [], slots: [], container: null, location: null, total: id === 1 ? 1 : 0, pageSize: 100, pageCount: id === 1 ? 1 : 0, currentPage: 1, server_time: 1, writable: true };
}
async function mountStorage() {
  mocks.storageList.mockResolvedValue([storage(1).storage, storage(2).storage]);
  mocks.storage.mockImplementation(async id => storage(id));
  mocks.transfer.mockResolvedValue(quote);
  const session = ref(1), writable = ref(true);
  const view = mount(WorldStoragePanel, () => ({ nodeId: 1, storageId: 1, session: session.value, writable: writable.value, command: mocks.runner }));
  await flushView();
  const cell = (id: number, position: number) => findView(view.root, node => node.props['data-storage'] === id && node.props['data-position'] === position)!;
  return { ...view, session, writable, cell };
}
describe('direct storage controls', () => {
  it('opens warehouse stock slots beside a full backpack and moves overflow items in both directions', async () => {
    const backpack = storage(1), stock = storage(2), placement = storage(3);
    backpack.storage.node_id = null; backpack.storage.capacity = 1;
    backpack.items.push({ ...backpack.items[0], id: 11, item_id: 4, name: 'Камень', position: 2, quantity: 7 });
    stock.storage = { ...stock.storage, kind: 'stockpile', name: 'Хозсклад · Склад', capacity: 50 };
    placement.storage.kind = 'placement';
    mocks.storageList.mockResolvedValue([placement.storage, backpack.storage, stock.storage]);
    mocks.storage.mockImplementation(async id => structuredClone(id === 1 ? backpack : stock));
    mocks.transfer.mockResolvedValue(quote);
    mocks.runner.submit.mockImplementation(async () => {
      if (backpack.items.some(row => row.id === 11)) {
        stock.items = [{ ...backpack.items.pop()!, position: 1 }];
      } else {
        // Once space is available, the same item can be taken back.
        backpack.items = [{ ...stock.items.pop()!, position: 1 }];
      }
    });
    const changed = vi.fn();
    const view = mount(WorldStoragePanel, () => ({ nodeId: 1, session: 1, writable: true, command: mocks.runner, onChanged: changed }));
    await flushView();
    const cell = (id: number, position: number) => findView(view.root, n => n.props['data-storage'] === id && n.props['data-position'] === position)!;
    const leftPane = findView(view.root, n => n.props['aria-label'] === 'Левое хранилище')!;
    expect(viewText(findView(leftPane, n => n.tag === 'h3')!)).toContain('Хозсклад · Склад');
    expect(mocks.storage).not.toHaveBeenCalledWith(3);
    expect(cell(2, 50)).toBeDefined();
    cell(1, 2).props.onClick(); await flushView(); cell(2, 1).props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenLastCalledWith('/storage/transfer', { inventory_id: 11, source_storage_id: 1, destination_storage_id: 2, position: 1, quantity: 7, instance_id: null }, quote);
    expect(viewText(cell(2, 1))).toContain('Камень');
    expect(cell(1, 2)).toBeUndefined();
    expect(changed).toHaveBeenCalledTimes(1);
    backpack.items = []; await flushView();
    // Refresh the view after the remaining stack is consumed elsewhere.
    view.app.unmount();
    const second = mount(WorldStoragePanel, () => ({ nodeId: 1, session: 1, writable: true, command: mocks.runner })); await flushView();
    findView(second.root, n => n.props['data-storage'] === 2 && n.props['data-position'] === 1)!.props.onClick(); await flushView();
    findView(second.root, n => n.props['data-storage'] === 1 && n.props['data-position'] === 1)!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenLastCalledWith('/storage/transfer', { inventory_id: 11, source_storage_id: 2, destination_storage_id: 1, position: 1, quantity: 7, instance_id: null }, quote);
  });
  it('loads the object tree only on demand, reuses it and clears it when the session changes', async () => {
    const view = await mountStorage();
    const bed = {...storage(3).storage, kind: 'placement', name: 'Грядка · Размещение', node_id: 3};
    mocks.storageList.mockResolvedValue([storage(1).storage, storage(2).storage, bed]);
    mocks.navigation.mockResolvedValue([{...node, id: 8, label: 'Мир Аблаки'}, {...node, id: 3, label: 'Грядка'}]);
    view.session.value++; await flushView();
    expect(mocks.navigation).not.toHaveBeenCalled();
    const trigger = () => findView(view.root, n => n.tag === 'button' && viewText(n) === 'Грядка')!.parent!;
    trigger().props.onFocusin(); await flushView();
    trigger().props.onFocusin(); await flushView();
    expect(mocks.navigation).toHaveBeenCalledTimes(1);
    expect(mocks.navigation).toHaveBeenCalledWith(3);
    expect(viewText(view.root)).toContain('Мир Аблаки');
    view.session.value++; await flushView(); trigger().props.onFocusin(); await flushView();
    expect(mocks.navigation).toHaveBeenCalledTimes(2);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('switches storage buttons without opening the same storage on both sides or while a command is pending', async () => {
    const view = await mountStorage();
    mocks.storageList.mockResolvedValue([storage(1).storage, storage(2).storage, storage(3).storage]);
    view.session.value++; await flushView();
    const picker = (id: number) => findView(findView(view.root, node => node.props['aria-label'] === 'Выбор правого хранилища')!, node => node.tag === 'button' && viewText(node) === `Хранилище ${id}`)!;
    expect(picker(1).props.disabled).toBe(true);
    picker(1).props.onClick(); await flushView();
    expect(picker(2).props['aria-pressed']).toBe(true);
    mocks.runner.pending.value = { path: '/storage/transfer' };
    picker(3).props.onClick(); await flushView();
    expect(picker(2).props['aria-pressed']).toBe(true);
    mocks.runner.pending.value = null;
    picker(3).props.onClick(); await flushView();
    expect(picker(3).props['aria-pressed']).toBe(true);
    expect(view.cell(3, 1)).toBeDefined();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('shows item controls at the selected cell and clears selection through the close icon without transferring', async () => {
    const view = await mountStorage();
    expect(findView(view.root, node => node.props['aria-label'] === 'Выбранный предмет')).toBeUndefined();
    view.cell(1, 1).props.onClick(); await flushView();
    const controls = findView(view.root, node => node.props['aria-label'] === 'Выбранный предмет')!;
    expect(findView(controls, node => node.tag === 'input' && node.props['aria-label'] === 'Количество предметов')).toBeDefined();
    expect(findView(controls, node => node.tag === 'label')).toBeUndefined();
    findView(controls, node => node.tag === 'button' && node.props['aria-label'] === 'Снять выбор')!.props.onClick(); await flushView();
    expect(view.cell(1, 1).props['aria-pressed']).toBe(false);
    expect(findView(view.root, node => node.props['aria-label'] === 'Выбранный предмет')).toBeUndefined();
    expect(mocks.transfer).not.toHaveBeenCalled();
  });
  it('moves cells before the request finishes and restores them on a rejected preview', async () => {
    const view = await mountStorage(), request = deferred<typeof quote>();
    mocks.transfer.mockReturnValue(request.promise);
    const firstCell = view.cell(1, 1);
    firstCell.props.onClick(); await flushView(); view.cell(2, 2).props.onClick(); await flushView();
    expect(viewText(view.cell(1, 1))).not.toContain('Доска');
    expect(viewText(view.cell(2, 2))).toContain('Доска');
    expect(view.cell(1, 1)).toBe(firstCell);
    // A definite refusal rolls back without remounting the grid.
    mocks.runner.submit.mockImplementation(async () => { mocks.runner.error.value = 'Отказ сервера'; });
    request.resolve(quote); await flushView();
    expect(viewText(view.cell(1, 1))).toContain('Доска');
    expect(viewText(view.cell(2, 2))).not.toContain('Доска');
    expect(view.cell(1, 1)).toBe(firstCell);
  });
  it('transfers by selecting an item and its cell, blocks repeated clicks during the quote', async () => {
    const view = await mountStorage(), pending = deferred<typeof quote>(); mocks.transfer.mockReturnValue(pending.promise);
    view.cell(1, 1).props.onClick(); await flushView();
    view.cell(2, 2).props.onClick(); view.cell(2, 2).props.onClick(); await flushView();
    expect(mocks.transfer).toHaveBeenCalledTimes(1);
    expect(mocks.transfer).toHaveBeenCalledWith({ inventory_id: 10, source_storage_id: 1, destination_storage_id: 2, position: 2, quantity: 5, instance_id: null });
    pending.resolve(quote); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
    expect(mocks.runner.submit.mock.calls[0][0]).toBe('/storage/transfer');
  });
  it('drops onto the highlighted cell and ignores the synthetic click after dragging', async () => {
    const view = await mountStorage(), source = view.cell(1, 1);
    vi.stubGlobal('document', { elementFromPoint: () => ({ closest: () => ({ dataset: { storage: '2', position: '3', drop: 'true' } }) }) });
    const event = (x: number) => ({ button: 0, pointerId: 1, clientX: x, clientY: 0, currentTarget: source });
    source.props.onPointerdown(event(0)); source.props.onPointermove(event(20)); await flushView();
    source.props.onPointerup(event(20)); source.props.onClick(); await flushView();
    expect(mocks.transfer).toHaveBeenCalledTimes(1);
    expect(mocks.transfer.mock.calls[0][0].position).toBe(3);
    expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
  });
  it('never submits an old transfer after switching sessions or disabling writes', async () => {
    for (const change of ['session', 'writable'] as const) {
      const view = await mountStorage(), pending = deferred<typeof quote>(); mocks.transfer.mockReturnValue(pending.promise);
      view.cell(1, 1).props.onClick(); await flushView(); view.cell(2, 1).props.onClick(); await flushView();
      if (change === 'session') view.session.value++; else view.writable.value = false;
      await flushView(); pending.resolve(quote); await flushView();
      expect(mocks.runner.submit).not.toHaveBeenCalled(); view.app.unmount();
    }
  });
  it('retains selection and shows an error when a transfer preview fails', async () => {
    const view = await mountStorage(); mocks.transfer.mockRejectedValue(new Error('offline'));
    view.cell(1, 1).props.onClick(); await flushView(); view.cell(2, 2).props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Ошибка запроса');
    expect(view.cell(1, 1).props['aria-pressed']).toBe(true);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
});
describe('one-click crafting', () => {
  it('filters the recipe grid by trade and keeps the selected workshop, query and fragment without crafting', async () => {
    vi.useFakeTimers();
    Object.assign(mocks.route, {path: '/world/workspace/recipes', params: {}, query: {node: '42'}, hash: '#tools'});
    mocks.workspace.mockImplementation(async (_node: number, selected = 2) => ({
      ...workspace(42), recipe_id: selected, recipes: [
        {...workspace().recipes[0], category: 'Деревообработка'},
        {...workspace().recipes[0], id: 3, name: 'Верёвка', category: 'Ткачество'},
      ],
    }));
    const view = mount(WorldWorkspace, () => ({contextNodeId: 42, embedded: true, demoLayout: 1, tradeGrid: true}));
    await flushView();
    const trades = findView(view.root, n => n.props['aria-label'] === 'Ремёсла')!;
    const grid = findView(view.root, n => n.props['aria-label'] === 'Рецепты объекта')!;
    const button = (parent: typeof grid, name: string) => findView(parent, n => n.tag === 'button' && viewText(n).includes(name));
    expect(button(grid, 'Доска')).toBeDefined();
    button(trades, 'Ткачество')!.props.onClick(); await flushView();
    expect(button(grid, 'Доска')).toBeUndefined();
    button(grid, 'Верёвка')!.props.onClick(); await flushView();
    expect(mocks.push).toHaveBeenLastCalledWith({path: '/world/workspace/recipes', query: {node: '42', recipe_id: '3'}, hash: '#tools'});
    expect(mocks.workspace).toHaveBeenLastCalledWith(42, 3);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('opens a recipe link, publishes selection in the URL and follows back navigation without crafting', async () => {
    mocks.route.query = { recipe_id: '3', view: 'craft' };
    mocks.workspace.mockImplementation(async (_node: number, selected = 2) => ({ ...workspace(), recipe_id: selected, recipes: [
      ...workspace().recipes,
      { id: 3, name: 'Кирка', quantity: 1, available: false, locked_reasons: ['Нужна станция'], availability_reasons: [], materials: [{ item_id: 1, name: 'Железный слиток', quantity: 3, have: 1, available: false, recipe_id: 2 }] },
    ] }));
    const view = mount(WorldWorkspace); await flushView();
    expect(mocks.workspace).toHaveBeenLastCalledWith(1, 3);
    expect(viewText(view.root)).toContain('Железный слиток × 3');
    const ingredient = findView(view.root, n => n.tag === 'a' && viewText(n) === 'Изготовить')!;
    expect(ingredient.props.to.query).toEqual({ recipe_id: '2', view: 'craft' });
    const board = findView(view.root, n => n.tag === 'button' && viewText(n).includes('Доска'))!;
    board.props.onClick(); await flushView();
    expect(mocks.push).toHaveBeenCalledWith({ path: '/world/workspace/1', query: { recipe_id: '2', view: 'craft' }, hash: undefined });
    expect(mocks.workspace).toHaveBeenLastCalledWith(1, 2);
    mocks.route.query = { recipe_id: '3', view: 'craft' }; await flushView();
    expect(mocks.workspace).toHaveBeenLastCalledWith(1, 3);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  function workspace(id = 1) { return { node_id: id, name: 'Усадьба', writable: true, server_time: 1, recipe_id: 2, recipes: [{ id: 2, name: 'Доска', icon: 'cube', quantity: 2, available: true, locked_reasons: [], availability_reasons: [] }], equipment: [], storages: [{ ...storage(1).storage, output_allowed: true }] }; }
  const terms = { price: '5.0000', experience: 10, reasons: [], materials: [{ item_id: 1, name: 'Бревно', have: 10, quantity: 2, available: true }], equipment: [], output: { item_id: 2, name: 'Доска', quantity: 2, storage_id: 1, fits: true } };
  async function setup() {
    vi.useFakeTimers(); mocks.workspace.mockResolvedValue(workspace()); mocks.preview.mockResolvedValue({ quote, terms });
    const view = mount(WorldWorkspace); await flushView(); await vi.advanceTimersByTimeAsync(600); await flushView();
    const button = () => findView(view.root, node => node.tag === 'button' && viewText(node).trim().startsWith('Изготовить'))!;
    return { ...view, button };
  }
  it('keeps recipe browsing available after a failed world action and recovers from an expired request', async () => {
    vi.useFakeTimers();
    const previous = { path: '/nodes/33/map-explore', body: { request_key: 'same-request', cells: [{ x: 1, y: 0 }] } };
    mocks.runner.pending.value = previous;
    mocks.workspace.mockImplementation(async (_node: number, selected = 2) => ({ ...workspace(), recipe_id: selected, recipes: [...workspace().recipes, { ...workspace().recipes[0], id: 3, name: 'Палка' }] }));
    mocks.preview.mockResolvedValue({ quote, terms });
    const view = mount(WorldWorkspace); await flushView(); await vi.advanceTimersByTimeAsync(600); await flushView();
    const tile = findView(view.root, n => n.tag === 'button' && viewText(n).includes('Палка'))!;
    expect(tile.props.disabled).toBeFalsy(); tile.props.onClick(); await flushView();
    expect(mocks.workspace).toHaveBeenLastCalledWith(1, 3);
    expect(mocks.runner.pending.value).toEqual(previous);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain('Предыдущее действие не подтверждено');
    const recovery = findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Проверить предыдущее действие')!;
    expect(recovery.props.disabled).toBeFalsy();
    mocks.runner.retry.mockImplementation(async () => { mocks.runner.pending.value = null; mocks.runner.error.value = 'Срок расчёта истёк.'; });
    await recovery.props.onClick(); await flushView(); await vi.advanceTimersByTimeAsync(600); await flushView();
    expect(mocks.runner.retry).toHaveBeenCalledTimes(1);
    expect(mocks.preview).toHaveBeenLastCalledWith(expect.objectContaining({ recipe_id: 3 }));
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).startsWith('Изготовить'))!.props.disabled).toBeFalsy();
  });
  it('does not report a recovered map operation as a completed craft', async () => {
    const view = await setup();
    mocks.runner.completed({ changed_node_ids: [33] }); await flushView();
    expect(viewText(view.root)).toContain('Предыдущее действие подтверждено');
    expect(viewText(view.root)).not.toContain('Изготовление завершено');
  });
  it('calculates on selection and crafts once with the visible price', async () => {
    const view = await setup(); expect(viewText(view.button())).toContain('5');
    const pending = deferred<any>(); mocks.preview.mockReturnValue(pending.promise);
    view.button().props.onClick(); view.button().props.onClick(); await flushView();
    expect(mocks.preview).toHaveBeenCalledTimes(2); pending.resolve({ quote, terms }); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
    expect(mocks.runner.submit.mock.calls[0][1]).toMatchObject({ recipe_id: 2, quantity: 1, output_storage_id: 1 });
  });
  it('shows a changed price without charging it silently', async () => {
    const view = await setup(); mocks.preview.mockResolvedValue({ quote, terms: { ...terms, price: '7.0000' } });
    view.button().props.onClick(); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled(); expect(viewText(view.root)).toContain('Условия изготовления изменились');
    expect(findView(view.button(), n => n.props['aria-label'] === '7 кредитов')).toBeDefined();
  });
  it('cancels an old automatic preview when navigating to another workshop', async () => {
    const view = await setup(), pending = deferred<any>(); mocks.preview.mockReturnValueOnce(pending.promise);
    view.button().props.onClick(); await flushView(); mocks.route.params.id = '3'; await flushView();
    pending.resolve({ quote, terms }); await flushView(); expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('sends only the final quantity after repeated edits within the debounce period', async () => {
    const view = await setup(); mocks.preview.mockClear();
    const quantityInput = () => findView(view.root, element => element.tag === 'input' && element.props.max === 100)!;
    for (const value of [2, 3, 4, 5]) {
      quantityInput().props['onUpdate:value'](value); await flushView();
      await vi.advanceTimersByTimeAsync(250);
      expect(mocks.preview).not.toHaveBeenCalled();
    }
    await vi.advanceTimersByTimeAsync(350); await flushView();
    expect(mocks.preview).toHaveBeenCalledTimes(1);
    expect(mocks.preview.mock.calls[0][0].quantity).toBe(5);
  });
  it('cancels a scheduled quantity calculation when the workshop closes', async () => {
    const view = await setup(); mocks.preview.mockClear();
    findView(view.root, element => element.tag === 'input' && element.props.max === 100)!.props['onUpdate:value'](3);
    view.app.unmount(); await vi.advanceTimersByTimeAsync(1000);
    expect(mocks.preview).not.toHaveBeenCalled();
  });
  it('updates quantities immediately, keeps the controls mounted and rejects late quotes', async () => {
    const view = await setup(), first = deferred<any>(), latest = deferred<any>();
    const material = findView(view.root, n => n.props.class === 'material-tiles')!;
    const button = view.button();
    const input = () => findView(view.root, n => n.tag === 'input' && n.props.max === 100)!;
    mocks.preview.mockReturnValueOnce(first.promise).mockReturnValueOnce(latest.promise);
    input().props['onUpdate:value'](3); await flushView();
    expect(viewText(material)).toContain('10 / 6'); expect(viewText(button)).toContain('15');
    expect(button.props.disabled).toBe(true); expect(button.props.loading).toBe(true);
    expect(viewText(material)).not.toContain('В наличии');
    await vi.advanceTimersByTimeAsync(600);
    input().props['onUpdate:value'](6); await flushView();
    expect(viewText(material)).toContain('10 / 12');
    expect(findView(material, n => String(n.props.class).includes('missing'))).toBeDefined();
    await vi.advanceTimersByTimeAsync(600);
    latest.resolve({ quote, terms: { ...terms, price: '30.0000', materials: [{ ...terms.materials[0], quantity: 12, available: false }], output: { ...terms.output, quantity: 12 }, reasons: ['Не хватает бревна'] } }); await flushView();
    first.resolve({ quote, terms: { ...terms, price: '15.0000' } }); await flushView();
    expect(view.button()).toBe(button); expect(findView(view.root, n => n.props.class === 'material-tiles')).toBe(material);
    expect(viewText(button)).toContain('30'); expect(button.props.loading).toBe(false); expect(button.props.disabled).toBe(true);
    expect(viewText(view.root)).toContain('Не хватает бревна'); expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('hides payment choices for a free recipe', async () => {
    const view = await setup();
    mocks.preview.mockResolvedValue({ quote, terms: { ...terms, price: '0.0000' } });
    findView(view.root, n => n.tag === 'input' && n.props.max === 100)!.props['onUpdate:value'](2);
    await vi.advanceTimersByTimeAsync(600); await flushView();
    expect(findView(view.root, n => n.tag === 'fieldset' && String(n.props.class).includes('world-payment-sources'))).toBeUndefined();
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Изготовить')).toBeDefined();
  });
  it('keeps the accepted output and expense under the button after the next calculation', async () => {
    const view = await setup();
    mocks.runner.completed({ craft_result: { output: { item_id: 2, name: 'Доска', quantity: 4 }, materials: [{ item_id: 1, name: 'Бревно', quantity: 2 }], price: '5.0000', experience: 10 } });
    await flushView(); await vi.advanceTimersByTimeAsync(600); await flushView();
    const result = () => findView(view.root, n => n.props.class === 'craft-result')!;
    expect(viewText(result())).toContain('Получено: Доска × 4');
    expect(viewText(result())).toContain('Затрачено: Бревно × 2');
    expect(findView(result(), n => n.props['aria-label'] === '5 кредитов')).toBeDefined();
    findView(view.root, n => n.tag === 'input' && n.props.max === 100)!.props['onUpdate:value'](2);
    await vi.advanceTimersByTimeAsync(600); await flushView();
    expect(viewText(result())).toContain('Получено: Доска × 4');
  });
  it('blocks four batches with two remaining even if preview has not returned', async () => {
    const view = await setup();
    mocks.workspace.mockResolvedValue({ ...workspace(), quota: { kind: 'crafting_hourly', maximum: 30, remaining: 2, restoresAt: 61, grossRemaining: null } });
    mocks.route.params.id = '3'; await flushView(); await vi.advanceTimersByTimeAsync(600); await flushView();
    mocks.preview.mockReturnValue(deferred<any>().promise);
    findView(view.root, n => n.tag === 'input' && n.props.max === 100)!.props['onUpdate:value'](4); await flushView();
    expect(viewText(view.root)).toContain('Нужно 4, осталось 2. Уменьшите количество.');
    expect(view.button().props.disabled).toBe(true);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
});
describe('map controls', () => {
  it('announces enrollment and hides the enrollment button even if the command clears selection', async () => {
    const selection = ref([{ x: 2, y: 0 }]);
    const profession = { id: 5, enrolled: false, level: 1, xp: 0, next: { level: 2, available: false, required_xp: 100 } };
    mocks.explorer.mockResolvedValueOnce(profession).mockResolvedValue({ ...profession, enrolled: true });
    mocks.runner.submit.mockImplementation(async () => { selection.value = []; return { changed_node_ids: [1] }; });
    const view = mount(WorldMap, () => ({ node, session: 1, writable: true, command: mocks.runner, selection: selection.value, map: { node_id: 1, items: [], cells: [], can_expand: true, exploration: { allowed: true, level: 0, elixir_quantity: 0 } } }));
    await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Открыть профессию'))!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledExactlyOnceWith('/professions/5/enroll', {}, quote);
    expect(viewText(findView(view.root, n => n.props.role === 'status')!)).toContain('Профессия «Исследователь» открыта');
    selection.value = [{ x: 2, y: 0 }]; await flushView();
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).includes('Открыть профессию'))).toBeUndefined();
    expect(viewText(view.root)).toContain('Профессия уже открыта');
  });
  it('ignores profession data from a previous session even on the same map', async () => {
    const session = ref(1), selection = ref([{ x: 1, y: 0 }]), old = deferred<any>();
    mocks.explorer.mockReturnValueOnce(old.promise);
    const view = mount(WorldMap, () => ({ node, session: session.value, selection: selection.value, writable: true, command: mocks.runner, map: { node_id: 1, items: [], cells: [], can_expand: true, exploration: { allowed: true, level: 0, elixir_quantity: 0 } } }));
    await flushView(); session.value = 2; await flushView(); selection.value = [{ x: 2, y: 0 }]; await flushView();
    old.resolve({ id: 5, enrolled: false, level: 1, xp: 0, next: null }); await flushView();
    expect(mocks.explorer).toHaveBeenCalledTimes(2);
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).includes('Открыть профессию'))).toBeUndefined();
  });
  it('makes even an empty object counter a button for opening the list', () => {
    const show = vi.fn();
    const view = mount(WorldPresenceBadge, () => ({ count: 0, onClick: show }));
    const button = findView(view.root, n => n.tag === 'button' && n.props['aria-haspopup'] === 'dialog')!;
    expect(viewText(button)).toContain('0');
    button.props.onClick();
    expect(show).toHaveBeenCalledOnce();
  });
  it('hides an empty live count independently of the character marker and never opens a map dialog', async () => {
    const child = { ...node, id: 2, label: 'Лес', presence_count: 7, is_here: true };
    const presence = reactive<Record<number, number>>({});
    const locationId = ref<number | null>();
    const view = mount(WorldMap, () => ({ node, map: { node_id: 1, items: [child], cells: [], can_expand: false },
      presence, locationId: locationId.value, writable: false, command: mocks.runner }));
    await flushView();
    expect(findView(view.root, n => n.tag === 'g' && n.props['aria-haspopup'] === 'dialog')).toBeUndefined();
    const tile = findView(view.root, n => n.tag === 'g' && n.props.role === 'button' && n.props['aria-label']?.includes('Лес'))!;
    const overlay = () => findView(view.root, n => n.props.class === 'overlay' && n.props.transform === tile.props.transform)!;
    const counter = () => findView(overlay(), n => n.props.class === 'population');
    const here = () => findView(overlay(), n => n.props.class === 'here');
    expect(counter()!.props.onClick).toBeUndefined();
    expect(counter()!.props.tabindex).toBeUndefined();
    expect(viewText(counter()!).trim()).toBe('7');
    expect(here()).toBeDefined();
    presence[child.id] = 0;
    await flushView();
    expect(counter()).toBeUndefined();
    expect(tile.props['aria-label']).not.toContain('Персонажей');
    expect(here()).toBeDefined();
    presence[child.id] = 3;
    locationId.value = null;
    await flushView();
    expect(viewText(counter()!).trim()).toBe('3');
    expect(here()).toBeUndefined();
    locationId.value = child.id;
    await flushView();
    expect(here()).toBeDefined();
  });
  it('shows the campsite, lodging, construction and placed item without a zero badge', async () => {
    const camp = { ...node, id: 2, status: 'constructing', details: { is_lodging: true }, presence_count: 0 };
    const map = { node_id: 1, items: [camp], can_expand: false, cells: [{ x: 1, y: 0, state: 'open' }],
      equipment_cells: [{ x: 1, y: 0, name: 'Фонарь', icon: 'lightbulb' }] };
    const { root } = mount(WorldMap, () => ({ node: { ...node, type: 'SETTLEMENT' }, map, writable: false, command: mocks.runner }));
    await flushView();
    for (const label of ['Ваша стоянка', 'Ваш ночлег', 'Строится', 'Фонарь']) {
      expect(findView(root, n => n.props['aria-label'] === label)).toBeDefined();
    }
    expect(findView(root, n => n.props.class === 'population')).toBeUndefined();
    expect(findView(root, n => n.props.class === 'map-free')).toBeUndefined();
  });
  it('keeps the camera still on selection and centres only on request', async () => {
    const selection = ref<{ x: number; y: number }[]>([]);
    const child = { ...node, id: 2, coordinates: { x: 1, y: 0 } };
    const map = { node_id: 1, items: [child], cells: [], bounds: { x: -5, y: -5, width: 11, height: 11 }, can_expand: true };
    const view = mount(WorldMap, () => ({ node, map, writable: false, command: mocks.runner, selection: selection.value,
      'onUpdate:selection': (value: typeof selection.value) => { selection.value = value; } }));
    await flushView();
    const camera = () => [
      findView(view.root, n => n.props.class === 'map-plane')!.style.transform,
      findView(view.root, n => n.props.class === 'terrain')!.props.viewBox,
    ];
    expect(viewText(view.root)).not.toContain('Выбрано · 0');
    selection.value = [{ x: 0, y: 0 }];
    await flushView();
    const center = findView(view.root, n => n.props.class === 'center')!;
    center.props.onClick();
    await flushView();
    const initial = camera();
    for (let i = 0; i < 2; i++) {
      markerEvent(view, 'onClick');
      await flushView();
      expect(selection.value).toEqual([child.coordinates]);
      expect(camera()).toEqual(initial);
    }
    center.props.onClick();
    await flushView();
    expect(camera()).not.toEqual(initial);
  });
  it('distinguishes locked beds from available beds and shows how to open them', async () => {
    const open = { ...node, id: 2, type: 'BED', label: 'Грядка 1', details: { unlocked: 1 } };
    const closed = { ...node, id: 3, type: 'BED', label: 'Грядка 2', coordinates: { x: 1, y: 0 }, details: { unlocked: 0 } };
    const view = mount(WorldMap, () => ({ node, map: { node_id: 1, items: [open, closed], cells: [], can_expand: false }, writable: true, command: mocks.runner, selection: [closed.coordinates], session: 1 }));
    await flushView();
    const objects = findView(view.root, element => element.tag === 'g' && element.props['aria-label']?.includes('Грядка 2'))!;
    expect(objects.props.class).toContain('locked');
    expect(viewText(view.root)).not.toContain('Открытие ячеек');
    expect(findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Исследование и покупка ячеек')).toBeUndefined();
  });
  it('buys only the selected nonconsecutive garden cells with one discounted command', async () => {
    const beds = Array.from({ length: 10 }, (_, i) => ({ node_id: 11 + i, ordinal: i + 1, unlocked: i === 0, price: `${i * 10}.0000` }));
    const children = beds.map((b, i) => ({ ...node, id: b.node_id, type: 'BED', details: { unlocked: b.unlocked ? 1 : 0 }, coordinates: { x: i, y: 0 } }));
    mocks.garden.mockResolvedValue({ garden: { node_id: 1, beds, unlocked: 1, available_budget: '0.0000' }, can_expand: true });
    mocks.gardenPreview.mockResolvedValue({ payment: { total: '142.5000' }, quote });
    const view = mount(WorldMap, () => ({ node: { ...node, extensions: ['garden'], details: { plot_kind: 'garden' } }, session: 1, writable: true, command: mocks.runner, map: { node_id: 1, items: children, cells: [], can_expand: false } }));
    await flushView();
    const svg = findView(view.root, n => n.props.class === 'terrain')!;
    for (const id of [12, 16, 20]) {
      svg.props.onClick({ target: { closest: () => ({ dataset: { nodeId: id, targetId: id } }) } });
      await flushView();
    }
    const buy = findView(view.root, n => n.tag === 'button' && viewText(n).includes('Купить 3'))!;
    expect(viewText(buy)).toContain('142.5'); expect(buy.props.disabled).toBe(false);
    buy.props.onClick(); await flushView();
    const input = { quantity: 3, bed_ids: [12, 16, 20], top_up: true };
    expect(mocks.gardenPreview).toHaveBeenCalledWith(1, 'expand', input);
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/1/garden-expand', input, quote);
  });
  it('ignores a garden preview after the selected cells change', async () => {
    const selection = ref([{ x: 1, y: 0 }]), response = deferred<any>();
    mocks.garden.mockResolvedValue({ garden: { beds: [{ node_id: 12, unlocked: false, price: '10.0000' }] }, can_expand: true });
    mocks.gardenPreview.mockReturnValue(response.promise);
    const child = { ...node, id: 12, type: 'BED', details: { unlocked: 0 }, coordinates: selection.value[0] };
    const view = mount(WorldMap, () => ({ node: { ...node, extensions: ['garden'], details: { plot_kind: 'garden' } }, session: 1, writable: true, command: mocks.runner, selection: selection.value, map: { node_id: 1, items: [child], cells: [], can_expand: false } }));
    await flushView(); findView(view.root, n => n.tag === 'button' && viewText(n).includes('Купить 1'))!.props.onClick();
    selection.value = []; await flushView(); response.resolve({ payment: { total: '10.0000' }, quote }); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('marks empty open cells with a symbol and keeps the coordinates and state in the hint', async () => {
    const view = mount(WorldMap, () => ({ node, session: 1, writable: true, command: mocks.runner, selection: [],
      map: { node_id: 1, items: [], cells: [{ x: 1, y: 0, state: 'open' }, { x: 0, y: 1, state: 'discovered' }], can_expand: false } }));
    await flushView();
    expect(findView(view.root, n => n.tag === 'path' && n.props.class === 'map-free')).toBeDefined();
    expect(findView(view.root, n => n.tag === 'title' && viewText(n).includes('Ячейка 1, 0 · Свободно'))).toBeDefined();
    expect(findView(view.root, n => n.tag === 'text' && viewText(n).includes('Свободно'))).toBeUndefined();
    expect(findView(view.root, n => n.tag === 'text' && viewText(n).includes('К покупке'))).toBeDefined();
  });
  it('researches a batch and requires enough elixirs for every cell above the current level', async () => {
    const elixirs = ref(1), selection = [{ x: 1, y: 1 }, { x: 2, y: 0 }, { x: -2, y: 0 }];
    mocks.mapPreview.mockResolvedValue({ ...quote, terms: { price: '0.0000', elixir_quantity: 2 } });
    const view = mount(WorldMap, () => ({ node, session: 1, writable: true, command: mocks.runner, selection, map: { node_id: 1, items: [], cells: [{x: 1, y: 0, state: 'open'}, {x: -1, y: 0, state: 'open'}], can_expand: true, exploration: { allowed: true, level: 1, elixir_quantity: elixirs.value } } }));
    await flushView(); const research = () => findView(view.root, n => n.tag === 'button' && viewText(n).includes('Исследовать 3'))!;
    expect(research().props.disabled).toBe(true); elixirs.value = 2; await flushView(); expect(research().props.disabled).toBe(false);
    research().props.onClick(); await flushView();
    expect(mocks.mapPreview).toHaveBeenCalledWith(1, 'explore', { cells: selection, top_up: false, use_elixir: true });
    expect(mocks.runner.submit).toHaveBeenCalledOnce();
  });
  it.each(['WORLD', 'REGION', 'SETTLEMENT', 'BUILDING', 'ROOM', 'PLOT', 'BED', 'CHEST', 'PLACE'] as const)('uses common research controls for $0 objects, including a built garden', async type => {
    const selection = [{ x: 1, y: 0 }];
    mocks.mapPreview.mockResolvedValue({ ...quote, terms: { price: '0.0000' } });
    const view = mount(WorldMap, () => ({ node: { ...node, type, details: type === 'PLOT' ? { plot_kind: 'garden' } : {} }, session: 1, writable: true, command: mocks.runner, selection,
      map: { node_id: 1, items: [], cells: [], can_expand: true, exploration: { allowed: true, level: 3, elixir_quantity: 0 } } }));
    await flushView();
    expect(mocks.garden).not.toHaveBeenCalled();
    const button = findView(view.root, n => n.tag === 'button' && viewText(n).includes('Исследовать 1'))!;
    expect(button.props.disabled).toBe(false); button.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/1/map-explore', { cells: selection, top_up: false, use_elixir: false }, expect.any(Object));
  });
  it.each([{ level: 0, elixirs: 1, useElixir: true }, { level: 3, elixirs: 1, useElixir: false }])('automatically chooses the exploration resource: $level / $elixirs', async ({ level, elixirs, useElixir }) => {
    const selection = ref([{ x: 2, y: 0 }]);
    const preview = { ...quote, terms: { price: '0.0000', use_elixir: useElixir } };
    mocks.mapPreview.mockResolvedValue(preview);
    const view = mount(WorldMap, () => ({ node, session: 1, writable: true, command: mocks.runner, selection: selection.value, map: {
      node_id: 1, items: [], cells: [{x: 1, y: 0, state: 'open'}], can_expand: true, bounds: { x: -2, y: -2, width: 5, height: 5 }, exploration: { allowed: true, level, elixir_quantity: elixirs, max_level_per_node: 3, reason: '' },
    } }));
    await flushView();
    const button = findView(view.root, element => element.tag === 'button' && viewText(element).includes('Исследовать 1'))!;
    expect(button.props.disabled).toBe(false);
    button.props.onClick(); await flushView();
    const input = { cells: [{ x: 2, y: 0 }], top_up: false, use_elixir: useElixir };
    expect(mocks.mapPreview).toHaveBeenCalledWith(1, 'explore', input);
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/1/map-explore', input, preview);
  });
  it('keeps exploration unavailable without the required level or an elixir', async () => {
    const view = mount(WorldMap, () => ({ node, writable: true, command: mocks.runner, selection: [{ x: 2, y: 0 }], map: {
      node_id: 1, items: [], cells: [], can_expand: true, exploration: { allowed: true, level: 1, elixir_quantity: 0, max_level_per_node: 3, reason: '' },
    } }));
    await flushView();
    const button = findView(view.root, element => element.tag === 'button' && viewText(element).includes('Исследовать 1'))!;
    expect(button.props.disabled).toBe(true);
    button.props.onClick(); await flushView();
    expect(mocks.mapPreview).not.toHaveBeenCalled();
  });
  it('selects only unoccupied cells of the same state and suppresses its final click', async () => {
    const selection = ref<any[]>([]);
    const cells = [{ x: 0, y: 0, state: 'discovered' }, { x: 1, y: 0, state: 'discovered' }, { x: 0, y: 1, state: 'open' }];
    const view = mount(WorldMap, () => ({ node, writable: true, command: mocks.runner, selection: selection.value, 'onUpdate:selection': (value: any) => { selection.value = value; }, map: { node_id: 1, items: [{ ...node, id: 2, coordinates: { x: 0, y: 1 } }], can_expand: true, bounds: { x: 0, y: 0, width: 2, height: 2 }, cells } }));
    await flushView();
    const pane = findView(view.root, n => n.props.class?.includes('pan-map'))!;
    // Drag from (0,0) to (1,1), relative to the object at (0,1).
    const event = (clientX: number) => ({ button: 0, pointerId: 1, clientX, clientY: 280, isPrimary: true, shiftKey: true, target: pane });
    pane.props.onPointerdown(event(174));
    pane.props.onPointermove(event(406));
    pane.props.onPointerup({ ...event(406), type: 'pointerup' });
    const stop = vi.fn();
    pane.props.onClickCapture({ detail: 1, preventDefault: vi.fn(), stopPropagation: stop });
    expect(stop).toHaveBeenCalledOnce();
    await flushView();
    expect(selection.value).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    boardKey(view, 'Escape'); await flushView(); expect(selection.value).toEqual([]);
  });
  it('allows selection in read-only mode and never buys at a changed price', async () => {
    const writable = ref(false), selection = ref([{ x: 0, y: 0 }]);
    const view = mount(WorldMap, () => ({ node, writable: writable.value, command: mocks.runner, selection: selection.value, 'onUpdate:selection': (value: any) => { selection.value = value; }, map: { node_id: 1, items: [], can_expand: true, bounds: { x: 0, y: 0, width: 2, height: 1 }, cells: [{ x: 0, y: 0, state: 'discovered' }, { x: 1, y: 0, state: 'discovered' }], pricing: { paid_cells: 0, base_price: '10.0000', next_price: '10.0000', bulk_minimum: 3, discount_bps: 500, max_quantity: 100, currency: 'Cr' } } }));
    await flushView();
    boardKey(view, 'ArrowRight'); await flushView(); expect(selection.value).toEqual([{ x: 1, y: 0 }]);
    writable.value = true; await flushView(); mocks.mapPreview.mockResolvedValue({ ...quote, terms: { price: '11.0000' } });
    const buy = findView(view.root, node => node.tag === 'button' && viewText(node).includes('Купить 1'))!;
    buy.props.onClick(); await flushView(); expect(mocks.runner.submit).not.toHaveBeenCalled(); expect(viewText(view.root)).toContain('Цена изменилась');
  });
});
describe('interactive world map', () => {
  const bounds = { x: -1, y: -1, width: 3, height: 3 };
  function taps(root: MapView['root']) {
    const { grid } = buildMapScene([], [], bounds);
    vi.stubGlobal('DOMPoint', class {
      constructor(public x: number, public y: number) {}
      matrixTransform() { return this; }
    });
    return async (x: number, y: number, ctrlKey = false) => {
      const centre = plotCenter(grid, { x, y });
      const svg = findView(root, n => n.props.class === 'terrain')!;
      svg.props.onClick({ clientX: centre.x, clientY: centre.y, ctrlKey,
        target: { closest: () => null }, currentTarget: { getScreenCTM: () => ({ inverse: () => ({}) }) } });
      await flushView();
    };
  }
  it.each(['build', 'items'])('switches plot type in one tap and keeps a single target for %s', async mode => {
    const selection = ref<{ x: number; y: number }[]>([]);
    const current = ref('map');
    const map = { node_id: 1, items: [], cells: [{ x: 0, y: 1, state: 'discovered' },
      { x: 0, y: 0, state: 'open' }, { x: 1, y: 0, state: 'open' }], can_expand: true, bounds };
    const { root } = mount(WorldMap, () => ({ node, map, writable: true, command: mocks.runner, mode: current.value,
      selection: selection.value, 'onUpdate:selection': (value: typeof selection.value) => { selection.value = value; } }));
    await flushView();
    const tap = taps(root);
    await tap(-1, 0); await tap(1, 1);
    expect(selection.value).toHaveLength(2);
    await tap(0, 1);
    expect(selection.value).toEqual([{ x: 0, y: 1 }]);
    await tap(0, 1);
    expect(selection.value).toEqual([]);
    expect(findView(root, n => n.props.class === 'checks')).toBeUndefined();
    await tap(0, 0); await tap(1, 0);
    expect(selection.value).toHaveLength(2);
    current.value = mode;
    await flushView();
    expect(selection.value).toEqual([{ x: 1, y: 0 }]);
    await tap(0, 0); await tap(1, 0);
    expect(selection.value).toEqual([{ x: 1, y: 0 }]);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it.each([true, false])('uses the world commands for a group on the same board (owner %s)', async owned => {
    const selection = ref<{ x: number; y: number }[]>([]);
    const cells = ref<{ x: number; y: number; state: 'discovered' | 'open' }[]>([]);
    const root = mount(WorldMap, () => ({
      node: { ...node, owned_by_me: owned }, session: 1, writable: true, command: mocks.runner,
      selection: selection.value, 'onUpdate:selection': (value: typeof selection.value) => { selection.value = value; },
      map: { node_id: 1, items: [], cells: cells.value, can_expand: true, bounds,
        equipment_cells: [{ x: 1, y: 1 }], exploration: { allowed: true, level: 1, elixir_quantity: 0, max_level_per_node: 3, reason: '' },
        pricing: { paid_cells: 0, base_price: '10.0000', next_price: '10.0000', curve: 'rings', bulk_minimum: 3, discount_bps: 500, max_quantity: 100, currency: 'Cr' } },
    })).root;
    await flushView();
    const button = (text: string) => findView(root, n => n.tag === 'button' && viewText(n).includes(text));
    const tap = taps(root);
    expect(button('Несколько')).toBeUndefined();
    expect(findView(root, n => n.props.class?.includes('directory'))).toBeUndefined();
    await tap(1, 0);
    await tap(1, 1, true); // Equipment cannot be added to a group.
    await tap(1, -1);
    expect(findView(root, n => n.props.class === 'checks')!.children.filter(n => n.tag === 'g')).toHaveLength(2);
    await tap(1, -1);
    expect(selection.value).toEqual([{ x: 1, y: 0 }]);
    await tap(1, -1);
    const expected = [{ x: 1, y: 0 }, { x: 1, y: -1 }];
    expect(selection.value).toEqual(expected);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    if (!owned) {
      expect(button('Исследовать 2')).toBeUndefined();
      cells.value = expected.map(p => ({ ...p, state: 'discovered' as const }));
      await flushView();
      expect(button('Купить 2')).toBeUndefined();
      return;
    }
    for (const [action, title, price] of [['explore', 'Исследовать 2', '0.0000'], ['buy', 'Купить 2', '20.0000']] as const) {
      const offer = { ...quote, terms: { price } };
      mocks.mapPreview.mockResolvedValue(offer);
      button(title)!.props.onClick();
      await flushView();
      expect(mocks.runner.submit).toHaveBeenLastCalledWith('/nodes/1/map-' + action, expect.objectContaining({ cells: expected }), offer);
      cells.value = expected.map(p => ({ ...p, state: action === 'buy' ? 'open' : 'discovered' }));
      await flushView();
    }
    expect(viewText(root)).toContain('Участки приобретены');
    expect(mocks.push).not.toHaveBeenCalled();
  });
});

describe('map control pointer events', () => {
  it.each(['explore', 'buy'] as const)('keeps %s controls outside pointer-disabled containers and submits the action', async action => {
    const source = readFileSync(new URL('../src/components/pages/world/WorldMap.vue', import.meta.url), 'utf8');
    const pointerDisabled = new Set<string>();
    for (const style of parseSfc(source).descriptor.styles) postcss.parse(style.content).walkDecls('pointer-events', declaration => {
      if (declaration.value !== 'none' || declaration.parent?.type !== 'rule') return;
      for (const selector of declaration.parent.selectors) { const match = /^\.([\w-]+)$/.exec(selector.trim()); if (match) pointerDisabled.add(match[1]); }
    });
    mocks.budget.mockResolvedValue({available: '100.0000', reserved: '0.0000'});
    mocks.mapPreview.mockResolvedValue({...quote, terms: {price: action === 'buy' ? '10.0000' : '0.0000'}});
    const selection = [{x: 1, y: 0}];
    const view = mount(WorldMap, () => ({node, session: 1, writable: true, command: mocks.runner, selection,
      map: {node_id: 1, items: [], cells: [{...selection[0], state: action === 'buy' ? 'discovered' : 'closed'}], can_expand: true,
        pricing: {paid_cells: 0, base_price: '10.0000', next_price: '10.0000', bulk_minimum: 3, discount_bps: 500, max_quantity: 100, currency: 'Cr'},
        exploration: {allowed: true, level: 3, elixir_quantity: 0}}}));
    await flushView();
    const button = findView(view.root, item => item.tag === 'button' && viewText(item).includes(action === 'buy' ? 'Купить 1' : 'Исследовать 1'))!;
    expect(button).toBeDefined(); expect(button.props.disabled).toBe(false);
    for (let parent = button; parent; parent = parent.parent!) for (const name of String(parent.props.class ?? '').split(/\s+/)) expect(pointerDisabled.has(name), `pointer-events:none on ${name}`).toBe(false);
    button.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith(`/nodes/1/map-${action}`, {cells: selection, top_up: false, use_elixir: false}, expect.any(Object));
  });
});

describe('map permissions and embedded mini-storage', () => {
  const child = (id = 2) => ({...node, id, type: 'CHEST', label: `Мини-склад ${id}`, coordinates: {x: id - 1, y: 0}, owned_by_me: false, extensions: ['harvest'], permissions: {manage: false, administer: false, storage: false}});
  const stock = (name = 'Камень') => ({owned_by_me: false, writable: true, allow_sales: true, npc_supply: true, capacity: 5, slot_limit: 100, server_time: 100,
    items: [{inventory_id: 21, position: 1, name, icon: 'cube', quantity: 15, price: '1.0000', harvested_at: 100, fresh_until: 2147483647, spoiled: false}]});
  const map = () => ({node_id: 1, items: [child(), child(3)], cells: [], can_expand: false});

  it.each(['closed', 'discovered'])('hides every map command on a foreign %s cell', async state => {
    const foreign = {...node, owned_by_me: false, permissions: {manage: false, administer: false, storage: false}};
    const view = mount(WorldMap, () => ({node: foreign, map: {node_id: 1, items: [], cells: state === 'discovered' ? [{x: 1, y: 0, state}] : [], can_expand: true, exploration: {allowed: true, level: 5, elixir_quantity: 2}}, selection: [{x: 1, y: 0}], writable: true, command: mocks.runner, session: 1}));
    await flushView();
    expect(findView(view.root, n => n.props.class === 'map-cell-actions')).toBeUndefined();
    expect(findView(view.root, n => n.tag === 'button' && /Исследовать|Купить|Открыть профессию/.test(viewText(n)))).toBeUndefined();
    expect(mocks.explorer).not.toHaveBeenCalled(); expect(mocks.mapPreview).not.toHaveBeenCalled();
  });
  it('discards a calculated purchase when ownership is revoked', async () => {
    const owned = ref(true), pending = deferred<any>(); mocks.mapPreview.mockReturnValue(pending.promise);
    const view = mount(WorldMap, () => ({node: {...node, owned_by_me: owned.value}, map: {node_id: 1, items: [], cells: [{x: 1, y: 0, state: 'discovered'}], can_expand: true,
      pricing: {paid_cells: 0, base_price: '10.0000', next_price: '10.0000', bulk_minimum: 3, discount_bps: 500, max_quantity: 100, currency: 'Cr'}}, selection: [{x: 1, y: 0}], writable: true, command: mocks.runner}));
    await flushView(); const buy = findView(view.root, n => n.tag === 'button' && viewText(n).includes('Купить 1'))!;
    buy.props.onClick(); await flushView(); owned.value = false; await flushView();
    pending.resolve({...quote, terms: {price: '10.0000'}}); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled(); expect(findView(view.root, n => n.props.class === 'map-cell-actions')).toBeUndefined();
    buy.props.onClick(); await flushView(); expect(mocks.mapPreview).toHaveBeenCalledTimes(1);
  });
  it('shows five stock cells and buys from the selected mini without changing the parent route', async () => {
    mocks.harvest.mockResolvedValue(stock());
    const view = mount(WorldMap, () => ({node: {...node, owned_by_me: false}, map: map(), selection: [child().coordinates], writable: true, command: mocks.runner, session: 1})); await flushView();
    expect(mocks.harvest).toHaveBeenCalledWith(2); expect(viewText(view.root)).toContain('5 ячеек · до 100 шт. в ячейке');
    expect(findView(view.root, n => n.props['aria-label'] === 'Ячейки склада')!.children.filter(n => findView(n, child => child.tag === 'button' && String(child.props.class).includes('harvest-cell')))).toHaveLength(5);
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Камень'))!.props.onClick(); await flushView();
    const input = {inventory_id: 21, quantity: 1}, q = {...quote, terms: {node_id: 2, inventory_id: 21, total: '1.0000', fits: true}};
    mocks.harvestPreview.mockResolvedValue({input, quote: q});
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Купить 1'))!.props.onClick(); await flushView();
    expect(mocks.harvestPreview).toHaveBeenCalledWith(2, 'buy', input);
    expect(mocks.runner.submit).toHaveBeenCalledExactlyOnceWith('/nodes/2/harvest-buy', input, q);
    expect(mocks.push).not.toHaveBeenCalled();
  });
  it.each(['selection', 'session'])('does not buy from an old mini after a %s change during calculation', async change => {
    const selection = ref([child().coordinates]), session = ref(1), pending = deferred<any>();
    mocks.harvest.mockImplementation(async (id: number) => stock(id === 2 ? 'Камень' : 'Глина'));
    const view = mount(WorldMap, () => ({node, map: map(), selection: selection.value, session: session.value, writable: true, command: mocks.runner})); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Камень'))!.props.onClick(); await flushView();
    mocks.harvestPreview.mockReturnValue(pending.promise);
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Купить 1'))!.props.onClick(); await flushView();
    if (change === 'selection') selection.value = [child(3).coordinates]; else session.value++;
    await flushView(); pending.resolve({input: {inventory_id: 21, quantity: 1}, quote: {...quote, terms: {total: '1.0000', fits: true}}}); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled(); expect(mocks.push).not.toHaveBeenCalled();
    expect(mocks.harvest).toHaveBeenLastCalledWith(change === 'selection' ? 3 : 2);
  });
  it('keeps the daily quota at the top and progress beside the action while inspecting a mini', async () => {
    vi.useFakeTimers({toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval', 'Date', 'performance']});
    const selection = ref<any[]>([]);
    const snapshot = {node_id: 1, ready: true, working: true, work_id: 7, action_code: 'mine-stone', workers: 1, produced_quantity: 0, pending_quantity: 0, seconds_per_unit: 180,
      worked_seconds: 30, required_seconds: 180, server_time: 100, quota: {maximum: 20, remaining: 18, restores_at: 180}, live_work: [{accounted_at: 100, last_seen_at: 100}],
      actions: [{code: 'mine-stone', work_seconds: 180, cooldown_seconds: 0, output: [{name: 'Камень', quantity: 15}], tools: []}],
      employment: {owner: false, enabled: true, reward_cr: '3.0000', accepted_reward_cr: '3.0000', storage_id: 2, storages: []}};
    mocks.mining.mockResolvedValue(snapshot); mocks.harvest.mockResolvedValue(stock()); mocks.runner.submit.mockResolvedValue(snapshot);
    const page = {setup: () => () => h(WorldMap, {node, map: map() as any, selection: selection.value, writable: true, command: mocks.runner, session: 1},
      {information: () => h(WorldMiningPanel, {nodeId: 1, owner: 1, writable: true, session: 1})})};
    const view = mount(page); await flushView();
    const mining = findView(view.root, n => n.props['aria-label'] === 'Получение ресурсов')!;
    const progress = findView(mining, n => n.props.class === 'mining-progress')!;
    const limit = findView(mining, n => n.props.class === 'mining-quota')!;
    const action = findView(mining, n => n.tag === 'button' && viewText(n).includes('Приостановить добычу'))!;
    const heading = findView(mining, n => String(n.props.class).includes('world-section-heading'))!;
    expect(heading).toBeDefined();
    expect(mining.children.indexOf(limit)).toBeGreaterThan(mining.children.indexOf(heading));
    expect(viewText(limit)).toContain('Добыч за день осталось: 18 / 20');
    expect(mining.children.indexOf(progress)).toBeGreaterThan(mining.children.indexOf(limit));
    expect(mining.children.indexOf(action)).toBe(mining.children.indexOf(progress) + 1);
    expect(findView(mining, n => n.tag === 'aside' && n.props.type === 'info')).toBeUndefined();
    expect(findView(mining, n => n.tag === 'button' && n.props['aria-label'] === 'Как учитывается добыча')).toBeDefined();
    const before = findView(progress, n => n.tag === 'progress')!.props.percentage;
    await vi.advanceTimersByTimeAsync(1000); await flushView(); expect(findView(progress, n => n.tag === 'progress')!.props.percentage).toBeGreaterThan(before);
    selection.value = [child().coordinates]; await flushView();
    expect(findView(view.root, n => n.props.class === 'mining-progress')).toBe(progress);
    expect(mocks.mining).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(9000); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('objects/1/mining/heartbeat', {});
    expect(findView(view.root, n => n.props.class === 'mining-progress')).toBe(progress);
  });
});

describe('one-click world actions', () => {
  const props = () => ({ nodeId: 1, bedId: 1, session: 1, writable: true, command: mocks.runner });
  it.each([45, null])('shows the harvest wage and links to the shop only for an open sale (%s)', async saleNode => {
    mocks.cultivation.mockResolvedValue({ owner: false, shared: true, writable: true, server_time: 100,
      cycle: { name: 'Морковь', ready_at: 95, expires_at: 200, water_due_at: null, water_deadline_at: null } });
    mocks.crops.mockResolvedValue({ items: [], pageCount: 0 });
    mocks.cultivationPreview.mockResolvedValue({ ...quote, terms: { price_cr: '0.0000', harvest_reward_cr: '7.5000', sale_node_id: saleNode,
      output: { quantity: 3, fits: true } } });
    mocks.runner.submit.mockResolvedValueOnce({ changed_node_ids: [1] });
    const view = mount(WorldCultivationPanel, props); await flushView();
    const button = findView(view.root, n => n.tag === 'button' && viewText(n).includes('Собрать'))!;
    expect(button.props.disabled).toBe(false);
    await button.props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Урожай на мини-складе');
    expect(Boolean(findView(view.root, n => n.tag === 'a' && n.props.to === '/world/nodes/45'))).toBe(saleNode !== null);
  });
  it('keeps garden loading errors visible and allows retry even in existing-only mode', async () => {
    mocks.garden.mockRejectedValueOnce(new Error('load failed')).mockResolvedValueOnce({ garden: null, offer: null });
    const view = mount(WorldGardenPanel, () => ({ ...props(), existingOnly: true })); await flushView();
    expect(findView(view.root, n => n.props.role === 'alert')).toBeDefined();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Обновить огород'))!.props.onClick(); await flushView();
    expect(mocks.garden).toHaveBeenCalledTimes(2);
  });
  it('does not open a different bed on a stale atlas quote even if the price is identical', async () => {
    const beds = Array.from({ length: 10 }, (_, i) => ({ node_id: i + 11, ordinal: i + 1, unlocked: i === 0, price: '10.0000' }));
    mocks.garden.mockResolvedValue({ garden: { node_id: 1, unlocked: 1, beds, available_budget: '20.0000', base_price: '10.0000' }, can_expand: true });
    mocks.gardenPreview.mockResolvedValue({ input: { quantity: 1, top_up: false }, payment: { total: '10.0000' }, unitPrices: [{ ordinal: 3 }], quote });
    const view = mount(WorldGardenPanel, () => ({ ...props(), existingOnly: true, atlasBedId: 12 }));
    await flushView();
    expect(viewText(view.root)).toContain('грядка №2');
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Открыть 1'))!.props.onClick();
    await flushView();
    expect(viewText(view.root)).toContain('Список грядок изменился');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('explains insufficient garden budget and opens with explicit personal top-up', async () => {
    const beds = Array.from({ length: 10 }, (_, i) => ({ node_id: i + 11, ordinal: i + 1, unlocked: i === 0, price: `${i * 10}.0000` }));
    mocks.garden.mockResolvedValue({ garden: { node_id: 1, unlocked: 1, beds, available_budget: '1.8000', base_price: '10.0000' }, can_expand: true });
    mocks.gardenPreview.mockResolvedValue({ input: { quantity: 1, top_up: true }, payment: { total: '10.0000' }, quote });
    const view = mount(WorldGardenPanel, () => ({ ...props(), existingOnly: true })); await flushView();
    const unlock = () => findView(view.root, n => n.tag === 'button' && viewText(n).includes('Открыть 1'))!;
    expect(unlock().props.disabled).toBe(true);
    expect(viewText(view.root)).toContain('В бюджете огорода недостаточно средств');
    expect(findView(view.root, n => n.tag === 'a' && n.props.to === '/world/nodes/1#finance')).toBeDefined();
    findView(view.root, n => n.tag === 'input' && viewText(n).includes('Баланс аккаунта'))!.props['onUpdate:checked'](true); await flushView();
    expect(unlock().props.disabled).toBe(false);
    unlock().props.onClick(); await flushView();
    expect(mocks.gardenPreview).toHaveBeenCalledWith(1, 'expand', { top_up: true, quantity: 1 });
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/1/garden-expand', { top_up: true, quantity: 1 }, quote);
  });
  it('buys the garden at its displayed price and rejects a changed offer', async () => {
    mocks.garden.mockResolvedValue({ garden: null, offer: { id: 1, name: 'Огород', price: '50.0000', base_price: '10.0000', can_afford: true }, can_buy: true, can_publish: false, site_budget_available: '100.0000', settlement_name: 'Поселение' });
    for (const price of ['51.0000', '50.0000']) {
      mocks.gardenPreview.mockResolvedValue({ action: 'buy', payment: { total: price }, input: { top_up: false }, quote });
      const view = mount(WorldGardenPanel, props); await flushView();
      findView(view.root, node => node.tag === 'button' && viewText(node).includes('Купить огород'))!.props.onClick(); await flushView();
      if (price === '51.0000') { expect(mocks.runner.submit).not.toHaveBeenCalled(); expect(viewText(view.root)).toContain('Цена изменилась'); }
      else expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/1/garden-buy', { top_up: false }, quote);
      view.app.unmount();
    }
  });
  it('buys an equipment place directly using the selected quantity and exact price', async () => {
    mocks.equipment.mockResolvedValue({ writable: true, supported: true, available: '100.0000', expansion: { unlocked: 1, initial: 1, limit: 3, storageId: 2, places: [{ position: 1, unlocked: true, price: '0.0000' }, { position: 2, unlocked: false, price: '10.0000' }, { position: 3, unlocked: false, price: '12.0000' }] } });
    mocks.equipmentPreview.mockResolvedValue({ payment: { total: '10.0000' }, input: { quantity: 1, top_up: false }, quote });
    const view = mount(WorldEquipmentExpansionPanel, props); await flushView();
    const button = findView(view.root, node => node.tag === 'button' && viewText(node).includes('Открыть 1'))!;
    expect(viewText(button)).toContain('10'); button.props.onClick(); button.props.onClick(); await flushView();
    expect(mocks.equipmentPreview).toHaveBeenCalledTimes(1); expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
  });
  it('prepares cultivation costs automatically and digs in one click', async () => {
    mocks.cultivation.mockResolvedValue({ bed_id: 1, owner: true, dug: false, writable: true, cycle: null, server_time: Math.floor(Date.now() / 1000) });
    mocks.crops.mockResolvedValue({ items: [], pageCount: 0 }); mocks.cultivationPreview.mockResolvedValue(quote);
    const view = mount(WorldCultivationPanel, props); await flushView();
    expect(mocks.cultivationPreview).toHaveBeenCalledWith(1, 'dig', {});
    const button = findView(view.root, node => node.tag === 'button' && viewText(node).includes('Вскопать'))!;
    expect(button.props.disabled).toBe(false); button.props.onClick(); button.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
    expect(mocks.runner.submit).toHaveBeenCalledWith('/beds/1/dig', {}, quote);
    expect(findView(view.root, node => node.tag === 'button' && viewText(node).includes('Вскопать'))!.props.disabled).toBe(false);
  });
  it('requires explicit personal contribution for watering and keeps a rejected payment visible', async () => {
    const now = Math.floor(Date.now() / 1000);
    mocks.cultivation.mockResolvedValue({ bed_id: 1, owner: true, dug: true, writable: true, server_time: now,
      cycle: { id: 1, name: 'Морковь', ready_at: now + 900, expires_at: now + 86400, water_due_at: now, water_deadline_at: now + 900, can_water: true } });
    mocks.crops.mockResolvedValue({ items: [], pageCount: 0 });
    mocks.budget.mockResolvedValue({ available: '0.0000' });
    mocks.cultivationPreview.mockResolvedValue({ ...quote, terms: { price_cr: '2.0000', payer_node_id: 4, materials: [{ name: 'Вода', quantity: 1, have: 4, available: true }] } });
    const view = mount(WorldCultivationPanel, props); await flushView();
    const water = () => findView(view.root, n => n.tag === 'button' && String(n.props.class).includes('water-timer'))!;
    expect(water().props.disabled).toBe(true);
    expect(viewText(view.root)).toContain('В бюджете не хватает кредитов');
    water().props.onClick(); await flushView(); expect(mocks.runner.submit).not.toHaveBeenCalled();
    findView(view.root, n => n.tag === 'input' && viewText(n).includes('Баланс аккаунта'))!.props['onUpdate:checked'](true);
    await flushView(); expect(water().props.disabled).toBe(false);
    mocks.runner.submit.mockImplementation(async () => { mocks.runner.error.value = 'Не хватает кредитов.'; });
    water().props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('/beds/1/water', { top_up: true }, expect.anything());
    expect(viewText(view.root)).toContain('Не хватает кредитов.');
    expect(mocks.cultivation).toHaveBeenCalledTimes(1);
  });
  it('collects supplies without an intermediate confirmation', async () => {
    mocks.supplies.mockResolvedValue({ starterAvailable: false, gatherAvailable: true, gatherAvailableAt: 99999999 });
    mocks.suppliesPreview.mockResolvedValue({ quote, efficiency: 10000, items: [{ id: 1, name: 'Бревно', quantity: 3 }] });
    const view = mount(WorldCampsiteSupplies, props); await flushView();
    const button = findView(view.root, node => node.tag === 'button' && node.props['aria-label'] === 'Собрать материалы')!;
    expect(viewText(button)).not.toContain('Собрать');
    button.props.onClick(); button.props.onClick(); await flushView();
    expect(mocks.suppliesPreview).toHaveBeenCalledTimes(1);
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/1/supplies-gather', {}, quote);
  });
  it('waits for the shared command to finish before enabling sowing', async () => {
    mocks.runner.busy.value = true;
    mocks.cultivation.mockResolvedValue({ bed_id: 1, owner: true, dug: true, writable: true, cycle: null, server_time: Math.floor(Date.now() / 1000) });
    mocks.crops.mockResolvedValue({ items: [{ id: 7, name: 'Морковь', seed_quantity: 1, yield_quantity: 4, grow_seconds: 300 }], pageCount: 1 });
    mocks.cultivationPreview.mockResolvedValue(quote);
    const view = mount(WorldCultivationPanel, props); await flushView();
    expect(mocks.cultivationPreview).not.toHaveBeenCalled();
    mocks.runner.busy.value = false; await flushView();
    expect(mocks.cultivationPreview).toHaveBeenCalledWith(1, 'sow', { crop_revision_id: 7 });
    expect(findView(view.root, n => n.tag === 'button' && viewText(n) === 'Посадить семена')!.props.disabled).toBe(false);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('plants a dropped crop after loading a newly selected bed and handles repeated drops', async () => {
    const crop = ref({ id: 7, sequence: 1 });
    mocks.cultivation.mockResolvedValue({ bed_id: 1, owner: true, dug: true, writable: true, cycle: null, server_time: Math.floor(Date.now() / 1000) });
    mocks.crops.mockResolvedValue({ items: [{ id: 7, name: 'Морковь', seed_quantity: 1, yield_quantity: 4, grow_seconds: 300 }], pageCount: 1 });
    mocks.cultivationPreview.mockResolvedValue(quote);
    mount(WorldCultivationPanel, () => ({ ...props(), droppedCrop: crop.value })); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
    expect(mocks.runner.submit).toHaveBeenCalledWith('/beds/1/sow', { crop_revision_id: 7 }, quote);
    crop.value = { id: 7, sequence: 2 }; await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledTimes(2);
  });
  it('enables harvest automatically at ripening without refreshing the page', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(1000 * 1000));
    const growing = { bed_id: 1, dug: false, writable: true, server_time: 1000, cycle: { id: 1, name: 'Морковь', state: 'growing', ready_at: 1001, expires_at: 2000, water_due_at: null, water_deadline_at: null, can_water: false } };
    mocks.cultivation.mockResolvedValueOnce(growing).mockResolvedValue({ ...growing, server_time: 1001, cycle: { ...growing.cycle, state: 'ripe' } });
    mocks.crops.mockResolvedValue({ items: [], pageCount: 0 }); mocks.cultivationPreview.mockResolvedValue(quote);
    const view = mount(WorldCultivationPanel, props); await flushView();
    await vi.advanceTimersByTimeAsync(1000); await flushView();
    expect(mocks.cultivationPreview).toHaveBeenCalledWith(1, 'harvest', {});
    expect(findView(view.root, n => n.tag === 'button' && String(n.props.class).includes('harvest-timer'))!.props.disabled).toBe(false);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('keeps the next action visible through both waterings, growth and harvest', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000));
    const bed = { bed_id: 1, owner: true, writable: true, dug: false, server_time: 100, cycle: { id: 1, name: 'Морковь', ready_at: 120, expires_at: 200, water_due_at: 100, water_deadline_at: 110, watering_step: 1, watering_total: 2, can_water: true, water_missed: false } };
    mocks.cultivation.mockResolvedValue(bed); mocks.crops.mockResolvedValue({ items: [], pageCount: 0 }); mocks.cultivationPreview.mockResolvedValue(quote);
    const view = mount(WorldCultivationPanel, props); await flushView();
    const action = () => findView(view.root, n => n.tag === 'button' && String(n.props.class).includes('cultivation-timer'))!;
    expect(viewText(view.root)).toContain('Первый полив'); expect(action().props.disabled).toBe(false);
    mocks.cultivation.mockResolvedValue({ ...bed, cycle: { ...bed.cycle, water_due_at: 110, water_deadline_at: 120, watering_step: 2, can_water: false } });
    action().props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Ожидание второго полива'); expect(viewText(action())).toContain('00:00:10'); expect(action().props.disabled).toBe(true);
    mocks.cultivation.mockResolvedValue({ ...bed, server_time: 110, cycle: { ...bed.cycle, water_due_at: 110, water_deadline_at: 120, watering_step: 2, can_water: true } });
    await vi.advanceTimersByTimeAsync(10_000); await flushView();
    expect(viewText(view.root)).toContain('Второй полив'); expect(action().props.disabled).toBe(false);
    mocks.cultivation.mockResolvedValue({ ...bed, server_time: 110, cycle: { ...bed.cycle, water_due_at: null, water_deadline_at: null, watering_step: null, can_water: false } });
    action().props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Урожай растёт'); expect(viewText(action())).toContain('Собрать'); expect(action().props.disabled).toBe(true);
    mocks.cultivation.mockResolvedValue({ ...bed, server_time: 120, cycle: { ...bed.cycle, water_due_at: null, water_deadline_at: null, can_water: false } });
    await vi.advanceTimersByTimeAsync(10_000); await flushView();
    expect(viewText(view.root)).toContain('Урожай созрел'); expect(viewText(action())).toContain('00:01:20'); expect(action().props.disabled).toBe(false);
    mocks.cultivation.mockResolvedValue({ ...bed, server_time: 120, cycle: null });
    action().props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Подготовка земли');
    expect(mocks.runner.submit.mock.calls.map(call => call[0])).toEqual(['/beds/1/water', '/beds/1/water', '/beds/1/harvest']);
  });
  it('retries a failed deadline refresh and does not leave the watering button stuck', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000));
    const bed = { bed_id: 1, owner: true, writable: true, dug: false, server_time: 100, cycle: { id: 1, name: 'Морковь', ready_at: 200, expires_at: 300, water_due_at: 101, water_deadline_at: 190, can_water: false } };
    mocks.cultivation.mockResolvedValueOnce(bed).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ ...bed, server_time: 106, cycle: { ...bed.cycle, can_water: true } });
    mocks.crops.mockResolvedValue({ items: [], pageCount: 0 }); mocks.cultivationPreview.mockResolvedValue(quote);
    const view = mount(WorldCultivationPanel, props); await flushView();
    await vi.advanceTimersByTimeAsync(1000); await flushView();
    expect(viewText(view.root)).toContain('Обновить грядку');
    const water = () => findView(view.root, n => n.tag === 'button' && String(n.props.class).includes('water-timer'))!;
    expect(water().props.disabled).toBe(true);
    await vi.advanceTimersByTimeAsync(5000); await flushView();
    expect(mocks.cultivation).toHaveBeenCalledTimes(3); expect(water().props.disabled).toBe(false);
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
});

describe('garden harvest purchase controls', () => {
  it('offers the shared storage grid to owners and a compact link in the map inspector', async () => {
    const stock = storage(2); stock.storage = { ...stock.storage, kind: 'stockpile', node_id: 10, name: 'Хозсклад · Склад' };
    mocks.storageList.mockResolvedValue([storage(1).storage, stock.storage]);
    mocks.storage.mockImplementation(async id => id === 1 ? storage(1) : stock);
    mocks.harvest.mockResolvedValue({ owned_by_me: true, writable: true, allow_sales: false, capacity: 50, items: [], destinations: [], server_time: 100 });
    const view = mount(WorldHarvestPanel, () => ({ nodeId: 10, session: 1, revision: 1, command: mocks.runner })); await flushView();
    expect(findView(view.root, n => n.props['data-storage'] === 2)).toBeDefined();
    expect(findView(view.root, n => n.props['data-storage'] === 1)).toBeDefined();
    expect(findView(view.root, n => n.props['aria-label'] === 'Ячейки склада')).toBeUndefined();
    view.app.unmount(); mocks.storageList.mockClear();
    const embedded = mount(WorldHarvestPanel, () => ({ nodeId: 10, session: 1, revision: 1, command: mocks.runner, embedded: true })); await flushView();
    expect(findView(embedded.root, n => n.tag === 'a' && n.props.to === '/world/nodes/10#workshop')).toBeDefined();
    expect(mocks.storageList).not.toHaveBeenCalled();
  });
  it('separates movement from sale controls and withdraws to the selected storage', async () => {
    mocks.harvest.mockResolvedValue({ owned_by_me: true, writable: true, allow_sales: true, capacity: 5, server_time: 100, destinations: [{ id: 9, name: 'Рюкзак', kind: 'backpack' }, { id: 10, name: 'Склад', kind: 'stockpile' }], items: [{ inventory_id: 5, position: 1, name: 'Морковь', quantity: 7, price: '2.5000', fresh_until: 1209700, spoiled: true }] });
    const view = mount(WorldHarvestPanel, () => ({ nodeId: 10, session: 1, revision: 1, command: mocks.runner })); await flushView();
    findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Продажа')!.props.onClick(); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Морковь'))!.props.onClick(); await flushView();
    const movement = findView(view.root, n => n.props['aria-label'] === 'Перемещение урожая')!;
    const sales = findView(view.root, n => n.props['aria-label'] === 'Продажа урожая')!;
    expect(viewText(movement)).not.toContain('цену'); expect(viewText(sales)).not.toContain('Переместить');
    findView(movement, n => n.tag === 'select')!.props['onUpdate:value'](10); await flushView();
    const input = { inventory_id: 5, quantity: 1, destination_storage_id: 10 };
    mocks.harvestPreview.mockResolvedValue({ input, quote: { ...quote, terms: { fits: true } } });
    findView(movement, n => n.tag === 'button')!.props.onClick(); await flushView();
    expect(mocks.harvestPreview).toHaveBeenCalledWith(10, 'withdraw', input);
    expect(mocks.runner.submit.mock.calls[0][1]).toEqual(input);
  });
  async function setup() {
    mocks.harvest.mockResolvedValue({ owned_by_me: false, writable: true, allow_sales: true, capacity: 5, server_time: 100, items: [{ inventory_id: 5, position: 2, name: 'Морковь', icon: 'seedling', quantity: 7, price: '2.5000', harvested_at: 100, fresh_until: 1209700, spoiled: true }] });
    const view = mount(WorldHarvestPanel, () => ({ nodeId: 10, session: 1, revision: 1, command: mocks.runner })); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).includes('Морковь'))!.props.onClick(); await flushView();
    return { ...view, buy: () => findView(view.root, n => n.tag === 'button' && viewText(n).includes('Купить'))! };
  }
  it('buys once at the displayed price and shows five storage cells', async () => {
    const view = await setup(), pending = deferred<any>(); mocks.harvestPreview.mockReturnValue(pending.promise);
    expect(mocks.storageList).not.toHaveBeenCalled();
    expect(viewText(view.buy())).toContain('2.5');
    view.buy().props.onClick(); view.buy().props.onClick(); await flushView();
    expect(mocks.harvestPreview).toHaveBeenCalledTimes(1);
    const input = { inventory_id: 5, quantity: 1 }, q = { ...quote, terms: { total: '2.5000', fits: true } };
    pending.resolve({ input, quote: q }); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/10/harvest-buy', input, q);
    expect(findView(view.root, n => n.props['aria-label'] === 'Ячейки склада')?.children.filter(n => findView(n, child => child.tag === 'button' && String(child.props.class).includes('harvest-cell')))).toHaveLength(5);
    expect(viewText(view.root).match(/Свободно/g)).toHaveLength(4);
  });
  it('refreshes a changed price and keeps its explanation visible without paying', async () => {
    const view = await setup();
    mocks.harvestPreview.mockResolvedValue({ input: { inventory_id: 5, quantity: 1 }, quote: { ...quote, terms: { total: '3.0000', fits: true } } });
    view.buy().props.onClick(); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain('Цена изменилась');
  });
});

describe('topic 82 world controls', () => {
  it('does not offer owner sowing controls after hired digging is complete', async () => {
    mocks.cultivation.mockResolvedValue({bed_id: 1, owner: false, dug: true, writable: false, cycle: null, server_time: 100});
    mocks.crops.mockResolvedValue({items: [], pageCount: 1});
    const view = mount(WorldCultivationPanel, () => ({bedId: 1, session: 1, command: mocks.runner})); await flushView();
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).includes('Посадить'))).toBeUndefined();
    expect(mocks.cultivationPreview).not.toHaveBeenCalled();
  });
  it('opens the gathering modal before sending a command and shows the accepted receipt', async () => {
    mocks.gather.mockResolvedValue({gather_available: true, gather_can_claim: true, gather_available_at: 0, server_time: 100, gather_remaining: 5, gather_limit: 5, gather_items: [{name: 'Бревно', quantity: 14}]});
    mocks.runner.submit.mockResolvedValue({gather_available: false, gather_available_at: 86500, server_time: 100, gather_remaining: 4, gather_limit: 5, gathered_items: [{name: 'Бревно', quantity: 14}]});
    const view = mount(WorldHeroGather, () => ({nodeId: 1, owner: 1, session: 1, revision: 1, writable: true}));
    await flushView();
    const gather = findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Собрать сырьё')!;
    expect(gather.props.title).toBe('Собрать сырьё');
    expect(viewText(gather).trim()).toBe('5/5');
    gather.props.onClick(); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    expect(viewText(view.root)).toContain('Бревно'); expect(viewText(view.root)).toContain('×14');
    mocks.gather.mockResolvedValue({gather_available: false, gather_can_claim: false, gather_available_at: 86500, server_time: 100, gather_remaining: 4, gather_limit: 5, gather_items: []});
    const claim = findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Собрать в рюкзак')!;
    expect(viewText(claim)).not.toContain('Собрать');
    claim.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('objects/1/gather');
    expect(viewText(view.root)).toContain('Сырьё собрано в рюкзак.');
    expect(findView(view.root, n => n.tag === 'li' && n.props['aria-label'] === 'Бревно ×14')).toBeDefined();
    const cooldown = findView(view.root, n => n.tag === 'button' && String(n.props['aria-label']).startsWith('Сырьё собрано.'))!;
    expect(viewText(cooldown).trim()).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });
  it('keeps employer form edits while polling and saves the hiring terms explicitly', async () => {
    vi.useFakeTimers();
    try {
      const snapshot = {node_id: 1, ready: true, working: false, workers: 0, produced_quantity: 0, pending_quantity: 0, seconds_per_unit: 180, server_time: 100, actions: [{code: 'mine-stone', work_seconds: 180, output: [{name: 'Камень', quantity: 3}], tools: [], cooldown_seconds: 0}], employment: {owner: true, enabled: true, reward_cr: '2.0000', storage_id: 7, storages: [{id: 7, name: 'Склад', capacity: 5}]}};
      mocks.mining.mockResolvedValue(snapshot); mocks.storageList.mockResolvedValue([]);
      const view = mount(WorldMiningPanel, () => ({nodeId: 1, owner: 1, session: 1, writable: true})); await flushView();
      const input = findView(view.root, n => n.tag === 'input' && typeof n.props['onUpdate:value'] === 'function')!;
      const save = () => findView(view.root, n => n.tag === 'button' && viewText(n) === 'Сохранить условия')!;
      expect(save().props.disabled).toBe(false);
      for (const value of ['0', '-1', 'abc', '1.00001', '']) { input.props['onUpdate:value'](value); await flushView(); expect(save().props.disabled).toBe(true); save().props.onClick(); expect(mocks.runner.submit).not.toHaveBeenCalled(); }
      for (const value of ['1', '1.25', '1,25']) { input.props['onUpdate:value'](value); await flushView(); expect(save().props.disabled).toBe(false); }
      input.props['onUpdate:value']('1.7'); mocks.mining.mockResolvedValue({...snapshot, employment: {...snapshot.employment, storage_id: 8}}); await flushView(); await vi.advanceTimersByTimeAsync(10000); await flushView();
      expect(findView(view.root, n => n.tag === 'input' && typeof n.props['onUpdate:value'] === 'function')!.props.value).toBe('1.7');
      mocks.runner.submit.mockResolvedValue({employment: {}});
      findView(view.root, n => n.tag === 'button' && viewText(n) === 'Сохранить условия')!.props.onClick(); await flushView();
      expect(mocks.runner.submit).toHaveBeenCalledWith('objects/1/mining/settings', {enabled: true, reward_cr: '1.7000'});
      expect(findView(view.root, n => n.props['aria-label'] === 'Склад работодателя')).toBeUndefined();
    } finally {vi.useRealTimers();}
  });
});

describe('drilling wage controls', () => {
  it('shows drill output and saves the base wage without multiplying it again', async () => {
    vi.useFakeTimers();
    const snapshot = {node_id: 1, ready: true, working: false, workers: 0, produced_quantity: 0, pending_quantity: 0, seconds_per_unit: 180, server_time: 100,
      actions: [{code: 'mine-stone', work_seconds: 180, output: [{name: 'Камень', quantity: 15}], tools: [], tool_names: [], cooldown_seconds: 0, drilling: {node_id: 7, output_multiplier: 5, reward_multiplier: 3}}],
      employment: {owner: true, enabled: true, reward_cr: '6.0000', base_reward_cr: '2.0000', reward_multiplier: 3, storage_id: 8, storages: []}};
    mocks.mining.mockResolvedValue(snapshot);
    const view = mount(WorldMiningPanel, () => ({nodeId: 1, owner: 1, session: 1, writable: true})); await flushView();
    expect(viewText(view.root)).toContain('Кирка не нужна'); expect(viewText(view.root)).toContain('Камень × 15');
    const input = () => findView(view.root, item => item.tag === 'input' && typeof item.props['onUpdate:value'] === 'function')!;
    expect(input().props.value).toBe('2');
    input().props['onUpdate:value']('2.5'); await flushView();
    mocks.mining.mockResolvedValue({...snapshot, employment: {...snapshot.employment, reward_cr: '8.0000', reward_multiplier: 4}});
    await vi.advanceTimersByTimeAsync(10000); await flushView(); expect(input().props.value).toBe('2.5');
    findView(view.root, item => item.tag === 'button' && viewText(item) === 'Сохранить условия')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('objects/1/mining/settings', {enabled: true, reward_cr: '2.5000'});
  });
});

describe('settlement reserve follow-up controls', () => {
  it('assigns the selected bed with one click, awaits its quote and displays the saved result', async () => {
    const initial = {supported: true, active: true, writable: true, place: {id: 1, plot_id: 1, created_at: 1}, lodging: null, current: {kind: 'house', node_id: 8}, nightsEnabled: true};
    mocks.housing.mockResolvedValue(initial); const preview = deferred<any>(); mocks.housingPreview.mockReturnValue(preview.promise); mocks.runner.submit.mockResolvedValue({changed_node_ids: [2]});
    const view = mount(WorldHousingPanel, () => ({nodeId: 2, session: 1, writable: true, command: mocks.runner})); await flushView();
    const button = () => findView(view.root, n => n.tag === 'button' && viewText(n) === 'Назначить ночлег')!;
    button().props.onClick(); await flushView(); expect(button().props.disabled).toBe(true); expect(mocks.runner.submit).not.toHaveBeenCalled();
    mocks.housing.mockResolvedValue({...initial, lodging: {assigned_at: 100, protects_now: true}}); preview.resolve({action: 'lodge', quote, input: {replace_current: true}}); await flushView();
    expect(mocks.housingPreview).toHaveBeenCalledWith(2, 'lodge', true); expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/2/housing-lodge', {replace_current: true}, quote);
    expect(viewText(view.root)).toContain('Ночлег назначен.'); expect(findView(view.root, n => n.tag === 'button' && viewText(n) === 'Подтвердить')).toBeUndefined();
  });
  it('discards a bed preview after changing the session', async () => {
    mocks.housing.mockResolvedValue({supported: true, active: true, writable: true, place: {id: 1, plot_id: 1, created_at: 1}, lodging: null, current: null, nightsEnabled: true});
    const preview = deferred<any>(); mocks.housingPreview.mockReturnValue(preview.promise);
    const props = reactive({nodeId: 2, session: 1, writable: true, command: mocks.runner}); const view = mount(WorldHousingPanel, () => props); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Назначить ночлег')!.props.onClick(); await flushView(); props.session++; await flushView();
    preview.resolve({action: 'lodge', quote, input: {replace_current: true}}); await flushView(); expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('runs a selected child build from the parent map and retains it when another cell is selected', async () => {
    const child = {...node, id: 2, parent_id: 1, type: 'BUILDING', status: 'constructing', coordinates: {x: 0, y: 0}};
    const project = {id: 5, node_id: 2, parent_id: 1, owner_user_id: 1, status: 'building', required_seconds: 300, worked_seconds: 0, labor_budget: '0.0000'};
    mocks.object.mockResolvedValue({...child, name: 'Шахта'}); mocks.builds.mockResolvedValue({items: [project]});
    const props = reactive({node, map: {node_id: 1, items: [child], cells: [{x: 0, y: 0, state: 'open'}, {x: 1, y: 0, state: 'open'}], can_expand: true}, writable: true, session: 1, command: mocks.runner, workingNodeId: null as number | null});
    const view = mount(WorldMap, () => props); await flushView();
    markerEvent(view, 'onClick'); await flushView();
    const start = () => findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Строить');
    expect(start()).toBeDefined(); mocks.runner.submit.mockResolvedValue({build: project, work: {ended_at: null}}); start()!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('builds/5/start', {}); expect(mocks.push).not.toHaveBeenCalled();
    props.workingNodeId = 2;
    boardKey(view, 'ArrowRight'); await flushView();
    expect(findView(view.root, n => n.props['aria-label'] === 'Строительство')).toBeDefined();
    expect(findView(view.root, n => n.props.class === 'map-construction-session')!.style.display).toBe('none');
    markerEvent(view, 'onClick'); await flushView();
    expect(findView(view.root, n => n.props.class === 'map-construction-session')!.style.display).not.toBe('none');
  });
  it('opens an object on a double click while a single click only selects it', async () => {
    const child = {...node, id: 2, parent_id: 1, type: 'BUILDING', status: 'active', coordinates: {x: 0, y: 0}};
    const view = mount(WorldMap, () => ({node, map: {node_id: 1, items: [child], cells: [], can_expand: false}, writable: true, session: 1, command: mocks.runner})); await flushView();
    const pane = findView(view.root, n => n.props.class?.includes('pan-map'))!;
    const target = { setPointerCapture: vi.fn() };
    pane.props.onPointerdown({ button: 0, pointerId: 1, isPrimary: true, clientX: 1, clientY: 1, target });
    pane.props.onPointerup({ pointerId: 1, type: 'pointerup' });
    expect(target.setPointerCapture).toHaveBeenCalledWith(1);
    expect((pane as any).setPointerCapture).not.toHaveBeenCalled();
    markerEvent(view, 'onClick'); await flushView(); expect(mocks.push).not.toHaveBeenCalled();
    markerEvent(view, 'onDblclick'); await flushView(); expect(mocks.push).toHaveBeenCalledWith('/world/nodes/2');
  });
  it('shows a pending double-click transition without moving content and prevents duplicate navigation', async () => {
    const navigation = deferred<any>(); mocks.push.mockReturnValue(navigation.promise);
    const child = {...node, id: 2, parent_id: 1, type: 'BUILDING', coordinates: {x: 0, y: 0}};
    const view = mount(WorldMap, () => ({node, map: {node_id: 1, items: [child], cells: [], can_expand: false}, writable: true, session: 1, command: mocks.runner})); await flushView();
    markerEvent(view, 'onDblclick'); await flushView();
    expect(viewText(view.root)).toContain('Открываем объект…');
    expect(findView(view.root, n => n.props['aria-busy'] === 'true')).toBeDefined();
    markerEvent(view, 'onDblclick'); await flushView(); expect(mocks.push).toHaveBeenCalledOnce();
    markerEvent(view, 'onClick'); await flushView();
    navigation.resolve(false); await flushView(); expect(viewText(view.root)).not.toContain('Открываем объект…');
  });
  it('marks researchable cells and removes those marks when write access is absent', async () => {
    const props = reactive({node, map: {node_id: 1, bounds: {x: 0, y: 0, width: 2, height: 1}, items: [], cells: [], can_expand: true, exploration: {allowed: true, level: 1, elixir_quantity: 0}}, writable: true, command: mocks.runner});
    const view = mount(WorldMap, () => props); await flushView();
    expect(findView(view.root, n => n.props['aria-label'] === 'Можно исследовать')).toBeDefined();
    props.writable = false; await flushView(); expect(findView(view.root, n => n.props['aria-label'] === 'Можно исследовать')).toBeUndefined();
  });
  const input = (view: ReturnType<typeof mount>, label: string) => findView(view.root, n => n.tag === 'input' && n.props['input-props']?.['aria-label'] === label)!;
  const save = (view: ReturnType<typeof mount>) => findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Сохранить')!;
  it('rejects overlong names and preserves exact numeric construction budgets', async () => {
    const create = vi.fn();
    const view = mount(BuildSettingsModal, () => ({ show: true, project: null, name: 'Очаг', owner: 1, session: 1,
      draft: { price: '0.0000', minimumBudget: '0', budgetAvailable: '20.0000' }, onCreate: create })); await flushView();
    expect(input(view, 'Бюджет строительства').props['input-props']).toMatchObject({ type: 'number', min: '0', step: '0.0001' });
    input(view, 'Название объекта').props['onUpdate:value']('Я'.repeat(25)); await flushView();
    expect(save(view).props.disabled).toBe(true); save(view).props.onClick(); expect(create).not.toHaveBeenCalled();
    input(view, 'Название объекта').props['onUpdate:value']('Я'.repeat(24));
    input(view, 'Бюджет строительства').props.onFocus(); await flushView();
    input(view, 'Бюджет строительства').props['onUpdate:value']('2.1234');
    input(view, 'Бюджет строительства').props.onBlur(); await flushView(); save(view).props.onClick();
    expect(create).toHaveBeenCalledWith({ name: 'Я'.repeat(24), labor_budget: '2.1234', top_up: false }, false);
  });
  it.each([
    {price: '20.0000', available: '20.0000', empty: true, needsTopUp: false},
    {price: '20.0000', available: '10.0000', empty: true, needsTopUp: true},
    {price: '0.0000', available: null, empty: true, needsTopUp: false},
  ])('treats a cleared helper budget as zero: $price / $available', async ({price, available, needsTopUp}) => {
    const create = vi.fn();
    const view = mount(BuildSettingsModal, () => ({show: true, project: null, name: 'Огород', owner: 1, session: 1, draft: {price, minimumBudget: '2.0000', budgetAvailable: available}, onCreate: create})); await flushView();
    input(view, 'Бюджет строительства').props['onUpdate:value'](''); await flushView();
    expect(save(view).props.disabled).toBe(needsTopUp);
    const checkbox = findView(view.root, n => n.tag === 'input' && !n.props.disabled && typeof n.props['onUpdate:checked'] === 'function');
    if (needsTopUp) {expect(checkbox).toBeDefined(); checkbox!.props['onUpdate:checked'](true); await flushView(); expect(save(view).props.disabled).toBe(false);}
    else expect(checkbox).toBeUndefined();
    save(view).props.onClick(); await flushView();
    expect(create).toHaveBeenCalledWith({name: '', labor_budget: '0', top_up: needsTopUp}, false);
  });
  it('allows a vacant budget decrease and protects helpers who accepted work', async () => {
    const props = reactive({show: true, project: {id: 5, node_id: 2, owner_user_id: 1, status: 'building', required_seconds: 100, worked_seconds: 0, labor_budget: '4.0000', minimum_labor_budget: '2.0000', can_reduce_budget: true, budget_available: '4.0000'}, name: 'Шахта', owner: 1, session: 1});
    const view = mount(BuildSettingsModal, () => props); await flushView();
    input(view, 'Бюджет строительства').props['onUpdate:value'](''); await flushView(); expect(save(view).props.disabled).toBeFalsy();
    props.project.can_reduce_budget = false; await flushView(); expect(save(view).props.disabled).toBe(true);
    input(view, 'Бюджет строительства').props['onUpdate:value']('8'); await flushView(); expect(save(view).props.disabled).toBeFalsy();
    input(view, 'Бюджет строительства').props['onUpdate:value']('9'); await flushView(); expect(save(view).props.disabled).toBe(true);
    findView(view.root, n => n.tag === 'input' && !n.props.disabled && typeof n.props['onUpdate:checked'] === 'function')!.props['onUpdate:checked'](true); await flushView(); expect(save(view).props.disabled).toBeFalsy();
    mocks.runner.submit.mockResolvedValue({}); save(view).props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('builds/5/settings', {labor_budget: '9', top_up: true});
  });
  it('keeps an embedded child construction on its parent page after completion', async () => {
    mocks.builds.mockResolvedValue({items: [{id: 5, node_id: 2, parent_id: 1, owner_user_id: 1, status: 'building', required_seconds: 30, worked_seconds: 0, labor_budget: '0.0000'}]});
    mocks.runner.submit.mockResolvedValue({build: {id: 5, node_id: 2, parent_id: 1, owner_user_id: 1, status: 'completed', required_seconds: 30, worked_seconds: 30, labor_budget: '0.0000'}, node: {name: 'Объект', id: 2}});
    const view = mount(SimpleBuildPanel, () => ({node: {id: 2, name: 'Огород', status: 'constructing', revision: 1}, owner: 1, session: 1, embedded: true})); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Строить')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('builds/5/start', {}); expect(mocks.push).not.toHaveBeenCalled();
  });
  it('opens the current object finance tab from its zero balance', async () => {
    mocks.route = { path: '/world/nodes/4', query: { region: 'north' }, hash: '' };
    mocks.nodeEconomy.mockResolvedValue({ balances: { available: '0.0000' } });
    const view = mount(WorldHeroFinances, () => ({ nodeId: 4, session: 1, revision: 1, owner: 1 }));
    await flushView();
    const link = findView(view.root, n => n.tag === 'a')!;
    expect(link.props.to).toEqual({ path: '/world/nodes/4', query: { region: 'north' }, hash: '#finance' });
    expect(viewText(link)).toContain('0'); expect(viewText(link)).not.toContain('Бюджет');
  });
  it('drops the budget link and late balance on finance denial without needing a new revision', async () => {
    const allowed = ref(true);
    let resolve!: (response: unknown) => void;
    mocks.nodeEconomy.mockResolvedValueOnce({ balances: { available: '9.0000' } })
      .mockImplementationOnce(() => new Promise(done => { resolve = done; }))
      .mockResolvedValueOnce({ balances: null, can_invest: true });
    const revision = ref(1);
    const view = mount(WorldHeroFinances, () => ({ node: { ...node, has_finances: true,
      permissions: { storage: false, administer: false, manage: false },
      actions: [{ code: 'finance', allowed: allowed.value, reasons: [] }] },
      session: 1, revision: revision.value, owner: 1 }));
    await flushView();
    expect(viewText(view.root)).toContain('9');
    revision.value++; await flushView();
    allowed.value = false; await flushView();
    resolve({ balances: { available: '99.0000' } }); await flushView();
    expect(findView(view.root, n => n.tag === 'a')).toBeFalsy();
    expect(mocks.nodeEconomy).toHaveBeenCalledTimes(2);
    allowed.value = true; await flushView();
    expect(findView(view.root, n => n.tag === 'a')).toBeFalsy();
    expect(mocks.nodeEconomy).toHaveBeenCalledTimes(3);
  });
  it('tops up from the right panel with an editable default purpose', async () => {
    mocks.nodeEconomy.mockResolvedValue({ unified: true, balances: { available: '2.0000', reserved: '0.0000' }, can_invest: true, can_grant: false, wallet_ready: true });
    mocks.runner.submitTransfer.mockResolvedValue({ changed_node_ids: [4] });
    const view = mount(WorldEconomyPanel, () => ({ nodeId: 4, session: 1, revision: 1, command: mocks.runner }));
    await flushView();
    const summary = findView(view.root, n => String(n.props.class).includes('finance-summary'))!;
    expect(findView(summary, n => n.tag === 'form')).toBeUndefined();
    const operations = findView(view.root, n => String(n.props.class).includes('finance-operations'))!;
    const form = findView(operations, n => n.tag === 'form')!;
    expect(findView(form, n => n.props.placeholder === 'Комментарий')!.props.value).toBe('На развитие');
    findView(form, n => n.props.type === 'number')!.props.onInput({ target: { value: '12' } });
    findView(form, n => n.props.placeholder === 'Комментарий')!.props.onInput({ target: { value: 'Семена' } });
    await flushView(); form.props.onSubmit({ preventDefault() {} }); await flushView();
    expect(mocks.runner.submitTransfer).toHaveBeenCalledOnce();
    expect(mocks.runner.submitTransfer).toHaveBeenCalledWith(4, { amount: '12.0000', purpose: 'Семена' });
    expect(viewText(view.root)).toContain('Зачислено');
  });
  it('shows the owner the descendant balance, resets the quote on level change and collects only after confirmation', async () => {
    const children = { budget: '7.1234', available: '6.1234', first: '1.0001', firstTwo: '6.1234' };
    const balances = { available: '0.0000', reserved: '0.0000' };
    mocks.nodeEconomy.mockResolvedValue({ unified: true, balances, children, can_invest: true, wallet_ready: true });
    const quote = { quote_id: 'a'.repeat(32) };
    previewCollection.mockImplementation(async (_node, level) => ({ quote, input: { level }, amount: level === 1 ? '1.0001' : '6.1234', count: 2 }));
    mocks.runner.submit.mockResolvedValue({ amount: '6.1234', changed_node_ids: [4, 5, 6] });
    const session = ref(1);
    const view = mount(WorldEconomyPanel, () => ({ nodeId: 4, session: session.value, revision: 1, command: mocks.runner }));
    await flushView();
    const button = (label: string) => findView(view.root, n => n.tag === 'button' && viewText(n).trim() === label);
    expect(findView(view.root, n => n.props['aria-label'] === 'Уровень сбора')).toBeUndefined();
    expect(viewText(view.root)).toContain('7.1234');
    expect(viewText(view.root)).toContain('6.1234');
    await button('1 уровень')!.props.onClick(); await flushView();
    expect(previewCollection).toHaveBeenCalledWith(4, 1);
    expect(viewText(view.root)).toContain('1.0001');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
    const next = button('2 уровня')!.props.onClick();
    expect(previewCollection).toHaveBeenCalledWith(4, 'first_two');
    await next; await flushView();
    expect(viewText(view.root)).not.toContain('1.0001');
    button('Отмена')!.props.onClick(); await flushView();
    expect(button('Подтвердить сбор')).toBeUndefined();
    await button('Все')!.props.onClick(); await flushView();
    await button('Подтвердить сбор')!.props.onClick(); await flushView();
    expect(mocks.runner.submit).toHaveBeenCalledWith('/nodes/4/budget-collect', { level: 'all' }, quote);
    expect(viewText(view.root)).toContain('Зачислено');
    mocks.nodeEconomy.mockResolvedValue({ unified: true, balances: null, wallet_ready: true });
    session.value++; await flushView();
    expect(button('Все')).toBeUndefined();
    expect(viewText(view.root)).not.toContain('7.1234');
  });
  it('keeps the hierarchy visible with an empty parent and disables collection only where nothing is free', async () => {
    const raw = { id: 4, name: 'Стоянка', can_receive: false, budget: '0.0000', available: '0.0000', children: [
      { id: 5, name: 'Дом', can_receive: false, budget: '3.0000', available: '0.0000', children: [
        { id: 6, name: 'Огород', can_receive: false, budget: '1.0001', available: '1.0001', children: [] },
      ] },
    ] };
    const branch = budgetBranch(raw, 4, raw);
    mocks.nodeEconomy.mockResolvedValue({ unified: true, balances: { ...raw, reserved: '0.0000' }, branch, children: branch.children,
      others: [], can_invest: true, can_grant: false, wallet_ready: true });
    const view = mount(WorldEconomyPanel, () => ({ nodeId: 4, session: 1, revision: 1, command: mocks.runner }));
    await flushView();
    const left = findView(view.root, n => String(n.props.class).includes('finance-summary'))!;
    const right = findView(view.root, n => String(n.props.class).includes('finance-operations'))!;
    const button = (label: string) => findView(left, n => n.tag === 'button' && viewText(n).trim() === label)!;
    expect(button('1 уровень').props.disabled).toBe(true);
    expect(button('2 уровня').props.disabled).toBe(false);
    expect(viewText(left)).toContain('4.0001');
    expect(viewText(right)).toContain('4.0001');
    expect(viewText(right)).toContain('Дом');
    expect(findView(right, n => n.props.title === 'Выбрать: Дом')).toBeUndefined();
  });
  it('clears a transfer draft when the selected recipient loses eligibility', async () => {
    const raw = { id: 1, name: 'Город', can_receive: false, budget: '12.0000', available: '12.0000', children: [] };
    const branch = budgetBranch(raw, 1, raw);
    const others = ref([{ id: 2, name: 'Дом' }, { id: 3, name: 'Огород' }]);
    const view = mount(WorldBudgetGrant, () => ({ nodeId: 1, branch, others: others.value, session: 1, command: mocks.runner }));
    await flushView();
    const choose = (name: string) => findView(view.root, n => n.tag === 'button' && viewText(n) === name)!.props.onClick();
    const amount = () => findView(view.root, n => n.tag === 'input' && n.props.type === 'number')!;
    choose('Дом'); await flushView();
    amount().props.onInput({ target: { value: '12' } }); await flushView();
    others.value = others.value.slice(1); await flushView();
    choose('Огород'); await flushView();
    expect(amount().props.value).toBe('');
    findView(view.root, n => n.tag === 'form')!.props.onSubmit({ preventDefault() {} });
    expect(mocks.runner.submitTransfer).not.toHaveBeenCalled();
  });
  it('selects a nested recipient and sends only the selected object with whole credits', async () => {
    const raw = { id: 1, name: 'Город', can_receive: false, budget: '20.0000', available: '20.0000', children: [
      { id: 2, name: 'Стоянка', can_receive: false, budget: '1.0000', available: '1.0000', children: [
        { id: 3, name: 'Огород', can_receive: true, budget: '2.0001', available: '0.0000', children: [] },
      ] },
    ] };
    const branch = budgetBranch(raw, 1, raw);
    const paid = vi.fn();
    mocks.runner.submitTransfer.mockResolvedValue({ changed_node_ids: [1, 3] });
    const view = mount(WorldBudgetGrant, () => ({ nodeId: 1, others: [], branch, session: 1, command: mocks.runner, onPaid: paid }));
    await flushView();
    const button = (label: string) => findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === label);
    expect(viewText(view.root)).not.toContain('Огород');
    expect(viewText(view.root)).toContain('3.0001');
    button('Раскрыть: Стоянка')!.props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('2.0001');
    findView(view.root, n => n.tag === 'button' && viewText(n) === 'Огород')!.props.onClick(); await flushView();
    const amount = findView(view.root, n => n.tag === 'input' && n.props.type === 'number')!;
    const comment = findView(view.root, n => n.tag === 'input' && n.props.placeholder === 'Комментарий')!;
    expect(comment.props.value).toBe('На развитие');
    const submit = () => findView(view.root, n => n.tag === 'form')!.props.onSubmit({ preventDefault() {} });
    comment.props.onInput({ target: { value: 'На стройку' } });
    amount.props.onInput({ target: { value: '1.5' } }); await flushView(); submit();
    expect(mocks.runner.submitTransfer).not.toHaveBeenCalled();
    amount.props.onInput({ target: { value: '10' } }); await flushView(); submit(); await flushView();
    expect(mocks.runner.submitTransfer).toHaveBeenCalledWith(1, { amount: '10.0000', purpose: 'На стройку', destination_node_id: 3 });
    expect(paid).toHaveBeenCalledWith({ amount: '10.0000', recipient: 'Огород' });
    button('Свернуть: Стоянка')!.props.onClick(); await flushView();
    expect(viewText(view.root)).not.toContain('Огород');
  });
});

describe('world construction, character and compact controls', () => {
  const receipt = {finished_at: 1000, participants: [{user_id: 1, name: 'Владелец', owner: true, seconds: 20, paid_cr: '0.0000'}, {user_id: 2, name: 'Помощник', owner: false, seconds: 80, paid_cr: '8.0000'}], labor_budget_cr: '10.0000', paid_cr: '8.0000', released_cr: '2.0000', object_price_cr: '5.0000', spent_cr: '13.0000', material_refund_percent: 0};
  const project = {id: 5, node_id: 2, parent_id: 1, owner_user_id: 1, status: 'building', required_seconds: 100, worked_seconds: 0, labor_budget: '10.0000'};
  const mvp = () => ({enabled: true, worldInstance: '1:100', serverTime: 100, starterPaid: true, personalCredits: '50.0000', targetStartCredits: '250.0000', health: {hp: 75, maximum: 100, foods: [], disorderUntil: null}, quotas: [], goals: []});
  it('shows a live completion only once, even after refresh, dismissal and remount', async () => {
    const data = reactive({id: 2, name: 'Огород', status: 'constructing', revision: 1});
    const completed = {...project, status: 'completed', worked_seconds: 100, result: receipt};
    mocks.builds.mockResolvedValue({items: [project]});
    const open = async () => { const view = mount(SimpleBuildPanel, () => ({node: data, owner: 1, session: 1, embedded: true})); await flushView(); return view; };
    const first = await open();
    expect(viewText(first.root)).not.toContain('Строительство завершено');
    mocks.builds.mockResolvedValue({items: [completed]});
    data.revision++; await flushView();
    expect(viewText(first.root)).toContain('Строительство завершено');
    findView(first.root, n => n.tag === 'button' && n.props['aria-label'] === 'Закрыть результаты строительства')!.props.onClick(); await flushView();
    data.revision++; await flushView();
    expect(viewText(first.root)).not.toContain('Строительство завершено');
    first.app.unmount();
    const reopened = await open(); expect(viewText(reopened.root)).not.toContain('Строительство завершено');
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('discards the receipt when the inspected object changes without stopping background work', async () => {
    const selected = ref(true), revision = ref(1);
    mocks.builds.mockResolvedValue({items: [project]});
    const view = mount(SimpleBuildPanel, () => ({node: {id: 2, name: 'Огород', status: 'constructing', revision: revision.value}, owner: 1, session: 1, embedded: true, showResult: selected.value})); await flushView();
    mocks.builds.mockResolvedValue({items: [{...project, status: 'completed', result: receipt}]});
    revision.value++; await flushView(); expect(viewText(view.root)).toContain('Строительство завершено');
    selected.value = false; await flushView(); selected.value = true; revision.value++; await flushView();
    expect(viewText(view.root)).not.toContain('Строительство завершено');
  });
  it('does not report a completion received after leaving the active tab', async () => {
    const active = ref(true), revision = ref(1);
    mocks.builds.mockResolvedValue({items: [project]});
    const view = mount(SimpleBuildPanel, () => ({node: {id: 2, name: 'Огород', status: 'constructing', revision: revision.value}, owner: 1, session: 1, active: active.value})); await flushView();
    let resolve: (value: unknown) => void = () => {};
    mocks.builds.mockImplementation(() => new Promise(done => { resolve = done; }));
    revision.value++; await flushView(); active.value = false; await flushView();
    resolve({items: [{...project, status: 'completed', result: receipt}]}); await flushView();
    active.value = true; await flushView();
    expect(viewText(view.root)).not.toContain('Строительство завершено');
  });
  it('keeps city links as tiles and starting steps in the help popover', async () => {
    mocks.startState.mockResolvedValue(null);
    mocks.startFunding = {available: true, available_places: 3, amount_cr: null, message: 'Есть места', settlements: [{node_id: 4, name: 'Североград', available_places: 2, amount_cr: '250.0000'}, {node_id: 5, name: 'Южный', available_places: 1, amount_cr: '100.0000'}]};
    const view = mount(WorldStartPanel, () => ({node: {...node,type: 'REGION'}, owner: 1, session: 1, writable: true})); await flushView();
    const layout = findView(view.root, n => n.props.class === 'start-layout')!;
    expect(findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Первые шаги')).toBeDefined();
    expect(findView(view.root, n => n.tag === 'ol' && n.props.class === 'start-steps')).toBeDefined();
    expect(findView(layout, n => n.tag === 'ol')).toBeUndefined();
    expect(findView(layout, n => n.tag === 'a' && n.props.to === '/world/nodes/4')?.props.class).toBe('start-city');
    expect(viewText(layout)).toContain('Североград'); expect(viewText(layout)).toContain('Южный');
  });
  it.each(['PLOT', 'BUILDING', 'CHEST'] as const)('blocks the diagonal until both predecessors were researched on a %s map', async type => {
    const cells = ref<any[]>([]);
    const view = mount(WorldMap, () => ({node: {...node,type}, session: 1, writable: true, command: mocks.runner, selection: [{x: 2,y: 2}], map: {node_id: 1, items: [], cells: cells.value, can_expand: true, exploration: {allowed: true, level: 3, elixir_quantity: 100}}})); await flushView();
    const button = () => findView(view.root, n => n.tag === 'button' && viewText(n).includes('Исследовать 1'))!;
    expect(button().props.disabled).toBe(true); button().props.onClick(); await flushView(); expect(mocks.mapPreview).not.toHaveBeenCalled();
    cells.value = [{x: 1,y: 2,state: 'discovered'}]; await flushView(); expect(button().props.disabled).toBe(true);
    cells.value.push({x: 2,y: 1,state: 'open'}); await flushView(); expect(button().props.disabled).toBe(true);
    expect(viewText(view.root)).toContain('Сначала купите ячейки:');
    cells.value[0].state = 'open'; await flushView(); expect(button().props.disabled).toBe(false);
    expect(viewText(view.root)).not.toContain('Сначала купите ячейки:');
  });
  it('shows completion and wages to a helper and never restarts a finished project', async () => {
    vi.useFakeTimers();
    mocks.builds.mockResolvedValue({items: [project]});
    mocks.runner.submit.mockResolvedValue({build: {...project,status: 'completed',worked_seconds: 100,result: receipt}, work: {ended_at: 1000,paid_amount: '8.0000'}});
    const data = reactive({id: 2,name: 'Шахта',status: 'constructing',revision: 1});
    const view = mount(SimpleBuildPanel, () => ({node: data,owner: 2,session: 1,embedded: true})); await flushView();
    findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Строить')!.props.onClick(); await flushView();
    expect(viewText(view.root)).toContain('Строительство завершено'); expect(viewText(view.root)).toContain('Помощник');
    expect(viewText(view.root)).toContain('Освобождено в бюджете');
    expect(findView(view.root, n => n.tag === 'button' && viewText(n).trim() === 'Строить')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(30_000); expect(mocks.runner.submit).toHaveBeenCalledTimes(1);
    mocks.builds.mockResolvedValue({items: [{...project,status: 'completed',worked_seconds: 100,result: receipt}]});
    data.status = 'active'; data.revision++; await flushView(); expect(viewText(view.root)).toContain('Строительство завершено');
  });
  it('does not restore an existing receipt after reopening a completed object', async () => {
    mocks.builds.mockResolvedValue({items: [{...project,status: 'completed',worked_seconds: 100,result: receipt}]});
    const view = mount(SimpleBuildPanel, () => ({node: {id: 2,name: 'Шахта',status: 'active',revision: 1},owner: 2,session: 1})); await flushView();
    expect(viewText(view.root)).not.toContain('Строительство завершено'); expect(mocks.builds).toHaveBeenCalledWith({node_id: 2}); expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('filters recipe groups and availability without refetching the catalogue', async () => {
    mocks.workspace.mockResolvedValue({node_id: 1,name: 'Стоянка',recipe_id: null,writable: true,server_time: 100,equipment: [],storages: [],recipes: [
      {id: 1,name: 'Доска',category: 'Дерево',quantity: 1,available: true,locked_reasons: [],availability_reasons: []},
      {id: 2,name: 'Верстак',category: 'Дерево',quantity: 1,available: false,locked_reasons: [],availability_reasons: []},
      {id: 3,name: 'Слиток',category: 'Металл',quantity: 1,available: false,locked_reasons: ['Нужна плавильня'],availability_reasons: []},
    ]});
    const view = mount(WorldWorkspace); await flushView();
    const catalogue = () => findView(view.root, n => n.props['aria-label'] === 'Рецепты мастерской')!;
    const group = findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Дерево')!;
    group.props.onClick(); await flushView(); expect(group.props['aria-pressed']).toBe(true);
    expect(viewText(catalogue())).toContain('Доска'); expect(viewText(catalogue())).not.toContain('Слиток');
    const available = findView(view.root, n => n.tag === 'button' && n.props['aria-label'] === 'Доступно')!;
    available.props.onClick(); await flushView();
    expect(available.props['aria-pressed']).toBe(true);
    expect(viewText(catalogue())).toContain('Доска'); expect(viewText(catalogue())).not.toContain('Верстак');
    available.props.onClick(); await flushView();
    expect(available.props['aria-pressed']).toBe(false);
    expect(viewText(catalogue())).toContain('Верстак'); expect(mocks.workspace).toHaveBeenCalledTimes(1);
  });
  it('shows one next action with its timer beside bed information', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000));
    const bed = {...node,id: 12,type: 'BED',extensions: ['cultivation'],coordinates: {x: 1,y: 0},details: {unlocked: 1}};
    mocks.cultivation.mockResolvedValue({bed_id: 12,owner: true,dug: true,writable: true,server_time: 100,cycle: {id: 1,name: 'Морковь',state: 'growing',ready_at: 200,expires_at: 400,water_due_at: 110,water_deadline_at: 150,can_water: false}});
    mocks.crops.mockResolvedValue({items: [],pageCount: 0});
    const view = mount(WorldMap, () => ({node,session: 1,writable: true,command: mocks.runner,selection: [bed.coordinates],map: {node_id: 1,items: [bed],cells: [],can_expand: true}})); await flushView();
    const info = findView(view.root, n => n.props.class === 'map-cell-information')!;
    expect(findView(info, n => n.props['aria-label'] === 'Грядка')).toBeUndefined();
    const cultivation = findView(view.root, n => n.props['aria-label'] === 'Грядка')!;
    const harvest = findView(cultivation, n => n.tag === 'button' && String(n.props.class).includes('harvest-timer'))!;
    expect(harvest).toBeUndefined();
    const water = findView(cultivation, n => n.tag === 'button' && String(n.props.class).includes('water-timer'))!;
    expect(viewText(water)).toContain('00:00:10'); await vi.advanceTimersByTimeAsync(1000); expect(viewText(water)).toContain('00:00:09');
    expect(findView(cultivation, n => n.props.class === 'cultivation-death-timer')).toBeUndefined();
  });
  it('shows only the watering action and deadline, and disables it before a delayed refresh', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date(100_000));
    mocks.cultivation.mockResolvedValue({bed_id: 1,owner: true,dug: true,writable: true,server_time: 100,
      cycle: {id: 1,name: 'Морковь',state: 'needs_water',ready_at: 300,expires_at: 900,water_due_at: 90,water_deadline_at: 102,can_water: true}});
    mocks.crops.mockResolvedValue({items: [],pageCount: 0});
    mocks.cultivationPreview.mockResolvedValue(quote);
    const view = mount(WorldCultivationPanel, () => ({bedId: 1,session: 1,command: mocks.runner})); await flushView();
    const water = () => findView(view.root, n => n.tag === 'button' && String(n.props.class).includes('water-timer'))!;
    expect(viewText(water()).replace(/\s+/g, ' ').trim()).toBe('Полить 00:00:02');
    expect(water().props.disabled).toBe(false);
    mocks.cultivation.mockReturnValue(new Promise(() => {}));
    await vi.advanceTimersByTimeAsync(2000); await flushView();
    expect(water()).toBeUndefined();
    const harvest = findView(view.root, n => n.tag === 'button' && String(n.props.class).includes('harvest-timer'))!;
    expect(harvest.props.disabled).toBe(true);
    harvest.props.onClick(); await flushView();
    expect(mocks.runner.submit).not.toHaveBeenCalled();
  });
  it('loads progression only when the person icon is opened and displays shared health', async () => {
    mocks.progression.mockResolvedValue({craft: [{name: 'Дерево',level: 2,xp: 125}],professions: []});
    const view = mount(WorldCharacterButton, () => ({session: 1,health: mvp().health})); await flushView(); expect(mocks.progression).not.toHaveBeenCalled();
    findView(view.root, n => typeof n.props['onUpdate:show'] === 'function')!.props['onUpdate:show'](true); await flushView();
    expect(mocks.progression).toHaveBeenCalledTimes(1); expect(viewText(findView(view.root, n => n.props['aria-label'] === 'Здоровье')!)).toContain('75 / 100'); expect(viewText(view.root)).toContain('Дерево');
    expect(findView(view.root, n => n.tag === 'a' && n.props.to === '/world/character')).toBeDefined();
  });
  it('ignores an old account progression reply', async () => {
    const old = deferred<any>(), session = ref(1); mocks.progression.mockReturnValueOnce(old.promise).mockResolvedValue({craft: [],professions: [{name: 'Новый персонаж',level: 1,xp: 0}]});
    const view = mount(WorldCharacterProgress, () => ({session: session.value,health: mvp().health})); session.value++; await flushView();
    old.resolve({craft: [{name: 'Старый персонаж',level: 5,xp: 500}],professions: []}); await flushView();
    expect(viewText(view.root)).toContain('Новый персонаж'); expect(viewText(view.root)).not.toContain('Старый персонаж');
  });
  it('shows real character sections and keeps available data when one section fails', async () => {
    mocks.character.mockResolvedValue({economy: mvp(), progression: {craft: [{name: 'Дерево',level: 2,xp: 125}], professions: []}, work: null}); mocks.onboarding.mockResolvedValue({joined: true,joined_at: 100,starter_site_id: 1});
    mocks.objects.mockResolvedValue({items: [{id: 2,name: 'Моя шахта',status: 'active'}],total: 1,pageSize: 20});
    mocks.storageList.mockResolvedValue([]); mocks.nights.mockRejectedValue(new Error('offline'));
    const view = mount(WorldCharacterPage); await flushView();
    expect(viewText(findView(view.root, n => n.props['aria-label'] === 'Здоровье')!)).toContain('75 / 100'); expect(viewText(view.root)).toContain('Моя шахта'); expect(viewText(view.root)).toContain('Ночи: Ошибка запроса');
    expect(mocks.objects).toHaveBeenCalledWith({descriptions: 1,owner_user_id: 1,page: 1,'per-page': 20}); expect(mocks.runner.submit).not.toHaveBeenCalled();
    expect(mocks.character).toHaveBeenCalledOnce(); expect(mocks.progression).not.toHaveBeenCalled(); expect(mocks.activeBuild).not.toHaveBeenCalled();
  });
});
