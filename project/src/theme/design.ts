import { ref } from 'vue';

export const designs = [
  { id: 'compact', name: 'Компактный', detail: 'Иконки и плотные списки' },
  { id: 'panorama', name: 'Панорама', detail: 'Пейзаж и просторные карточки' },
  { id: 'columns', name: 'Колонки', detail: 'Боковая лента на широком экране' },
] as const;
export type Design = typeof designs[number]['id'];
const preference = 'ablakin.design';

function readDesign(): Design {
  try {
    const saved = localStorage.getItem(preference);
    return designs.find(option => option.id === saved)?.id ?? designs[0].id;
  } catch {
    return designs[0].id;
  }
}

export const currentDesign = ref(readDesign());

export function selectDesign(id: Design) {
  currentDesign.value = id;
  try { localStorage.setItem(preference, id); } catch { /* The choice still applies on this page. */ }
}
