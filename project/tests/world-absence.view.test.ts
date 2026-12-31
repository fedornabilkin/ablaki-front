import { h, ref } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import WorldAbsence from '../src/components/pages/world/WorldAbsence.vue';
import { absenceGroups, story } from '../src/entities/world/absenceStory';
import { parseAbsence } from '../src/services/api/worldAbsence';
import { clientView, findView, flushView, mountView, viewText } from './helpers/clientView';

const calls = vi.hoisted(() => ({ load: vi.fn(), read: vi.fn() }));
vi.mock('../src/services/api/worldAbsence', async original => ({
  ...await original<typeof import('../src/services/api/worldAbsence')>(), loadAbsence: calls.load, readAbsence: calls.read,
}));
vi.mock('naive-ui', () => ({
  NButton: { setup: (_: unknown, { slots, attrs }: any) => () => h('button', attrs, slots.default?.()) },
}));
clientView(WorldAbsence, 'components/pages/world/WorldAbsence.vue');
afterEach(() => vi.resetAllMocks());

const fact = { id: '1.9', section: 'personal', at: 400, game_at: 400, kind: 'source_completed', node_id: 8, place: 'Шахта',
  area_id: 8, area: 'Шахта', supplement: false, items: [{ code: 'ore', name: 'Руда', quantity: 3 }], earned_cr: '0.0123', experience: 2 };
const dto = { period: { id: 3, start: 100, end: 500, read: false }, total: 1, items: [fact], next: null, newer: null, older: null, version: [9, 0],
  character: { server_time: 510, phase: 'rest', doses: 1, until: 900, job_id: 8, job: 'Шахта', employer: 'Семен' } };

describe('absence report', () => {
  it('explains an empty report without marking anything as read', async () => {
    calls.load.mockResolvedValueOnce(null);
    const view = mountView(WorldAbsence, () => ({ session: 1, owner: 10 }));
    try {
      expect(viewText(view.root)).toContain('Загружаем сводку');
      await flushView();
      expect(viewText(view.root)).toContain('Сводки за время отсутствия пока нет');
      expect(calls.read).not.toHaveBeenCalled();
    } finally { view.app.unmount(); }
  });
  it('groups facts by game day, site and kind and preserves fractional wages and earned experience', () => {
    const p = parseAbsence({ ...dto, items: [fact, { ...fact, id: '1.8' }, { ...fact, id: '1.7', game_at: 100000 }] })!;
    const grouped = absenceGroups(p.entries);
    expect(grouped).toHaveLength(2);
    expect(grouped[0].totals).toBe('Руда × 6 · +0.0246 Cr · +4 опыта');
    expect(parseAbsence({ period: null })).toBeNull();
    expect(() => parseAbsence({ ...dto, items: [{ ...fact, earned_cr: 0.1 }] })).toThrow();
  });
  it('keeps a personal find readable after access to its location is revoked', () => {
    const row = { ...fact, section: 'personal', node_id: null, place: null, kind: 'world.item.found',
      event: { version: 1, cursor: 9, items: [{ code: 'ore', name: 'Руда', quantity: 1 }] } };
    expect(story(parseAbsence({ ...dto, items: [row] })!.entries[0])).toContain('Путник заметил находку в пути');
  });
  it('opens the actual Atlas location from a left item, with no link for a revoked place', async () => {
    const kind = 'world.item.left';
    const event = { type: kind, version: 1, cursor: 9, server_time: 400, world_id: 1, id: 'a', actor: null, items: fact.items };
    const seen = { ...fact, kind, event: { ...event, node_id: 8, node_name: fact.place } };
    const hidden = { ...fact, id: '2.10', node_id: null, place: null, area: null, area_id: null, kind, event };
    calls.load.mockResolvedValueOnce(parseAbsence({ ...dto, total: 2, items: [seen, hidden] }));
    const view = mountView(WorldAbsence, () => ({ session: 1, owner: 11 }));
    try {
      await flushView();
      expect(viewText(view.root)).toContain('В рюкзаке не хватило места');
      expect(viewText(view.root).match(/На карте/g)).toHaveLength(1);
      expect(findView(view.root, n => n.tag === 'a' && n.props.to === '/world/atlas/8')).toBeDefined();
    } finally { view.app.unmount(); }
  });
  it('requires an explicit receipt and fetches subsequent pages from the same period', async () => {
    const first = parseAbsence({ ...dto, total: 2, next: '9.0.400.1.9' })!;
    const second = parseAbsence({ ...dto, total: 2, items: [{ ...fact, id: '1.8', supplement: true }] })!;
    calls.load.mockResolvedValueOnce(first).mockResolvedValueOnce(second).mockResolvedValueOnce({ ...second, read: true });
    const view = mountView(WorldAbsence, () => ({ session: 2, owner: 10 }));
    const button = (label: string) => findView(view.root, n => n.tag === 'button' && viewText(n) === label);
    try {
      await flushView();
      expect(calls.read).not.toHaveBeenCalled();
      expect(viewText(view.root)).toContain('Шахта');
      button('Показать ещё')!.props.onClick();
      await flushView();
      expect(calls.load).toHaveBeenLastCalledWith(expect.anything(), 3, first.next);
      expect(viewText(view.root)).toContain('Дополнение');
      button('Отметить прочитанным')!.props.onClick();
      await flushView();
      expect(calls.read).toHaveBeenCalledWith(3, [9, 0], expect.anything());
      expect(button('Открыть прочитанную сводку')).toBeTruthy();
    } finally { view.app.unmount(); }
  });
  it('discards a delayed response after changing accounts', async () => {
    let finish!: (value: unknown) => void;
    calls.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(null);
    const owner = ref(10);
    const view = mountView(WorldAbsence, () => ({ session: owner.value, owner: owner.value }));
    try {
      await flushView(); owner.value = 20; await flushView();
      finish(parseAbsence(dto)); await flushView();
      expect(viewText(view.root)).not.toContain('Шахта');
    } finally { view.app.unmount(); }
  });
});
