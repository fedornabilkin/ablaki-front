import { scrollBehavior } from '../src/services/scrollBehavior';
import { describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { demoPath, layouts, screens } from '../src/entities/world/demoScreens';
import { routes } from '../src/routes';
import WorldPage from '../src/components/pages/world/WorldPage.vue';
import NotificationSettings from '../src/components/pages/user/NotificationSettings.vue';
import Notifications from '../src/components/pages/user/Notifications.vue';
import { legacyCraftLocation, workspaceNode } from '../src/entities/world/workspaceNavigation';
vi.mock('../src/components/pages/world/WorldPage.vue', () => ({ default: { name: 'WorldRouteScreen' } }));
vi.mock('../src/components/pages/user/NotificationSettings.vue', () => ({ default: { name: 'NotificationSettings' } }));
vi.mock('../src/components/pages/user/Notifications.vue', () => ({ default: { name: 'Notifications' } }));
const router = createRouter({ history: createMemoryHistory(), routes });
describe('portal route access', () => {
  it('links all nine named demos to the authenticated session', () => {
    const paths = new Set<string>();
    for (const screen of screens) {
      expect(new Set(screen.names).size).toBe(3);
      for (const layout of layouts) {
        const path = demoPath(screen.id, layout.id);
        paths.add(path);
        const target = router.resolve(path + '?node=17&recipe_id=2');
        expect(target.matched[0].props.default).toEqual({ page: screen.id, layout: layout.id });
        expect(target.meta.requiresAuth).toBe(true);
        expect(target.meta.workspaceSection).toBe(screen.id === 'backpack' ? 'inventory' : undefined);
      }
    }
    expect(paths.size).toBe(9);
  });
  it.each([
    ['/world/character', 'character'],
    ['/world/workspace/inventory', 'backpack'],
    ['/world/workspace/recipes', 'craft'],
  ])('opens %s in the player layout without a demo switcher', (path, page) => {
    const target = router.resolve(path + '?node=17&recipe_id=2#inventory');
    expect(target.meta).toMatchObject({requiresAuth: true, hideBreadcrumbs: true});
    expect(target.matched[0].props.default).toEqual({page});
    expect(target.query).toEqual({node: '17', recipe_id: '2'});
    expect(target.hash).toBe('#inventory');
  });
  it('leaves the standalone catalogue available before joining a camp', () => {
    const target = router.resolve('/world/workspace/catalog?node=17');
    expect(target.meta).toMatchObject({requiresAuth: true, workspaceSection: 'recipes'});
    expect(target.matched[0].components!.default).toBe(router.resolve('/world/workspace/map').matched[0].components!.default);
  });
  it('preserves the viewport between atlas levels, respecting history restoration', () => {
    const home = router.resolve('/world/camp'), level = router.resolve('/world/atlas/4');
    expect(scrollBehavior(level, home, null)).toBe(false);
    expect(scrollBehavior(router.resolve('/world/atlas/9'), level, null)).toBe(false);
    expect(scrollBehavior(home, level, { top: 100 })).toEqual({ top: 100 });
    expect(scrollBehavior(level, router.resolve('/world'), null)).toEqual({ top: 0 });
  });
  it('protects the real camps and all atlas levels with the session guard', () => {
    const preview = router.resolve('/world/camp');
    expect(preview.matched[0].path).toBe('/world/camp');
    expect(preview.meta.requiresAuth).toBe(true);
    for (const path of ['/world/atlas/1', '/world/atlas/1/severia']) {
      expect(router.resolve(path).meta.requiresAuth).toBe(true);
    }
  });
  it('uses the not-found page for retired exchange and demo routes', () => {
    for (const url of ['/exchange', '/exchange/my', '/exchange/history?page=2', '/exchange/shop', '/city/demo',
      '/demo', '/demo/settlement?node=10', '/demo/workshop', '/demo/islands']) {
      expect(router.resolve(url).name).toBe('not-found');
    }
  });
  it.each([['/notification', Notifications], ['/notifications/settings', NotificationSettings]] as const)('opens %s behind the session guard', async (path, component) => {
    const resolved = router.resolve(path);
    expect(resolved.meta.requiresAuth).toBe(true);
    const load = resolved.matched[0].components!.default as () => Promise<{ default: unknown }>;
    expect((await load()).default).toBe(component);
    expect(router.resolve('/users/notification-settings').matched[0].redirect).toBe('/notifications/settings');
  });
  it.each(['/world', '/world/nodes/21'])('opens the interactive world screen at %s', async path => {
    const resolved = router.resolve(path);
    expect(resolved.meta.requiresAuth).toBe(true);
    const load = resolved.matched[0].components!.default as () => Promise<{ default: { __name: string } }>;
    expect((await load()).default).toBe(WorldPage);
  });
  it('keeps the old craft address as an authenticated redirect', () => {
    expect(router.resolve('/craft').meta.requiresAuth).toBe(true);
    expect(router.resolve('/craft').matched[0].redirect).toBe(legacyCraftLocation);
    expect(router.resolve('/forum').meta.hideBreadcrumbs).toBeUndefined();
  });
  it.each(['inventory', 'recipes', 'map', 'history'])('opens the distinct workspace section %s', section => {
    const resolved = router.resolve(`/world/workspace/${section}`);
    expect(resolved.meta.requiresAuth).toBe(true);
    expect(resolved.meta.workspaceSection).toBe(section);
    expect(resolved.params.id).toBeUndefined();
  });
  it('keeps numeric workspace routes for manufacturing in a specific object', () => {
    expect(router.resolve('/world/workspace/12').params.id).toBe('12');
    expect(router.resolve('/world/workspace/12').meta.workspaceSection).toBeUndefined();
    expect(router.resolve('/world/workspace/missing').matched[0].path).toContain('pathMatch');
  });
  it('preserves old recipe and object links without admitting malformed node IDs', () => {
    expect(legacyCraftLocation({ query: { item: '17' }, hash: '' })).toEqual({ path: '/world/workspace/map', query: { item: '17' }, hash: '' });
    expect(legacyCraftLocation({ query: { node: '12', recipe_id: '5' }, hash: '#recipe' })).toEqual({ path: '/world/workspace/12', query: { recipe_id: '5' }, hash: '#recipe' });
    expect(legacyCraftLocation({ query: { tab: 'history' }, hash: '' }).path).toBe('/world/workspace/history');
    expect(workspaceNode('12/nope')).toBeUndefined();
    expect(workspaceNode(['12'])).toBeUndefined();
    expect(workspaceNode('99999999999')).toBeUndefined();
  });
  it.each(['/world/character', '/world/storage/21', '/world/workspace/21', '/world/workspace/inventory', '/world/equipment/21/wear', '/world/recovery', '/forum/my', '/users/profile', '/users/referrals', '/balance', '/rating', '/transfer', '/games', '/games/five', '/games/five/my', '/games/five/history', '/games/duel/history', '/games/orel/history', '/games/orel', '/games/orel/my', '/games/saper', '/games/saper/my', '/games/saper/history'])('requires a verified session for %s', path => {
    expect(router.resolve(path).matched.some(record => record.meta.requiresAuth)).toBe(true);
  });
  it.each(['/', '/forum', '/forum/read/1', '/users', '/wall/preview', '/statistic'])('allows public discovery of %s', path => {
    const resolved = router.resolve(path);
    expect(resolved.matched.length).toBeGreaterThan(0);
    expect(resolved.matched.some(record => record.meta.requiresAuth)).toBe(false);
    expect(resolved.matched[0].path).not.toContain('pathMatch');
  });
  it.each(['orel', 'saper', 'duel', 'five'])('opens %s inside the casino object for every game section', kind => {
    for (const suffix of ['', '/my', '/history']) {
      const match = router.resolve(`/world/nodes/23/casino/${kind}${suffix}`);
      expect(match.matched[0].path).toBe('/world/nodes/:id');
      expect(match.meta).toMatchObject({ requiresAuth: true, casinoGame: kind });
    }
  });
  it('opens the topics, personal list and conversation inside the selected square', () => {
    for (const [suffix, name, auth] of [['', 'square-topics', false], ['/my', 'square-my-topics', true], ['/read/86', 'square-topic', false]] as const) {
      const match = router.resolve('/world/nodes/28/forum' + suffix);
      expect(match.name).toBe(name);
      expect(match.params.id).toBe('28');
      expect(Boolean(match.meta.requiresAuth)).toBe(auth);
      expect(router.resolve('/forum' + suffix).meta.legacyForum).toBe(true);
    }
  });
  it('does not attach the orlyanka history to saper', () => {
    expect(router.resolve('/games/saper/history').matched[0].redirect).toBeUndefined();
    expect(router.resolve('/games/saper/history').meta.requiresAuth).toBe(true);
  });
});

describe('list navigation scroll', () => {
  it('keeps scroll when filters or pagination change on the same page', () => {
    expect(scrollBehavior(router.resolve('/users?q=alice'), router.resolve('/users?page=5'), null)).toBe(false);
    expect(scrollBehavior(router.resolve('/games?kon=5'), router.resolve('/games?kon=10'), null)).toBe(false);
  });
  it('restores browser history and scrolls a different page to the top', () => {
    const saved = { left: 0, top: 725 };
    expect(scrollBehavior(router.resolve('/users'), router.resolve('/users?page=2'), saved)).toEqual(saved);
    expect(scrollBehavior(router.resolve('/users'), router.resolve('/forum'), null)).toEqual({ top: 0 });
  });
});
