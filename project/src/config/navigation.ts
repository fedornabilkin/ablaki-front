const home = { to: '/', title: 'Главная', icon: 'house' };
const world = { to: '/world', title: 'Мир', icon: 'mountain', account: true };
const users = { to: '/users', title: 'Участники', icon: 'users' };
const statistics = { to: '/statistic', title: 'Статистика', icon: 'trophy' };

export const navigation: { to: string; title: string; icon: string; account?: boolean }[] = [
  world, users, statistics,
  { to: '/exchange', title: 'Биржа', icon: 'exchange-alt' },
  { to: '/balance', title: 'История', icon: 'calendar-days', account: true },
  { to: '/transfer', title: 'Переводы', icon: 'arrow-right', account: true },
  { to: '/users/referrals', title: 'Рефералы', icon: 'link', account: true },
];

const craft = { to: '/world/workspace/recipes', title: 'Крафт', icon: 'hammer' };
export const playerTabs = [
  home, world,
  { to: '/world/character', title: 'Персонаж', icon: 'user' },
  { to: '/world/workspace/inventory', title: 'Рюкзак', icon: 'bag-shopping' },
  craft,
];
export const guestTabs = [
  home, users, statistics,
  { to: '/wiki', title: 'Справка', icon: 'question-circle' },
];

export function activeMobileTab(path: string, signedIn: boolean): string | undefined {
  const tabs = signedIn ? playerTabs : guestTabs;
  if (tabs.some(tab => tab.to === path)) return path;
  if (!signedIn) return;
  if (path === '/world/workspace' || path.startsWith('/world/workspace/')) return craft.to;
  if (path.startsWith(world.to + '/')) return world.to;
}

/** Match path segments, preferring a more specific section (e.g. referrals over members). */
export function activeNavigation(path: string): string | undefined {
  return navigation.filter(link => path === link.to || path.startsWith(`${link.to}/`))
    .sort((a, b) => b.to.length - a.to.length)[0]?.to;
}
export const notificationSections = [
  { link: '/notification', title: 'Список' },
  { link: '/notifications/settings', title: 'Настройки' },
];
export const games = [
  { to: '/games/five', title: '5 яблок', icon: 'apple-alt', description: 'Выбирайте яблоки, набирайте очки и первым достигните 21.', badge: 'До 21' },
  { to: '/games/orel', title: 'Орлянка', icon: 'coins', description: 'Выберите орла или решку, создайте свою игру или присоединитесь к чужой.', badge: '1 из 2' },
  { to: '/games/saper', title: 'Сапёр', icon: 'bomb', description: 'Пройдите пять рядов поля, выбирая безопасную клетку в каждом.', badge: '5 × 7' },
  { to: '/games/duel', title: 'Дуэль', icon: 'crosshairs', description: 'Сражение один на один, испытание силы тактики и удачи.', badge: '1 на 1' },
];
