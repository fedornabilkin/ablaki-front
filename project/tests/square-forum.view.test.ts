import { beforeEach, expect, it, vi } from 'vitest';
import { defineComponent, h, reactive } from 'vue';
import SquareForum from '../src/components/pages/forum/SquareForum.vue';
import { clientView, findView, flushView, mountView } from './helpers/clientView';

const calls = vi.hoisted(() => ({ load: vi.fn(), replace: vi.fn() }));
const bookmark = { path: '/forum/read/86', fullPath: '/forum/read/86?page=2#reply', query: { page: '2' },
  hash: '#reply', params: {} as { id?: string }, meta: { legacyForum: true }, name: '' };
const route = reactive({ ...bookmark });
vi.mock('vue-router', () => ({ useRoute: () => route, useRouter: () => ({ replace: calls.replace }) }));
vi.mock('../src/services/api/world', () => ({ loadCitySquare: calls.load }));
vi.mock('../src/components/RequestState.vue', () => ({ default: defineComponent({
  props: ['loading', 'error'], setup: (props, { slots }) => () => h('section', props.error || (props.loading ? '' : slots.default?.())),
}) }));
clientView(SquareForum, 'components/pages/forum/SquareForum.vue');
const square = { id: 21, cityId: 3, name: 'Площадь', cityName: 'Североград' };
beforeEach(() => { vi.resetAllMocks(); Object.assign(route, bookmark); });

it('takes a bookmarked topic to the public square with its page and anchor', async () => {
  calls.load.mockResolvedValue(square);
  const view = mountView(SquareForum);
  try {
    await flushView();
    expect(calls.load).toHaveBeenCalledWith(undefined);
    expect(calls.replace).toHaveBeenCalledWith({ path: '/world/nodes/21/forum/read/86', query: { page: '2' }, hash: '#reply' });
  } finally { view.app.unmount(); }
});

it('hides the previous conversation when the next object is unavailable', async () => {
  Object.assign(route, { path: '/world/nodes/21/forum', fullPath: '/world/nodes/21/forum', meta: {}, params: { id: '21' } });
  calls.load.mockResolvedValueOnce(square).mockRejectedValueOnce(new Error('missing'));
  const view = mountView(SquareForum);
  try {
    await flushView();
    expect(findView(view.root, n => n.tag === 'a' && n.props.to === '/world/nodes/21')).toBeTruthy();
    route.params.id = '33';
    await flushView();
    expect(calls.load).toHaveBeenCalledWith(33);
    expect(findView(view.root, n => n.tag === 'nav')).toBeUndefined();
    expect(calls.replace).not.toHaveBeenCalled();
  } finally { view.app.unmount(); }
});
