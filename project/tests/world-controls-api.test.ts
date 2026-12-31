import { setBalanceSession } from '../src/services/balanceSignals';
import { gardenInput, loadGarden } from '../src/services/api/worldGarden';
import { harvestInput, loadHarvest } from '../src/services/api/worldHarvest';
import { occupiesCell } from '../src/entities/world/coordinates';
import { isClosedTestError, parseWorldNode } from '../src/services/api/world';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '../src/services/httpClient';
import { loadStorageContents } from '../src/services/api/worldStorage';
import { loadPresenceUsers } from '../src/services/api/worldPresence';
import { parseWorkspace } from '../src/services/api/worldWorkspace';
import { parseMining } from '../src/services/api/worldMining';
import { build, builds, object, gatherState, startOverview, templates } from '../src/services/api/simpleWorld';
import { loadCharacterOverview, parseProgression } from '../src/services/api/worldCharacter';
import { explorationPredecessors } from '../src/entities/world/mapSelection';
import { narrateActivity } from '../src/entities/world/activityStory';
import { parseActivityPage, activityStream } from '../src/services/api/worldActivity';
import { notificationBadge, parseNotification } from '../src/services/api/notificationCenter';
import { configureApiSession } from '../src/services/httpClient';
import * as activityApi from '../src/services/api/worldActivity';
import { useWorldActivity } from '../src/hooks/useWorldActivity';
import { effectScope, ref, nextTick } from 'vue';
import { setSocketSession, subscribeSocket } from '../src/services/worldSocket';

it('uses the restored account on a pending handshake and discards guest subscriptions', () => {
  vi.useFakeTimers();
  class Socket {
    static CONNECTING = 0;
    static OPEN = 1;
    static instances: Socket[] = [];
    readyState = Socket.CONNECTING;
    send = vi.fn();
    close = vi.fn(() => { this.readyState = 3; });
    onopen?: () => void;
    onmessage?: (event: { data: string }) => void;
    constructor() { Socket.instances.push(this); }
    open() { this.readyState = Socket.OPEN; this.onopen?.(); }
  }
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: new URL('http://localhost:5273') }));
  vi.stubGlobal('WebSocket', Socket);
  try {
    const guest = vi.fn(), member = vi.fn(), revoked = vi.fn();
    subscribeSocket('online', () => ({}), guest, revoked);
    const [ws] = Socket.instances;
    const sync = vi.fn();
    setBalanceSession(sync);
    setSocketSession('restored');
    subscribeSocket('inbox', () => ({}), member, vi.fn());
    expect(Socket.instances).toHaveLength(1);
    expect(ws.close).not.toHaveBeenCalled();
    expect(revoked).toHaveBeenCalledWith(true);
    ws.open();
    expect(ws.send).toHaveBeenCalledExactlyOnceWith(JSON.stringify({ op: 'auth', token: 'restored', balances: true }));
    ws.onmessage?.({ data: JSON.stringify({ ready: true }) });
    const count = ws.send.mock.calls.length;
    const skip = subscribeSocket('ground', () => ({ node: 5, after: 0 }), vi.fn(), vi.fn());
    skip();
    expect(ws.send).toHaveBeenCalledTimes(count); // older gateway must never get unknown sub/unsub
    expect(sync).toHaveBeenCalledExactlyOnceWith({ personal: true, objects: true });
    ws.onmessage?.({ data: JSON.stringify({ balances_changed: { personal: false, objects: true, amount: '7' } }) });
    expect(sync).toHaveBeenLastCalledWith({ personal: false, objects: true });
    const subs = ws.send.mock.calls.map(([json]) => JSON.parse(json)).filter(frame => frame.op === 'sub');
    expect(subs.map(frame => frame.channel)).toEqual(['inbox']);
    ws.onmessage?.({ data: JSON.stringify({ key: subs[0].key, data: 'snapshot' }) });
    expect(member).toHaveBeenCalledWith('snapshot');
    expect(guest).not.toHaveBeenCalled();
    setSocketSession('');
    expect(ws.close).toHaveBeenCalledOnce();
    ws.onmessage?.({ data: JSON.stringify({ balances_changed: { personal: true, objects: true } }) });
    expect(sync).toHaveBeenCalledTimes(2);
    const off = subscribeSocket('online', () => ({}), guest, vi.fn());
    off();
    const abandoned = Socket.instances[1];
    abandoned.open();
    expect(abandoned.close).toHaveBeenCalledOnce();
    expect(abandoned.send).not.toHaveBeenCalled();
  } finally { setBalanceSession(); setSocketSession(''); vi.unstubAllGlobals(); vi.useRealTimers(); }
});

it('multiplexes tab subscriptions, resumes the cursor and lets a hidden tab lapse', async () => {
  vi.useFakeTimers();
  class Socket {
    static OPEN = 1;
    static instances: Socket[] = [];
    readyState = 1;
    frames: any[] = [];
    onopen?: () => void;
    onmessage?: (event: { data: string }) => void;
    onclose?: (event: { code: number }) => void;
    constructor(public url: URL) { Socket.instances.push(this); }
    send(json: string) { this.frames.push(JSON.parse(json)); }
    close() { this.readyState = 3; this.onclose?.({ code: 1000 }); }
    receive(value: object) { this.onmessage?.({ data: JSON.stringify(value) }); }
  }
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: new URL('http://localhost:5273/world/nodes/83') }));
  vi.stubGlobal('WebSocket', Socket);
  try {
    setSocketSession('fixture');
    let after = 4;
    const inbox = vi.fn(), lost = vi.fn();
    subscribeSocket('object', () => ({ node: 83, after }), value => { after = Number(value); }, lost);
    subscribeSocket('inbox', () => ({}), inbox, lost);
    const stories = vi.fn();
    subscribeSocket('chronicle', () => ({ after: 10 }), stories, lost);
    const [first] = Socket.instances;
    first.onopen?.(); first.receive({ ready: true });
    expect(Socket.instances).toHaveLength(1);
    expect(first.url.href).toBe('ws://localhost:5273/world-socket');
    const subscriptions = first.frames.filter(f => f.op === 'sub');
    expect(subscriptions.map(s => s.channel)).toEqual(['object', 'inbox']);
    first.receive({ key: subscriptions[0].key, data: 12 });
    first.receive({ key: subscriptions[1].key, data: { unread_count: 1 } });
    expect(inbox).toHaveBeenCalledWith({ unread_count: 1 });
    doc.visibilityState = 'hidden';
    const pulses = first.frames.filter(f => f.op === 'pulse').length;
    await vi.advanceTimersByTimeAsync(61000);
    expect(first.frames.filter(f => f.op === 'pulse')).toHaveLength(pulses);
    vi.stubEnv('VITE_WORLD_SOCKET_ORIGIN', 'http://stage.example:3180/');
    first.close(); await vi.advanceTimersByTimeAsync(2100);
    const second = Socket.instances[1]; second.onopen?.(); second.receive({ ready: true, public_chronicle: 2 });
    const publicSub = second.frames.find(f => f.channel === 'chronicle');
    expect(publicSub.after).toBe(10);
    second.receive({ key: publicSub.key, data: 'verified' });
    expect(stories).toHaveBeenCalledExactlyOnceWith('verified');
    expect(second.url.href).toBe('ws://stage.example:3180/world-socket');
    expect(second.frames.find(f => f.channel === 'object').after).toBe(12);
    setSocketSession('other-fixture');
    second.receive({ key: subscriptions[1].key, data: { unread_count: 12 } });
    expect(inbox).toHaveBeenCalledTimes(1);
  } finally { setSocketSession(''); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.useRealTimers(); }
});

it('clears the previous account and ignores its late activity response', async () => {
  let finishOld: (value: ReturnType<typeof parseActivityPage>) => void = () => {};
  const old = new Promise<ReturnType<typeof parseActivityPage>>(resolve => { finishOld = resolve; });
  vi.spyOn(activityApi, 'activityHistory').mockReturnValueOnce(old).mockResolvedValue({ items: [], cursor: 2, next_cursor: null, reset: false, stream_enabled: false });
  const scope = effectScope(), owner = ref(1), session = ref(1);
  const feed = scope.run(() => useWorldActivity(ref('object'), ref(2), session, owner))!;
  owner.value = 2; session.value++;
  await nextTick(); await Promise.resolve();
  finishOld(parseActivityPage(activityPageFixture));
  await Promise.resolve(); await nextTick();
  expect(feed.items.value).toEqual([]);
  expect(feed.freshIds.value.size).toBe(0);
  scope.stop();
});

const activityFixture = { id: 'event-1:object', cursor: 1, version: 1, type: 'world.source.completed', server_time: 1,
  node_id: 2, world_id: 1, node_name: 'Шахта', actor: { id: 3, name: '<b>demix</b>' },
  items: [{ code: 'stone', name: 'Камень', quantity: 2 }, { code: 'ore', name: 'Руда', quantity: 1 }] };
const activityPageFixture = { items: [activityFixture], cursor: 1, next_cursor: null, reset: false, stream_enabled: true };
it('shows a descendant in an empty chronicle, retains it during pagination and replaces it over the socket', async () => {
  const first = { ...activityFixture, id: 'first:object', cursor: 2 };
  const later = { ...activityFixture, id: 'later:object', cursor: 3 };
  const socket = vi.spyOn(await import('../src/services/worldSocket'), 'subscribeSocket').mockReturnValue(() => {});
  const pages = vi.spyOn(activityApi, 'activityHistory')
    .mockResolvedValueOnce(parseActivityPage({ ...activityPageFixture, items: [], spotlight: first, cursor: 2, next_cursor: '2:1' }))
    .mockResolvedValueOnce(parseActivityPage(activityPageFixture));
  const scope = effectScope();
  try {
    const feed = scope.run(() => useWorldActivity(ref('world'), ref(1), ref(1), ref(1)))!;
    await nextTick();
    expect(feed.items.value.map(event => event.id)).toEqual([first.id]);
    await feed.more();
    expect(feed.items.value.map(event => event.id)).toEqual([first.id, activityFixture.id]);
    const receive = socket.mock.calls[0][2];
    receive({ ...activityPageFixture, items: [], spotlight: later, cursor: 3 });
    expect(feed.items.value.map(event => event.id)).toEqual([later.id, activityFixture.id]);
    expect(feed.freshIds.value.has(later.id)).toBe(true);
    feed.markSeen(later.id);
    receive({ ...activityPageFixture, items: [], spotlight: later, cursor: 3 });
    expect(feed.freshIds.value.size).toBe(0);
    receive({ ...activityPageFixture, items: [], spotlight: activityFixture, cursor: 3 });
    expect(feed.items.value.map(event => event.id)).toEqual([activityFixture.id]);
    receive({ ...activityPageFixture, items: [], spotlight: null, cursor: 3 });
    expect(feed.items.value.map(event => event.id)).toEqual([activityFixture.id]);
  } finally { scope.stop(); pages.mockRestore(); socket.mockRestore(); }
});
it('validates activity version, scope fields and actual multi-resource output without interpreting HTML', () => {
  const page = parseActivityPage(activityPageFixture);
  expect(parseActivityPage({ ...activityPageFixture, items: [{ ...activityFixture, display_mode: 'force' }] }).items[0].display_mode).toBe('force');
  expect(page.items[0].rank).toBeUndefined();
  for (const rank of [1, 2, 3, 4]) {
    expect(parseActivityPage({ ...activityPageFixture, items: [{ ...activityFixture, rank }] }).items[0].rank).toBe(rank);
  }
  for (const rank of [0, 5, 1.5, '2', null]) {
    expect(() => parseActivityPage({ ...activityPageFixture, items: [{ ...activityFixture, rank }] })).toThrow();
  }
  expect(narrateActivity(page.items[0])).toBe('<b>demix</b> закончил работу на участке «Шахта». На этот раз добыча — два камня и руда.');
  expect(() => parseActivityPage({ ...activityPageFixture, items: [{ ...activityFixture, version: 2 }] })).toThrow();
  expect(() => parseActivityPage({ ...activityPageFixture, items: [{ ...activityFixture, items: [{ code: 'x', name: 'x', quantity: -1 }] }] })).toThrow();
  expect(() => parseActivityPage({ ...activityPageFixture, items: [{ ...activityFixture, node_id: '2' }] })).toThrow();
});
it('tells the same story on replay and keeps personal and collective work distinct', () => {
  const [work] = parseActivityPage({ ...activityPageFixture, items: [
    { ...activityFixture, type: 'world.character.activity', action: 'source', actor: { id: 8, name: 'Шахтёр' } },
  ] }).items;
  expect(narrateActivity(work)).toBe('Шахтёр приступает к добыче ресурсов · «Шахта».');
  expect(narrateActivity({ ...work, type: 'world.crop.sow', actor: { id: 8, name: 'Бот' }, node_name: 'Общественная' }))
    .toBe('Бот сеет семена на грядке «Общественная».');
  const [event] = parseActivityPage(activityPageFixture).items;
  expect(narrateActivity({ ...event, cursor: 9, rank: 3 })).toBe(narrateActivity(event));
  expect(narrateActivity({ ...event, actor: null, items: [] })).toBe('Работа на участке «Шахта» завершена.');
  expect(narrateActivity({ ...event, actor: { id: 3, name: '' }, node_name: '', items: [] })).toBe('Работа на участке завершена.');
  const collective = narrateActivity({ ...event, type: 'world.mining.completed' });
  expect(collective).toBe('Из шахты «Шахта» поступила новая партия сырья. В ней — два камня и руда.');
  expect(narrateActivity({ ...event, type: 'world.construction.finished', node_name: 'Лесной приют' })).toBe('У стройки больше не слышалось стука молотков. На карте появилась новая постройка — «Лесной приют».');
  expect(narrateActivity({ ...event, type: 'notification.created' })).toBe('Пришло личное уведомление.');
});
it('keeps resource quantities and user-defined names in the narrative', () => {
  const [event] = parseActivityPage(activityPageFixture).items;
  const items = [{ code: 'hide', name: 'Шкура', quantity: 2 }, { code: 'stone', name: 'Камень', quantity: 21 },
    { code: 'log', name: 'Бревно', quantity: 11 }, { code: 'custom', name: 'Лунный осколок', quantity: 3 }];
  expect(narrateActivity({ ...event, items })).toContain('две шкуры, 21 камень, 11 брёвен и «Лунный осколок» (3 ед.)');
  expect(narrateActivity({ ...event, items: [{ code: 'ore', name: 'Железная руда', quantity: 22 }] })).toContain('22 единицы железной руды');
});
it('keeps a page readable for a new v1 event type without displaying its payload', () => {
  const page = parseActivityPage({ ...activityPageFixture, cursor: 2, items: [
    { ...activityFixture, type: 'world.future', body: 'Скрытый текст' }, { ...activityFixture, id: 'next', cursor: 2 },
  ] });
  expect(page.items[0]).toEqual({ id: activityFixture.id, cursor: 1, type: 'world.future', version: 1, server_time: 1 });
  expect(narrateActivity(page.items[0])).toBe('В хронике появилась новая запись.');
  expect(page.items[1].id).toBe('next');
  expect(page.cursor).toBe(2);
});
it('distinguishes a shared labor fund, a stock arrival and a priced offer', () => {
  const resource = { code: 'ore', name: 'Железная руда' };
  const rows = [
    { type: 'world.build.hiring', labor_budget: '10.0000' }, { type: 'world.repair.hiring', labor_budget: '2.5000' },
    { type: 'world.mine.stock-arrived', resource }, { type: 'world.sale.listed', resource, unit_price: '0.0125' },
  ].map((details, i) => ({ ...activityFixture, id: String(i), node_name: 'У реки', items: [], actor: null, ...details }));
  const { items } = parseActivityPage({ ...activityPageFixture, items: rows });
  const stories = items.map(narrateActivity);
  expect(stories[0]).toContain('10 Cr');
  expect(stories[1]).toContain('2,5 Cr');
  expect(stories[2]).toContain('новый ресурс — «Железная руда»');
  expect(stories[2]).not.toContain('цен');
  expect(stories[3]).toContain('За штуку просили 0,0125 Cr');
  expect(() => parseActivityPage({ ...activityPageFixture, items: [{ ...rows[3], unit_price: '-1' }] })).toThrow();
});
it.each([
  ['world.character.arrived', 'Жилище №17', 'demix добрался до жилища №17.'],
  ['world.character.arrived', 'Стоянка бота', 'demix добрался до стоянки бота.'],
  ['world.character.departed', 'Стоянка бота', 'demix оставил позади стоянку бота.'],
  ['world.character.arrived', 'У реки', 'Для путника по имени demix дорога закончилась у цели — «У реки».'],
  ['world.character.departed', 'У реки', 'demix оставил позади «У реки».'],
])('narrates %s at %s from a movement fact', (type, node_name, story) => {
  const fact = { ...activityFixture, type, node_name, rank: 4, actor: { id: 1, name: 'demix' }, items: [] };
  const [event] = parseActivityPage({ ...activityPageFixture, items: [fact] }).items;
  expect(narrateActivity(event)).toBe(story);
});
it('narrates a canteen invitation with its meal, location, dish and exact price', () => {
  const fact = { ...activityFixture, type: 'world.canteen.serving', node_name: 'У реки', meal_code: 'lunch', starts_at: 20, ends_at: 30,
    resource: { code: 'world-cooked-carrot', name: 'Печёная морковь' }, unit_price: '8.0000' };
  const page = (row: typeof fact) => parseActivityPage({ ...activityPageFixture, items: [row] }).items[0];
  const event = page(fact);
  expect(narrateActivity(event)).toBe('В столовой «У реки» накрыли столы к обеду. В меню — «Печёная морковь», 8 Cr за порцию.');
  expect(() => page({ ...fact, ends_at: 20 })).toThrow();
  expect(() => page({ ...fact, meal_code: 'unknown' })).toThrow();
});
it.each([
  ['world.construction.started', 'появилась новая стройплощадка', 2],
  ['world.repair.started', 'заказ на работы', 4],
  ['world.building.repaired', 'снова в порядке', 3],
  ['world.crop.dig', 'вскопана', 4],
  ['world.crop.sow', 'семена уже в земле', 4],
  ['world.crop.harvested', 'собран урожай', 3],
] as const)('reads and narrates %s in initial history and live batches', (type, phrase, rank) => {
  const row = { ...activityFixture, type, rank, actor: null, items: [], node_name: 'У реки' };
  const [event] = parseActivityPage({ ...activityPageFixture, items: [row] }).items;
  expect(event.node_id).toBe(2);
  expect(event.rank).toBe(rank);
  const story = narrateActivity(event);
  expect(story).toContain(phrase);
  expect(story).toContain('«У реки»');
  expect(narrateActivity({ ...event, cursor: 9 })).toBe(story);
  expect(narrateActivity({ ...event, node_name: '' })).not.toContain('«»');
});
it('uses bounded notification badges and rejects external notification targets', () => {
  expect([0, 1, 99, 100].map(notificationBadge)).toEqual(['', '1', '99', '99+']);
  const row = { id: 1, type: 'construction', title: 'Готово', body: 'Готово', created_at: 1, read_at: null, target: null };
  expect(parseNotification(row).target).toBeNull();
  expect(() => parseNotification({ ...row, target: 'https://example.com' })).toThrow();
  expect(() => parseNotification({ ...row, target: '//example.com' })).toThrow();
});
it('streams split UTF-8 and CRLF using the existing bearer session, with no token in URL', async () => {
  configureApiSession(() => 'test-bearer', () => {});
  const controller = new AbortController(), seen: unknown[] = [];
  const bytes = new TextEncoder().encode('event: batch\r\ndata: ' + JSON.stringify(activityPageFixture) + '\r\n\r\n');
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(new ReadableStream({
    start(stream) { for (const byte of bytes) stream.enqueue(new Uint8Array([byte])); stream.close(); },
  }), { headers: { 'Content-Type': 'text/event-stream' } }));
  await activityStream('object', 2, 0, controller.signal, (event, page) => { seen.push([event, page]); controller.abort(); });
  expect(seen).toEqual([['batch', parseActivityPage(activityPageFixture)]]);
  expect(fetchMock).toHaveBeenCalledWith('/world-events?scope=object&after=0&node_id=2', expect.objectContaining({ headers: { Accept: 'text/event-stream', Authorization: 'Bearer test-bearer' } }));
  configureApiSession(() => '', () => {});
});

const header = { id: 1, kind: 'backpack', name: 'Рюкзак', node_id: null, container_inventory_id: null, capacity: 100, revision: 3 };
function page(number: number, revision = 3) {
  return { storage: { ...header, revision }, items: [{ id: number, item_id: 1, name: 'Бревно', icon: 'tree', quantity: 5, position: number, revision: 1, instances: [], inner_storage_id: null }],
    slots: [], container: null, location: null, writable: true, server_time: 1, _meta: { totalCount: 2, perPage: 1, currentPage: number, pageCount: 2 } };
}
afterEach(() => vi.restoreAllMocks());

it('requests the selected object’s user page and accepts only public user fields', async () => {
  const data = { node_id: 7, items: [{ id: 2, username: 'Demix', ignored: 'unused' }],
    _meta: { totalCount: 21, perPage: 20, currentPage: 2, pageCount: 2 } };
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data });
  expect(await loadPresenceUsers(7, 2, 'dem')).toEqual({
    items: [{ id: 2, username: 'Demix' }], total: 21, pageSize: 20, currentPage: 2, pageCount: 2,
  });
  expect(get).toHaveBeenCalledWith(expect.stringContaining('/world/nodes/7/presence'),
    expect.objectContaining({ params: { view: 'users', page: 2, q: 'dem', envelope: 1 } }));
  for (const change of [{ node_id: 8 }, { items: [{ id: 2, username: '' }] }, { items: [...data.items, ...data.items] },
    { _meta: { ...data._meta, pageCount: 1 } }, { items: [{ node_id: 7, count: 1 }] }]) {
    get.mockResolvedValueOnce({ data: { ...data, ...change } });
    await expect(loadPresenceUsers(7, 2, 'dem')).rejects.toThrow();
  }
});
it('loads economy, progression and active work from one validated character response', async () => {
  const data = {contract_version: 1, economy: {enabled: true, server_time: 100, feedback_path: '/forum',
    can_fund_goals: false, personal_credit_cr: '0.0000', starter_funding: null, second_milestone_day: null, checklist_steps: [], health: {hp: 100, max_hp: 100, revision: 0, can_eat: false, foods: []}, goals: [], quotas: []},
    character: {progression: {craft: [{name: 'Дерево', level: 2, xp: 150}], professions: []}, construction: {active: null}}};
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({data});
  expect(await loadCharacterOverview()).toMatchObject({economy: {enabled: true}, progression: {craft: [{name: 'Дерево', level: 2, xp: 150}]}, work: null});
  expect(get).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledWith(expect.stringMatching(/world\/economy$/), {params: {include: 'character'}});
  get.mockResolvedValue({data: {...data, contract_version: 2}});
  await expect(loadCharacterOverview()).rejects.toThrow('invalid-world-response');
});
it('validates a completed construction receipt and keeps older build responses compatible', () => {
  const project = {id: 1, node_id: 2, owner_user_id: 3, required_seconds: 100, worked_seconds: 100, labor_budget: '10.0000', status: 'completed'};
  const result = {finished_at: 1000, participants: [{user_id: 3, name: 'Владелец', owner: true, seconds: 20, paid_cr: '0.0000'}, {user_id: 4, name: 'Строитель', owner: false, seconds: 80, paid_cr: '8.0000'}], labor_budget_cr: '10.0000', paid_cr: '8.0000', released_cr: '2.0000', object_price_cr: '5.0000', spent_cr: '13.0000', material_refund_percent: 0};
  expect(build({...project, result}).result).toEqual(result); expect(build(project).result).toBeUndefined();
  for (const change of [{paid_cr: '-1'}, {material_refund_percent: 101}, {participants: [...result.participants, result.participants[0]]}, {participants: [{...result.participants[0], owner: 'yes'}]}]) expect(() => build({...project, result: {...result, ...change}})).toThrow();
});
it('parses character progression and rejects malformed experience', () => {
  const value = {craft: [{name: 'Дерево', level: 2, xp: 125}], professions: [{name: 'Исследователь', level: 1, xp: 10}]};
  expect(parseProgression(value)).toEqual(value);
  expect(() => parseProgression({...value, craft: [{...value.craft[0], xp: -1}]})).toThrow();
});
it('requires both predecessors at corners and a nearer predecessor on other outer cells', () => {
  expect(explorationPredecessors({x: 1,y: 1})).toEqual([]);
  expect(explorationPredecessors({x: 2,y: 0})).toEqual([{x: 1,y: 0}]);
  expect(explorationPredecessors({x: -2,y: -2})).toEqual([{x: -1,y: -2}, {x: -2,y: -1}]);
  expect(explorationPredecessors({x: 3,y: 1})).toEqual([{x: 2,y: 1}]);
});
it('validates employer wages and keeps the accepted batch price separate from new terms', () => {
  const row = { node_id: 1, ready: true, working: true, workers: 1, produced_quantity: 0, pending_quantity: 0, seconds_per_unit: 180, server_time: 100,
    employment: { enabled: false, reward_cr: '5.0000', storage_id: 7, owner: false, available: true, reason: null, accepted_reward_cr: '2.0000', storages: [] } };
  expect(parseMining(row).employment).toMatchObject({reward_cr: '5.0000', accepted_reward_cr: '2.0000', owner: false});
  expect(() => parseMining({...row, employment: {...row.employment, reward_cr: 5}})).toThrow();
  expect(() => parseMining({...row, employment: {...row.employment, owner: 'true'}})).toThrow();
});
it('loads starter budget availability before joining a settlement', async () => {
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({data: {node: null, funding: {amount_cr: '250.0000', available: false, message: 'Выберите другое поселение'}, starter_funding: null}});
  expect(await startOverview(4)).toMatchObject({node: null, funding: {available: false, amount_cr: '250.0000'}});
  expect(get.mock.calls[0][1]?.params).toEqual({node_id: 4});
});
it('explains a blocked gathering action and exposes actual quantities for its modal', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValue({data: {gather_available: true, gather_available_at: 0, server_time: 100, gather_remaining: 4, gather_limit: 5, gather_exhausted: false, gather_can_claim: false, gather_reason: 'Освободите место в рюкзаке.', gather_items: [{name: 'Бревно', quantity: 12}]}});
  expect(await gatherState(2)).toMatchObject({gather_can_claim: false, gather_remaining: 4, gather_items: [{name: 'Бревно', quantity: 12}]});
});
it('accepts region places with different city rates and rejects an invalid place count', async () => {
  const funding = {amount_cr: null, available: true, available_places: 3, message: 'Есть места', settlements: [{node_id: 4, name: 'Город', amount_cr: '100.0000', available_places: 2}, {node_id: 5, name: 'Деревня', amount_cr: '80.0000', available_places: 1}]};
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({data: {node: null, funding, starter_funding: null}});
  expect((await startOverview(2)).funding).toMatchObject(funding);
  get.mockResolvedValue({data: {node: null, funding: {...funding, available_places: -1}, starter_funding: null}});
  await expect(startOverview(2)).rejects.toThrow();
});
it('offers testing access help only for the explicit closed-test denial', () => {
  expect(isClosedTestError({ isAxiosError: true, response: { status: 403, data: { code: 'CLOSED_TEST_ACCESS_REQUIRED' } } })).toBe(true);
  expect(isClosedTestError({ isAxiosError: true, response: { status: 403, data: { code: 'STORAGE_FORBIDDEN' } } })).toBe(false);
  expect(isClosedTestError(new Error('offline'))).toBe(false);
});
describe('complete storage grids', () => {
  it('loads occupied cells from every page before offering destinations', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: page(1) }).mockResolvedValueOnce({ data: page(2) });
    expect((await loadStorageContents(1)).items.map(item => item.position)).toEqual([1, 2]);
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('keeps item descriptions optional and separate from stack identity across pages', async () => {
    const first = page(1);
    const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({
      data: {...first, items: [{...first.items[0], description: '  Из бревна получают доски.  '}]},
    }).mockResolvedValueOnce({data: page(2)});
    const {items} = await loadStorageContents(1);
    expect(items[0]).toMatchObject({id: 1, item_id: 1, description: 'Из бревна получают доски.'});
    expect(items[1]).toMatchObject({id: 2, item_id: 1});
    expect(items[1].description).toBeUndefined();
    expect(get).toHaveBeenCalledTimes(2);
  });
  it('rejects mixed storage revisions instead of displaying stale empty cells', async () => {
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: page(1) }).mockResolvedValueOnce({ data: page(2, 4) });
    await expect(loadStorageContents(1)).rejects.toThrow('storage-changed');
  });
  it('rejects duplicate cell positions across pages', async () => {
    const second = page(2); second.items[0].position = 1;
    vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: page(1) }).mockResolvedValueOnce({ data: second });
    await expect(loadStorageContents(1)).rejects.toThrow('storage-changed');
  });
});
describe('workspace tile icons', () => {
  it('requests the full construction catalogue explicitly and keeps unavailable entries', async () => {
    const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { items: [
      { id: 8, name: 'Буровая', map_kind: 'drill', build_seconds: 600, material_summary: 'Железо: 10', available: false, compatible: false, unavailable_reason: 'Нужна шахта' },
    ], _meta: { totalCount: 1, perPage: 100 } } });
    expect((await templates(83, true))[0]).toMatchObject({ map_kind: 'drill', compatible: false, available: false });
    expect(get.mock.calls[0][1]?.params).toMatchObject({ parent_id: 83, catalog: 1 });
    get.mockClear(); await templates(84);
    expect(get.mock.calls[0][1]?.params).not.toHaveProperty('catalog');
    expect(get.mock.calls[0][1]?.params).not.toHaveProperty('x');
    get.mockClear(); await templates(84, false, { x: -1, y: 0 });
    expect(get.mock.calls[0][1]?.params).toEqual({ parent_id: 84, x: -1, y: 0, envelope: 1, page: 1, 'per-page': 100 });
  });
  const workspace = { node_id: 1, name: 'Мастерская', recipe_id: 2, recipes: [{ id: 2, name: 'Доска', quantity: 2, locked_reasons: [], available: true, availability_reasons: [] }], equipment: [], storages: [{ ...header, output_allowed: true }], writable: true, server_time: 1 };
  it('uses the item icon and stays compatible with older workspace responses', () => {
    expect(parseWorkspace(workspace).recipes[0].icon).toBe('cube');
    expect(parseWorkspace({ ...workspace, recipes: [{ ...workspace.recipes[0], icon: 'tree' }] }).recipes[0].icon).toBe('tree');
    expect(() => parseWorkspace({ ...workspace, recipes: [{ ...workspace.recipes[0], icon: {} }] })).toThrow('invalid-workspace-response');
  });
  it('reads stable artwork codes separately from recipe, material and station IDs', () => {
    const material = { item_id: 2, item_code: 'classic-ingot', name: 'Слиток', description: 'Для ковки.', quantity: 3, have: 1, available: false };
    const station = { item_id: 7, item_code: 'classic-anvil', name: 'Наковальня', description: 'Для кузнечных работ.', is_station: true, candidates: [] };
    const data = parseWorkspace({ ...workspace, recipes: [{ ...workspace.recipes[0], item_code: 'classic-pickaxe', materials: [material] }], equipment: [station] });
    expect(data.recipes[0].item_code).toBe('classic-pickaxe');
    expect(data.recipes[0].materials[0]).toMatchObject(material);
    expect(data.equipment[0]).toEqual(station);
    expect(parseWorkspace(workspace).recipes[0].item_code).toBeUndefined();
  });
  it('retains exact ingredients and recipe links and rejects invalid quantities', () => {
    const material = { item_id: 4, name: 'Железный слиток', quantity: 3, have: 1, available: false, recipe_id: 8 };
    const response = (value: unknown) => ({ ...workspace, recipes: [{ ...workspace.recipes[0], materials: [value] }] });
    expect(parseWorkspace(response(material)).recipes[0].materials).toEqual([material]);
    expect(() => parseWorkspace(response({ ...material, quantity: -1 }))).toThrow();
    expect(() => parseWorkspace(response({ ...material, recipe_id: '../8' }))).toThrow();
  });
});

it('accepts enabled cultivation in garden development', async () => {
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { node_id: 1, cultivation_enabled: true, offer: null, garden: null, can_buy: false, can_expand: false, can_publish: false, site_budget_available: null, settlement_id: 2, settlement_name: 'Village', server_time: 1 } });
  await expect(loadGarden(1)).resolves.toMatchObject({ can_buy: false });
});
it('validates harvest slots and exact owner prices', async () => {
  expect(harvestInput('withdraw', { inventory_id: 1, quantity: 2, destination_storage_id: 3 })).toEqual({ inventory_id: 1, quantity: 2, destination_storage_id: 3 });
  expect(() => harvestInput('withdraw', { inventory_id: 1, quantity: 2, destination_storage_id: '3' })).toThrow();
  expect(harvestInput('price', { inventory_id: 1, price: '2.5' })).toEqual({ inventory_id: 1, price: '2.5000' });
  expect(harvestInput('price', { inventory_id: 1, price: null })).toEqual({ inventory_id: 1, price: null });
  for (const price of ['-1', '0', '1.00001']) expect(() => harvestInput('price', { inventory_id: 1, price })).toThrow();
  expect(() => harvestInput('buy', { inventory_id: 1, quantity: 1.5 })).toThrow();
  const item = { inventory_id: 1, position: 1, name: 'Crop', icon: 'seedling', quantity: 7, price: '2.5000', harvested_at: 1, fresh_until: 1209601, spoiled: true };
  const get = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { node_id: 1, capacity: 5, items: [item], owned_by_me: true, writable: true, server_time: 1209601 } });
  expect((await loadHarvest(1)).items[0].quantity).toBe(7);
  get.mockResolvedValue({ data: { node_id: 1, capacity: 5, slot_limit: 100, items: [{ ...item, item_code: 'world-carrot' }], owned_by_me: false, writable: true, server_time: 1 } });
  expect(await loadHarvest(1)).toMatchObject({capacity: 5, slot_limit: 100, items: [{ item_code: 'world-carrot' }]});
  for (const slot_limit of [0, 1.5, '100']) {
    get.mockResolvedValue({ data: { node_id: 1, capacity: 5, slot_limit, items: [item], owned_by_me: false, writable: true, server_time: 1 } });
    await expect(loadHarvest(1)).rejects.toThrow();
  }
  get.mockResolvedValue({ data: { node_id: 1, capacity: 5, items: [item, { ...item, inventory_id: 2 }], owned_by_me: true, writable: true, server_time: 1 } });
  await expect(loadHarvest(1)).rejects.toThrow();
});
it('preserves individually opened beds and validates exact selections', async () => {
  expect(gardenInput('expand', { quantity: 2, top_up: true, bed_ids: [20, 12] })).toEqual({ quantity: 2, top_up: true, bed_ids: [12, 20] });
  for (const ids of [[12, 12], [12], ['12', 20]]) expect(() => gardenInput('expand', { quantity: 2, top_up: true, bed_ids: ids })).toThrow();
  const beds = Array.from({ length: 10 }, (_, i) => ({ node_id: 11 + i, ordinal: i + 1, unlocked: [0, 5].includes(i), price: `${i * 10}.0000` }));
  vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { node_id: 1, cultivation_enabled: true, offer: null, garden: { node_id: 1, unlocked: 2, limit: 10, beds, base_price: '10.0000', available_budget: '0.0000' }, can_buy: false, can_expand: true, can_publish: false, site_budget_available: null, settlement_id: 2, settlement_name: 'Village', server_time: 1 } });
  expect((await loadGarden(1)).garden?.beds[5].unlocked).toBe(true);
});
it('accepts the uniform nullable object settings without hiding the JSON parameters', () => {
  const node = parseWorldNode({ id: 1, type: 'PLOT', parent_id: null, root_id: 1, name: 'Стоянка', status: 'active', visibility: 'private', revision: 1, coordinates: { x: 0, y: 0 }, child_count: 0, permissions: { manage: true, administer: false, storage: true }, actions: [], details: { building_kind: null, climate: null, condition: null, plot_kind: 'campsite', settings_json: '{"custom":1}' } });
  expect(node.details).toMatchObject({ building_kind: null, climate: null, condition: null, plot_kind: 'campsite', settings_json: '{"custom":1}' });
});
it('treats footprint cells as occupied even away from the object anchor', () => {
  const node = { coordinates: { x: 0, y: 0 }, footprint: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 2 }, { x: 0, y: 2 }] };
  expect(occupiesCell(node, { x: 1, y: 1 })).toBe(true);
  expect(occupiesCell(node, { x: 2, y: 1 })).toBe(false);
});

it('refuses to open commands for another object or its project', async () => {
  const other = { id: 71, parent_id: 20, name: 'Склад', hierarchy_level: 5, node_type: 'BUILDING',
    building_kind: 'storage', owner_user_id: 1, status: 'constructing', revision: 2 };
  const project = { id: 91, node_id: 71, owner_user_id: 1, status: 'building',
    required_seconds: 60, worked_seconds: 30, labor_budget: '0.0000' };
  const get = vi.spyOn(apiClient, 'get').mockResolvedValueOnce({ data: other })
    .mockResolvedValue({ data: { items: [project], _meta: { totalCount: 1, perPage: 20 } } });
  await expect(object(72)).rejects.toThrow('invalid-world-response');
  await expect(builds({ node_id: 72 })).rejects.toThrow('invalid-world-response');
  expect((await builds({ node_id: 71 })).items[0].id).toBe(91);
  expect(get).toHaveBeenCalledTimes(3);
});

it('accepts only a supported map signal within the delivered cursor and strips extra fields', () => {
  const page = (version: number, map_id: unknown, revision: number) => parseActivityPage({
    ...activityPageFixture, cursor: 10, map_change: { version, map_id, revision, owner: 'hidden' },
  });
  expect(page(1, 4, 10).mapChange).toEqual({ map: 4, revision: 10 });
  expect(page(2, 4, 10).mapChange).toBeUndefined();
  expect(() => page(1, '4', 9)).toThrow();
  expect(() => page(1, 4, 11)).toThrow();
});
