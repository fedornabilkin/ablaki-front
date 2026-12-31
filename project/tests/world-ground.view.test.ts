import { afterEach, describe, expect, it, vi } from 'vitest';
import { h, ref } from 'vue';
import WorldGround from '../src/components/pages/world/WorldGround.vue';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';
import { narrateActivity } from '../src/entities/world/activityStory';
import { parseActivity } from '../src/services/api/worldActivity';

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
