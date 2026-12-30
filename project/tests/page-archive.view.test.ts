import { reactive } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { describe, expect, it, vi } from 'vitest';
import { archiveLocation, archiveSections } from '@/config/pageArchive';
import { routes } from '@/routes';
import { breadcrumbs } from '@/services/breadcrumbs';
import { layouts, screens, demoPath } from '@/entities/world/demoScreens';
import { clientView, findView, flushView, mountView } from './helpers/clientView';
import PageArchive from '@/components/pages/PageArchive.vue';
import DemoLinks from '@/components/DemoLinks.vue';

const router = createRouter({ history: createMemoryHistory(), routes });
const state = reactive({ auth: { revision: 1 } });
const start = vi.hoisted(() => vi.fn());
vi.mock('@/services/api/simpleWorld', () => ({ startState: start }));
vi.mock('vuex', () => ({ useStore: () => ({ state, getters: { 'auth/user': { id: 8 } } }) }));
vi.mock('vue-router', async original => ({
  ...await original<typeof import('vue-router')>(), useRoute: () => ({ query: {} }),
}));
clientView(PageArchive, 'components/pages/PageArchive.vue');
clientView(DemoLinks, 'components/DemoLinks.vue');

describe('archive navigation', () => {
  it('keeps the previous layouts and standalone screens reachable with their own guards', () => {
    const links = archiveSections(21, 22).flatMap(section => section.links.map(link => link.to));
    expect(new Set(links).size).toBe(links.length);
    expect(links).toEqual(expect.arrayContaining([
      '/world/character?objects_page=1', '/world/workspace/catalog', '/world/workspace/legacy-inventory',
      '/world', '/world/nodes/21', '/world/nodes/22', '/world/workspace/21', '/world/recovery',
      '/city', '/notifications/absence', '/archive/games',
    ]));
    for (const to of ['/archive', ...links]) {
      const resolved = router.resolve(to);
      expect(resolved.name, to).not.toBe('not-found');
      if (!['/wiki', '/forum'].includes(to)) expect(resolved.meta.requiresAuth, to).toBe(true);
    }
    const bag = router.resolve('/world/workspace/legacy-inventory').matched[0];
    expect(bag.meta.workspaceSection).toBe('inventory');
    expect(bag.components!.default).toBe(router.resolve('/world/workspace/catalog').matched[0].components!.default);
    expect(bag.components!.default).not.toBe(router.resolve('/world/workspace/inventory').matched[0].components!.default);
    expect(breadcrumbs('/archive/games')[1].to).toBe('/archive');
    expect(breadcrumbs('/notifications/absence/9')[1].to).toBe('/notification');
  });
  it('passes only the selected object and never treats other IDs as world nodes', () => {
    const target = (path: string) => router.resolve(archiveLocation(router.resolve(path))).href;
    for (const path of ['/world/atlas/15?camera=2&extra=a#map', '/world/nodes/15', '/world/workspace/15', '/world/workspace/map?node=15']) {
      expect(target(path)).toBe('/archive?node=15');
    }
    for (const path of ['/world/atlas/0', '/world/nodes/abc', '/world/storage/15', '/world/equipment/15/wear', '/world/workspace/map?node=15&node=3', '/users/login-key/15']) {
      expect(target(path)).toBe('/archive');
    }
    expect(archiveSections(15, 15).flatMap(section => section.links).filter(link => link.to === '/world/nodes/15')).toHaveLength(1);
  });
  it('renders all demos and keeps stale campsite links out of another session', async () => {
    let finish!: (node: {id: number}) => void;
    start.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 29 });
    const { app, root } = mountView(PageArchive);
    const link = (to: string) => findView(root, n => n.tag === 'a' && n.props.to === to);
    try {
      for (const page of screens) for (const layout of layouts) expect(link(demoPath(page.id, layout.id))).toBeTruthy();
      state.auth.revision++;
      await flushView();
      finish({ id: 12 });
      await flushView();
      expect(link('/world/nodes/12')).toBeUndefined();
      expect(link('/world/workspace/12')).toBeUndefined();
      expect(link('/world')).toBeTruthy();
      state.auth.revision++;
      await flushView();
      expect(link('/world/nodes/29')).toBeTruthy();
      expect(link('/world/workspace/29')).toBeTruthy();
    } finally { app.unmount(); }
  });
});
