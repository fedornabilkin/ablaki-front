import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import WorldGround from '../src/components/pages/world/WorldGround.vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import { narrateActivity } from '../src/entities/world/activityStory';
import { parseActivity } from '../src/services/api/worldActivity';

const live = vi.hoisted(() => ({ sub: vi.fn(), ready: vi.fn(() => false) }));
vi.mock('../src/services/worldSocket', () => ({ subscribeSocket: live.sub, groundSocketReady: live.ready }));
const calls = vi.hoisted(() => ({ load: vi.fn(), submit: vi.fn() }));
vi.mock('../src/services/api/worldGround', () => ({ groundState: calls.load }));
vi.mock('../src/hooks/useSimpleWorldCommand', () => ({ useSimpleWorldCommand: () => ({
  busy: ref(false), travelNode: ref(null), error: ref(''), pending: ref(null), submit: calls.submit,
}) }));
vi.mock('naive-ui', () => {
  const block = (tag: string) => ({ setup: (_: unknown, { slots, attrs }: any) => () => h(tag, attrs, slots.default?.()) });
  return { NButton: block('button'), NInputNumber: block('input'), NSelect: block('select') };
});
clientView(WorldGround, 'components/pages/world/WorldGround.vue');
afterEach(() => vi.clearAllMocks());
describe('public ground', () => {
  it('polls empty ground once per minute and resumes immediately when the tab becomes visible', async () => {
    vi.useFakeTimers();
    const doc = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', doc);
    calls.load.mockResolvedValue({ dump: false, items: [], backpack: [], next: null });
    const view = mountView(WorldGround, () => ({ nodeId: 5, owner: 9, session: 1 }));
    try {
      await flushView();
      await vi.advanceTimersByTimeAsync(59999);
      expect(calls.load).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls.load).toHaveBeenCalledTimes(2);
      doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange'));
      await vi.advanceTimersByTimeAsync(120000);
      expect(calls.load).toHaveBeenCalledTimes(2);
      doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange'));
      expect(calls.load).toHaveBeenCalledTimes(3);
    } finally { view.app.unmount(); vi.unstubAllGlobals(); vi.useRealTimers(); }
  });
  it('picks the shown stack and refreshes the ground after acknowledgement', async () => {
    const row = { id: 21, revision: 3, name: 'Верёвка', quantity: 2 };
    calls.load.mockResolvedValue({ dump: true, items: [row], backpack: [], next: null });
    calls.submit.mockResolvedValue({ quantity: 1 });
    const view = mountView(WorldGround, () => ({ nodeId: 5, owner: 9, session: 1 }));
    try {
      await flushView();
      expect(viewText(view.root)).toContain('Верёвка × 2');
      calls.load.mockResolvedValue({ dump: true, items: [], backpack: [], next: null });
      findView(view.root, n => n.tag === 'button' && viewText(n) === 'Подобрать 1')!.props.onClick();
      await flushView();
      expect(calls.submit).toHaveBeenCalledWith('nodes/5/ground-pick', {inventory_id: 21, revision: 3, quantity: 1});
      expect(viewText(view.root)).toContain('Предмет в рюкзаке');
    } finally { view.app.unmount(); }
  });
  it('clears the previous success when another player wins the next pickup', async () => {
    const row = { id: 21, revision: 3, name: 'Верёвка', quantity: 2 };
    calls.load.mockResolvedValue({ dump: false, items: [row], backpack: [], next: null });
    calls.submit.mockResolvedValueOnce({ quantity: 1 }).mockResolvedValueOnce(undefined);
    const view = mountView(WorldGround, () => ({ nodeId: 5, owner: 9, session: 1 }));
    try {
      await flushView();
      for (let i = 0; i < 2; i++) {
        findView(view.root, n => n.tag === 'button' && viewText(n) === 'Подобрать 1')!.props.onClick();
        await flushView();
        expect(viewText(view.root).includes('Предмет в рюкзаке')).toBe(i === 0);
      }
    } finally { view.app.unmount(); }
  });
  it('distinguishes received, left and lost items and never links an old or revoked location', () => {
    const base = { version: 1, id: 'a', cursor: 9, server_time: 5, node_id: 7, world_id: 1, actor: null, node_name: 'Лес',
      items: [{ code: 'log', name: 'Бревно', quantity: 1 }] };
    for (const [type, message] of Object.entries({
      'world.item.found': 'В рюкзаке нашлось место', 'world.item.left': 'В рюкзаке не хватило места',
      'world.item.lost': 'в месте прибытия',
    })) {
      const current = parseActivity({ ...base, type, map_node_id: 7 });
      expect(current.map_node_id).toBe(7);
      expect(narrateActivity(current)).toContain(message);
      expect(narrateActivity(current)).toMatch(/бревно/i);
      expect(parseActivity({ ...base, type }).map_node_id).toBeUndefined();
      const revoked = parseActivity({ ...base, type, node_name: '', node_id: 1, map_node_id: null });
      expect(revoked.node_id).toBeUndefined();
      expect(revoked.map_node_id).toBeUndefined();
      expect(narrateActivity(revoked)).not.toContain('Лес');
    }
  });
  it('shows a disposal form only at the dump and submits the selected quantity and revision', async () => {
    const backpack = [{ id: 10, revision: 7, name: 'Доска', quantity: 4, slot: 2 }];
    calls.load.mockResolvedValue({ dump: true, items: [], backpack, next: null });
    const view = mountView(WorldGround, () => ({ nodeId: 12, owner: 9, session: 1 }));
    try {
      await flushView();
      findView(view.root, n => n.tag === 'select')!.props['onUpdate:value'](10);
      await flushView();
      findView(view.root, n => n.tag === 'input')!.props['onUpdate:value'](3);
      await flushView();
      findView(view.root, n => n.tag === 'form')!.props.onSubmit({ preventDefault() {} });
      await flushView();
      expect(calls.submit).toHaveBeenCalledWith('nodes/12/ground-drop', {inventory_id: 10, revision: 7, quantity: 3});
    } finally { view.app.unmount(); }
  });
  it('renders scavenging from the technical chronicle fact', () => {
    const event = parseActivity({ id: 'evt', cursor: 9, version: 1, type: 'world.dump.scavenged', server_time: 100,
      node_id: 11, world_id: 1, node_name: 'Общественная свалка', actor: { id: 9, name: 'demix' },
      items: [{ code: 'classic-plank', name: 'Доска', quantity: 2 }] });
    expect(narrateActivity(event)).toContain('demix перебрал вещи на общественной свалке');
  });
});

describe('scoped ground invalidation', () => {
  function liveView(dump = false) {
    vi.useFakeTimers();
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    const item = { id: 21, revision: 3, name: 'Верёвка', quantity: 2 };
    const off = vi.fn(), owner = ref(9);
    live.sub.mockReturnValue(off);
    live.ready.mockReturnValue(true);
    calls.load.mockResolvedValue({ dump, items: [item], backpack: [], next: 21 });
    const view = mountView(WorldGround, () => ({ compact: true, nodeId: 5, owner: owner.value, session: owner.value }));
    const args = () => live.sub.mock.calls.at(-1)!;
    const event = (revision: number) => args()[2]({ revision });
    return { ...view, off, owner, args, event };
  }
  afterEach(() => {
    live.ready.mockReturnValue(false);
    vi.unstubAllGlobals(); vi.useRealTimers();
  });
  it('only suspends HTTP on a confirmed lease and combines five hints, including the last pickup', async () => {
    const v = liveView();
    try {
      expect(v.args()[0]).toBe('ground');
      expect(v.args()[1]()).toEqual({ node: 5, after: 0 });
      v.event(1); await flushView();
      expect(viewText(v.root)).toContain('Верёвка');
      await vi.advanceTimersByTimeAsync(61000);
      expect(calls.load).toHaveBeenCalledTimes(1);
      v.event(1); // authorized renewal
      calls.load.mockResolvedValue({ dump: false, items: [], backpack: [], next: null });
      for (let r = 2; r <= 6; r++) v.event(r);
      await vi.advanceTimersByTimeAsync(500);
      expect(calls.load).toHaveBeenCalledTimes(2);
      expect(viewText(v.root)).toContain('нечего подобрать');
      v.args()[3](false);
      v.event(1);
      await vi.advanceTimersByTimeAsync(500);
      expect(calls.load).toHaveBeenCalledTimes(3);
      v.event(4); await vi.advanceTimersByTimeAsync(500);
      v.event(2); await vi.advanceTimersByTimeAsync(500);
      expect(calls.load).toHaveBeenCalledTimes(5);
    } finally { v.app.unmount(); }
  });
  it('fences old requests on revocation and account switch, and keeps pagination on HTTP', async () => {
    const v = liveView();
    try {
      v.event(1); await flushView();
      const previous = v.args();
      findView(v.root, n => n.tag === 'button' && viewText(n).includes('Следующие'))!.props.onClick();
      expect(v.off).toHaveBeenCalledTimes(1);
      expect(v.args()[1]()).toEqual({ node: 5, after: 21 });
      let finish!: (data: any) => void;
      calls.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      v.event(1); await flushView();
      expect(calls.load.mock.lastCall?.[2]).toBe(21);
      v.args()[3](true);
      expect(calls.load.mock.lastCall?.[1].aborted).toBe(true);
      finish({ items: [{ id: 3, name: 'Скрытый' }], backpack: [] });
      await flushView();
      expect(viewText(v.root)).not.toMatch(/Скрытый|Верёвка/);
      v.owner.value++; await flushView();
      previous[2]({ revision: 2 });
      expect(v.args()[1]().after).toBe(0);
      expect(calls.load).toHaveBeenCalledTimes(2);
    } finally { v.app.unmount(); }
  });
  it('keeps dump backpack reads and falls back on missing acknowledgement or error', async () => {
    const v = liveView(true);
    try {
      await vi.advanceTimersByTimeAsync(1000);
      expect(calls.load).toHaveBeenCalledTimes(1);
      v.event(1); await vi.advanceTimersByTimeAsync(500);
      expect(calls.load).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(15000);
      expect(calls.load).toHaveBeenCalledTimes(3);
      calls.load.mockRejectedValueOnce(new Error('offline'));
      v.event(2); await vi.advanceTimersByTimeAsync(16000);
      expect(calls.load).toHaveBeenCalledTimes(5);
    } finally { v.app.unmount(); }
  });
  it('coalesces a local receipt with its late wake and never resends the command', async () => {
    const v = liveView();
    try {
      v.event(1); await flushView();
      const old = v.args();
      calls.submit.mockResolvedValueOnce({ quantity: 1 });
      findView(v.root, n => n.tag === 'button' && viewText(n) === 'Подобрать 1')!.props.onClick();
      await flushView();
      old[2]({ revision: 2 });
      v.event(1);
      await vi.advanceTimersByTimeAsync(500);
      expect(calls.submit).toHaveBeenCalledTimes(1);
      expect(calls.load).toHaveBeenCalledTimes(2);
      expect(viewText(v.root)).toContain('Предмет в рюкзаке');
    } finally { v.app.unmount(); }
  });
  it('repairs a missed lease and a change arriving during an in-flight HTTP snapshot', async () => {
    const v = liveView();
    try {
      let finish!: (data: any) => void;
      calls.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
      v.event(1); v.event(2); await vi.advanceTimersByTimeAsync(500);
      expect(calls.load).toHaveBeenCalledTimes(1);
      finish({ dump: false, items: [], backpack: [] });
      await vi.advanceTimersByTimeAsync(500);
      expect(calls.load).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(78000);
      expect(calls.load).toHaveBeenCalledTimes(3);
    } finally { v.app.unmount(); }
  });
});
