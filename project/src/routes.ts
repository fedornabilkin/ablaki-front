import { demoPath, layouts, screens } from './entities/world/demoScreens';
import type { RouteRecordRaw } from 'vue-router';
import { legacyCraftLocation, workspaceSections } from './entities/world/workspaceNavigation';
const playerPage = () => import('./components/pages/player/PlayerPage.vue');
const workshop = () => import('./components/pages/craft/Workshop.vue');
const gameLobby = () => import('./components/pages/games/GameLobby.vue');
const history = () => import('./components/pages/user/History.vue');
const unavailable = () => import('./components/pages/Unavailable.vue');
const casinoRoutes: RouteRecordRaw[] = [
  ...['orel', 'saper', 'five'].map(kind => ({
    path: `casino/${kind}/:section(my)?`,
    component: kind === 'five' ? () => import('./components/pages/games/five/FiveLobby.vue') : gameLobby,
    meta: { casinoGame: kind },
  })),
  { path: 'casino/duel', component: () => import('./components/pages/games/duel/Duel.vue'), meta: { casinoGame: 'duel' }, children: [
    { path: '', component: () => import('./components/pages/games/duel/GamesPage.vue') },
    { path: 'my', component: () => import('./components/pages/games/duel/MyGamesPage.vue') },
  ] },
  ...['orel', 'saper', 'duel', 'five'].map(kind => ({
    path: `casino/${kind}/history`, component: () => import('./components/pages/games/GameHistoryPage.vue'),
    props: { kind }, meta: { casinoGame: kind },
  })),
];
export const routes: RouteRecordRaw[] = [
  { path: '/', component: () => import('./components/pages/Main.vue') },
  { path: '/archive', component: () => import('./components/pages/PageArchive.vue'), meta: { requiresAuth: true } },
  { path: '/archive/games', component: () => import('./components/pages/games/Games.vue'), meta: { requiresAuth: true } },
  { path: '/games/:kind(orel|saper|duel|five)?/:section(my|history)?', component: () => import('./components/pages/games/CasinoRedirect.vue'), meta: { requiresAuth: true } },
  { path: '/users', component: () => import('./components/pages/user/Members.vue') },
  { path: '/users/registration', component: () => import('./components/pages/user/Registration.vue') },
  { path: '/users/login', component: () => import('./components/pages/user/Login.vue') },
  { path: '/users/login-key/:key', component: () => import('./components/pages/user/loginKey.vue') },
  { path: '/users/logout', component: () => import('./components/pages/user/Logout.vue') },
  { path: '/users/profile', component: () => import('./components/pages/user/Profile.vue'), meta: { requiresAuth: true } },
  { path: '/notification', component: () => import('./components/pages/user/Notifications.vue'), meta: { requiresAuth: true } },
  { path: '/notifications/absence/:period([1-9][0-9]*)?', component: () => import('./components/pages/user/AbsenceReport.vue'), props: route => ({ period: route.params.period ? Number(route.params.period) : undefined }), meta: { requiresAuth: true } },
  { path: '/notifications/settings', component: () => import('./components/pages/user/NotificationSettings.vue'), meta: { requiresAuth: true } },
  { path: '/users/notification-settings', redirect: '/notifications/settings' },
  { path: '/users/referrals', component: () => import('./components/pages/user/Referrals.vue'), meta: { requiresAuth: true } },
  { path: '/statistic', component: () => import('./components/pages/Statistics.vue') },
  { path: '/top', redirect: '/statistic' },
  { path: '/wall/:login', alias: '/u/:login', component: () => import('./components/pages/user/Wall.vue') },
  ...['/forum', '/forum/my', '/forum/read/:theme_id'].map(path => ({
    path, component: () => import('./components/pages/forum/SquareForum.vue'), meta: { legacyForum: true, requiresAuth: path === '/forum/my' },
  })),
  { path: '/world/nodes/:id(\\d+)/forum', component: () => import('./components/pages/forum/SquareForum.vue'), children: [
    { path: '', name: 'square-topics', component: () => import('./components/pages/forum/Forum.vue'), props: route => ({ squareId: Number(route.params.id) }) },
    { path: 'my', name: 'square-my-topics', component: () => import('./components/pages/forum/Forum.vue'), props: route => ({ squareId: Number(route.params.id) }), meta: { requiresAuth: true } },
    { path: 'read/:theme_id(\\d+)', name: 'square-topic', component: () => import('./components/pages/forum/Read.vue'), props: route => ({ squareId: Number(route.params.id) }) },
  ] },
  { path: '/balance', component: history, meta: { requiresAuth: true } },
  { path: '/rating', component: history, meta: { requiresAuth: true } },
  { path: '/transfer', component: () => import('./components/pages/user/Transfers.vue'), meta: { requiresAuth: true } },
  // Preserve old URLs without presenting unconnected mock economies as live features.
  { path: '/craft', redirect: legacyCraftLocation, meta: { requiresAuth: true } },
  { path: '/city', component: () => import('./components/pages/city/City.vue'), meta: { requiresAuth: true } },
  { path: '/world', component: () => import('./components/pages/world/WorldPage.vue'), meta: { requiresAuth: true } },
  { path: '/world/camp', component: () => import('./components/pages/world/WorldAtlas.vue'), meta: { requiresAuth: true, hideBreadcrumbs: true } },
  { path: '/world/atlas/:id/:country?', component: () => import('./components/pages/world/WorldAtlas.vue'), meta: { requiresAuth: true, hideBreadcrumbs: true } },
  ...screens.flatMap(screen => layouts.map(layout => ({
    path: demoPath(screen.id, layout.id),
    component: playerPage,
    props: { page: screen.id, layout: layout.id },
    meta: { requiresAuth: true, hideBreadcrumbs: true, workspaceSection: screen.id === 'backpack' ? 'inventory' : undefined },
  }))),
  { path: '/world/character', component: playerPage, props: { page: 'character' }, meta: { requiresAuth: true, hideBreadcrumbs: true } },
  { path: '/world/nodes/:id', children: casinoRoutes, component: () => import('./components/pages/world/WorldPage.vue'), meta: { requiresAuth: true } },
    { path: '/world/storage/:id', component: () => import('./components/pages/world/WorldStoragePage.vue'), meta: { requiresAuth: true } },
    { path: '/world/equipment/:id/wear', component: () => import('./components/pages/world/WorldEquipmentWearPage.vue'), meta: { requiresAuth: true } },
    { path: '/world/workspace', redirect: to => ({ path: '/world/workspace/recipes', query: to.query, hash: to.hash }), meta: { requiresAuth: true } },
    { path: '/world/workspace/legacy-inventory', component: workshop, meta: { requiresAuth: true, workspaceSection: 'inventory' } },
    { path: '/world/workspace/catalog', component: workshop, meta: { requiresAuth: true, workspaceSection: 'recipes' } },
    ...workspaceSections.map((section): RouteRecordRaw => {
      const page = section.id === 'inventory' ? 'backpack' : section.id === 'recipes' ? 'craft' : undefined;
      return {
        path: `/world/workspace/${section.id}`,
        component: page ? playerPage : workshop,
        props: page ? { page } : false,
        meta: { requiresAuth: true, workspaceSection: section.id, hideBreadcrumbs: !!page },
      };
    }),
    { path: '/world/workspace/:id(\\d+)', component: () => import('./components/pages/world/WorldWorkspace.vue'), meta: { requiresAuth: true } },
    { path: '/world/recovery', component: () => import('./components/pages/world/WorldRecovery.vue'), meta: { requiresAuth: true } },
  { path: '/chat/:rest(.*)*', component: unavailable },
  { path: '/balance/pay', redirect: '/balance' },
  { path: '/wiki', component: () => import('./components/pages/Wiki.vue') },
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('./components/pages/PageNotFound.vue'), meta: { hideBreadcrumbs: true } },
];
