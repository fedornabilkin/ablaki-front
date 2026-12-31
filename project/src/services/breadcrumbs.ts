export interface Crumb { title: string; to?: string }
const sections: Record<string, string> = { games: 'Игры', users: 'Участники', forum: 'Форум', balance: 'История счёта', rating: 'Рейтинг', transfer: 'Переводы', statistic: 'Статистика', wiki: 'Вики', chat: 'Чат', craft: 'Мастерская', city: 'Город', world: 'Мир' };
const games: Record<string, string> = { orel: 'Орлянка', saper: 'Сапёр', duel: 'Дуэль', five: '5 яблок' };
export function breadcrumbs(path: string, params: Record<string, unknown> = {}): Crumb[] {
  const parts = path.split('/').filter(Boolean);
  const result: Crumb[] = [{ title: 'Главная', to: '/' }];
  if (!parts.length) return [{ title: 'Главная' }];
  if (path === '/archive') return [...result, { title: 'Архив страниц' }];
  if (path === '/archive/games') return [...result, { title: 'Архив страниц', to: '/archive' }, { title: 'Игры' }];
  if (parts[0] === 'notifications' && parts[1] === 'absence') return [...result, { title: 'Уведомления', to: '/notification' }, { title: 'За время отсутствия' }];
  if (path === '/notification') return [...result, { title: 'Уведомления' }];
  if (path === '/notifications/settings') return [...result, { title: 'Уведомления', to: '/notification' }, { title: 'Настройки' }];
  if (parts[0] === 'wall' || (parts[0] === 'u' && parts.length === 2)) result.push({ title: 'Участники', to: '/users' }, { title: String(params.login ?? 'Профиль') });
  else {
    result.push({ title: sections[parts[0]] ?? 'Страница не найдена', to: '/' + parts[0] });
    if (parts[0] === 'world' && parts[1] === 'nodes' && parts[3] === 'casino' && games[parts[4]]) {
      const nodePath = parts.slice(0, 3).join('/');
      result.push({ title: 'Казино', to: '/' + nodePath }, { title: games[parts[4]], to: '/' + parts.slice(0, 5).join('/') });
      if (parts[5]) result.push({ title: parts[5] === 'my' ? 'Мои игры' : 'История' });
    } else if (parts[0] === 'world' && parts[1] === 'nodes' && parts[3] === 'forum') {
      const square = '/world/nodes/' + parts[2];
      result.push({ title: 'Площадь', to: square }, { title: 'Разговоры', to: square + '/forum' });
      if (parts[4]) result.push({ title: parts[4] === 'my' ? 'Мои темы' : 'Тема №' + params.theme_id });
    } else if (parts[0] === 'world' && parts[1]) result.push({ title: ({ nodes: `Объект №${params.id ?? parts[2] ?? ''}`, storage: 'Хранилище', workspace: 'Мастерская', recovery: 'Восстановление вещей', equipment: 'Оборудование' } as Record<string, string>)[parts[1]] ?? 'Мир' });
    else if (parts[0] === 'games' && games[parts[1]]) {
      result.push({ title: games[parts[1]], to: '/games/' + parts[1] });
      if (parts[2]) result.push({ title: parts[2] === 'my' ? 'Мои игры' : 'История' });
    } else if (parts[0] === 'forum' && parts[1]) result.push({ title: parts[1] === 'my' ? 'Мои темы' : 'Тема №' + String(params.theme_id ?? '') });
    else if (parts[0] === 'users' && parts[1]) result.push({ title: ({ profile: 'Профиль', 'notification-settings': 'Настройки уведомлений', referrals: 'Рефералы', login: 'Вход', 'login-key': 'Вход', logout: 'Выход', registration: 'Регистрация' } as Record<string, string>)[parts[1]] ?? 'Профиль' });
  }
  delete result[result.length - 1].to;
  return result;
}
