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

export function opportunityLink(type: string): string | undefined {
  switch (type) {
    case 'world.build.hiring': return 'Посмотреть условия стройки';
    case 'world.repair.hiring': return 'Посмотреть условия ремонта';
    case 'world.mine.stock-arrived': return 'Посмотреть запасы склада';
    case 'world.canteen.serving': return 'Посмотреть меню столовой';
    case 'world.sale.listed': return 'Посмотреть товары и цены';
  }
}

function priceText(amount: string): string {
  return amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace('.', ',') + ' Cr';
}

/** Narrate the visible fact in the historical present. Keep the same reading on replay. */
export function narrateActivity(event: Activity): string {
  const place = event.node_name ? `«${event.node_name}»` : '';
  const site = place ? `на участке ${place}` : 'на участке';
  const contents = list.format((event.items ?? []).map(describeResource));
  // Event IDs survive pagination, reconnects and changes to the delivery cursor.
  const alternate = Array.from(event.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2 === 1;
  switch (event.type) {
    case 'world.dump.scavenged':
      return `${event.actor?.name || 'Кто-то'} побирается на общественной свалке. Сегодняшняя добыча — ${contents}.`;
    case 'world.item.found':
      return `${place ? 'У объекта ' + place : 'В пути'} вам попадается находка. В рюкзак отправляется ${contents}.`;
    case 'world.item.left':
      return `${place ? 'У объекта ' + place : 'В пути'} вам попадается ${contents}. В рюкзаке тесно, и находка остаётся на земле.`;
    case 'world.item.lost':
      return `${place ? 'По дороге к объекту ' + place : 'В пути'} из полного рюкзака выпадает ${contents}. Вещь осталась у места прибытия.`;
    case 'world.character.arrived':
    case 'world.character.departed': {
      const who = event.actor?.name || 'Персонаж';
      const camp = /^стоянка(\s.*|$)/iu.exec(event.node_name ?? '');
      const location = camp ? `стоянку${camp[1]}` : `локацию${place ? ' ' + place : ''}`;
      if (event.type === 'world.character.departed') return `${who} покидает ${location}.`;
      return `${who} приходит ${camp ? 'на' : 'в'} ${location}.`;
    }
    case 'world.build.hiring':
    case 'world.repair.hiring': {
      const location = place ? ` ${place}` : '';
      const opening = event.type === 'world.build.hiring' ? `На стройплощадке${location} открыли набор помощников.`
        : `Для ремонта объекта${location} понадобились помощники.`;
      const pay = event.labor_budget ? ` На оплату выделено ${priceText(event.labor_budget)}. Доля помощника зависит от выполненной работы.` : '';
      return opening + pay;
    }
    case 'world.mine.stock-arrived': {
      const stock = place ? `На складе ${place}` : 'На складе шахты';
      const resource = event.resource?.name || event.resource?.code;
      return resource ? `${stock} пополнение. Среди запасов появился новый ресурс — «${resource}».` : `${stock} пополнение.`;
    }
    case 'world.canteen.serving': {
      const meal = event.meal_code && { breakfast: 'завтраку', lunch: 'обеду', dinner: 'ужину' }[event.meal_code];
      const dish = event.resource?.name;
      const menu = dish && event.unit_price ? ` В меню — «${dish}», ${priceText(event.unit_price)} за порцию.` : '';
      const venue = event.node_name === 'Общественная столовая' ? 'В общественной столовой' : `В столовой${place ? ' ' + place : ''}`;
      return `${venue} накрыли столы${meal ? ' к ' + meal : ''}.${menu}`;
    }
    case 'world.sale.listed': {
      const resource = event.resource?.name || event.resource?.code;
      const offer = resource && event.unit_price ? ` Товар — «${resource}», цена за единицу — ${priceText(event.unit_price)}.` : '';
      return `В продаже${place ? ' на складе ' + place : ''} появилась новая партия.${offer}`;
    }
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
    case 'world.construction.started':
      return place ? `На карте появляется новая стройплощадка — ${place}.` : 'На карте появляется новая стройплощадка.';
    case 'world.repair.started':
      return place ? `Приходит черёд ремонта. Для объекта ${place} открыт заказ на работы.` : 'Открыт новый заказ на ремонт.';
    case 'world.building.repaired':
      return place ? `Ремонт позади. ${place} снова в порядке.` : 'Ремонт позади. Прочность объекта восстановлена.';
    case 'world.crop.dig':
      return `Земля на грядке${place ? ' ' + place : ''} вскопана и готова к посеву.`;
    case 'world.crop.sow':
      return `На грядке${place ? ' ' + place : ''} семена уже в земле. Здесь ждут первых всходов.`;
    case 'world.crop.harvested':
      return `С грядки${place ? ' ' + place : ''} собран урожай. До следующего посева земля свободна.`;
    case 'notification.created':
      return 'Пришло личное уведомление.';
    default:
      return 'В хронике появилась новая запись.';
  }
}
