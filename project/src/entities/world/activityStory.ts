import type { Activity } from '@/services/api/worldActivity';

const list = new Intl.ListFormat('ru', { style: 'long', type: 'conjunction' });
const plurals = new Intl.PluralRules('ru');
type CountForms = { one: string; few: string; many: string; two: string };
const counted = new Map<string, CountForms>([
  ['Камень', { one: 'камень', few: 'камня', many: 'камней', two: 'два' }],
  ['Бревно', { one: 'бревно', few: 'бревна', many: 'брёвен', two: 'два' }],
  ['Шкура', { one: 'шкура', few: 'шкуры', many: 'шкур', two: 'две' }],
]);
const materials = new Map([
  ['Железная руда', 'железной руды'], ['Руда', 'руды'], ['Уголь', 'угля'], ['Песок', 'песка'],
  ['Глина', 'глины'], ['Волокно', 'волокна'], ['Лечебная трава', 'лечебной травы'], ['Вода', 'воды'],
]);

function countedPhrase(quantity: number, forms: CountForms): string {
  const category = plurals.select(quantity);
  const word = category === 'one' ? forms.one : category === 'few' ? forms.few : forms.many;
  const smallNumbers: Record<number, string> = { 2: forms.two, 3: 'три', 4: 'четыре' };
  return `${smallNumbers[quantity] ?? quantity} ${word}`;
}

function describeResource(item: NonNullable<Activity['items']>[number]): string {
  const forms = counted.get(item.name);
  if (forms) return item.quantity === 1 ? forms.one : countedPhrase(item.quantity, forms);
  const material = materials.get(item.name);
  if (material) {
    if (item.quantity === 1) return item.name.toLocaleLowerCase('ru');
    const units = countedPhrase(item.quantity, { one: 'единица', few: 'единицы', many: 'единиц', two: 'две' });
    return `${units} ${material}`;
  }
  const name = `«${item.name || item.code}»`;
  return item.quantity === 1 ? name : `${name} (${item.quantity} ед.)`;
}

/** Narrate the visible fact in the historical present. Keep the same reading on replay. */
export function narrateActivity(event: Activity): string {
  const place = event.node_name ? `«${event.node_name}»` : '';
  const site = place ? `на участке ${place}` : 'на участке';
  const contents = list.format((event.items ?? []).map(describeResource));
  // Event IDs survive pagination, reconnects and changes to the delivery cursor.
  const alternate = Array.from(event.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2 === 1;
  switch (event.type) {
    case 'world.source.completed': {
      const who = event.actor?.name;
      const result = contents ? ` На этот раз добыча — ${contents}.` : '';
      if (!who) return `Работа ${site} завершена.${result}`;
      return (alternate
        ? `${who} заканчивает работу ${site}.`
        : `Работу ${site} завершает ${who}.`) + result;
    }
    case 'world.mining.completed':
      return (alternate
        ? `Из шахты${place ? ' ' + place : ''} поступает новая партия сырья.`
        : `В шахте${place ? ' ' + place : ''} готова очередная партия сырья.`) + (contents ? ` В ней — ${contents}.` : '');
    case 'world.construction.finished':
      if (!place) return 'Там, где шла стройка, теперь стоит новая постройка.';
      return alternate ? `Там, где шла стройка, теперь стоит ${place}.` : `Стройка подошла к концу. Так в мире появляется ${place}.`;
    case 'notification.created':
      return 'Пришло личное уведомление.';
    default:
      return 'В хронике появилась новая запись.';
  }
}
