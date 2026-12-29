export const screens = [
  { id: 'character', title: 'Персонаж', icon: 'user', names: ['Профиль','Сводка','Задания'] },
  { id: 'backpack', title: 'Рюкзак', icon: 'bag-shopping', names: ['Сетка','Категории','Осмотр'] },
  { id: 'craft', title: 'Крафт', icon: 'hammer', names: ['Каталог','Ремёсла','Верстак'] },
] as const;
export type DemoScreen = typeof screens[number]['id'];
export const layouts = [
  { id: 1, icon: 'cubes' },
  { id: 2, icon: 'list-check' },
  { id: 3, icon: 'bullseye' },
] as const;
export type DemoLayout = typeof layouts[number]['id'];
export const demoPath = (page: DemoScreen, layout: DemoLayout) => `/demo/${page}/${layout}`;
