import type { RouteLocationNormalized } from 'vue-router';
import { workspaceNode, workspaceQuery } from '@/entities/world/workspaceNavigation';

// Carry only a world object ID. Storage, equipment and forum topic IDs are separate namespaces.
export function archiveLocation(route: Pick<RouteLocationNormalized, 'path' | 'params' | 'query'>) {
  const value = /^\/world\/(?:atlas|nodes)\//.test(route.path) ? route.params.id
    : route.path.startsWith('/world/workspace/') ? route.params.id ?? route.query.node : undefined;
  return { path: '/archive', query: workspaceQuery(workspaceNode(value)) };
}

export function archiveSections(home: number | null, current?: number) {
  return [
    { title: 'Прежние страницы', links: [
      { title: 'Персонаж', icon: 'user', to: '/world/character?objects_page=1', hint: 'Навыки, владения и хранилища' },
      { title: 'Рюкзак', icon: 'bag-shopping', to: '/world/workspace/legacy-inventory', hint: 'Инвентарь, контейнеры и перенос вещей' },
      { title: 'Крафт', icon: 'hammer', to: '/world/workspace/catalog', hint: 'Каталог рецептов и материалы' },
      { title: 'Мир', icon: 'globe', to: '/world', hint: 'Карта мира и прежние страницы нод' },
    ] },
    { title: 'Объекты и мастерская', links: [
      ...(current && current !== home ? [
        { title: 'Текущий объект', icon: 'map', to: `/world/nodes/${current}`, hint: 'Открыть прежнюю страницу объекта' },
      ] : []),
      ...(home ? [
        { title: 'Моя стоянка', icon: 'tent', to: `/world/nodes/${home}`, hint: 'Постройки и управление стоянкой' },
        { title: 'Изготовление', icon: 'toolbox', to: `/world/workspace/${home}`, hint: 'Мастерская на моей стоянке' },
      ] : []),
      { title: 'Карта рецептов', icon: 'cubes', to: '/world/workspace/map', hint: 'Связи предметов и ремёсел' },
      { title: 'История крафта', icon: 'clock', to: '/world/workspace/history', hint: 'Получение и расход предметов' },
      { title: 'Восстановление вещей', icon: 'rotate', to: '/world/recovery', hint: 'Список вещей, доступных для возврата' },
    ] },
    { title: 'Другие разделы', links: [
      { title: 'События за время отсутствия', icon: 'calendar-days', to: '/notifications/absence', hint: 'Сводка с прошлого визита' },
      { title: 'Город', icon: 'city', to: '/city', hint: 'Отдельная игра. Прогресс хранится в этом браузере' },
      { title: 'Игры', icon: 'dice', to: '/archive/games', hint: 'Старый список игр казино' },
      { title: 'Форум', icon: 'comments', to: '/forum', hint: 'Обсуждения на площади' },
      { title: 'Мои темы', icon: 'comment', to: '/forum/my', hint: 'Свои обсуждения на форуме' },
      { title: 'Справка', icon: 'question-circle', to: '/wiki', hint: 'Справочник по игре' },
    ] },
  ];
}
