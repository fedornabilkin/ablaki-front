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

function priceText(amount: string): string {
  return amount.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace('.', ',') + ' Cr';
}

/** Narrate the visible fact in the past tense. Keep the same reading on replay. */
export function narrateActivity(event: Activity): string {
  const place = event.node_name ? `«${event.node_name}»` : '';
  const traveler = event.actor?.name || 'Путник';
  const site = place ? `на участке ${place}` : 'на участке';
  const contents = list.format((event.items ?? []).map(describeResource));
  // Event IDs survive pagination, reconnects and changes to the delivery cursor.
  const alternate = Array.from(event.id).reduce((sum, char) => sum + char.charCodeAt(0), 0) % 2 === 1;
  switch (event.type) {
    case 'world.character.activity': {
      const actions: Record<string, string> = {
        eating: 'ест припасы', buy_meal: 'покупает порцию и обедает', cook: 'готовит еду', buy_supplies: 'покупает продукты',
        fetch_harvest: 'забирает урожай со склада', make_seeds: 'готовит семена', make_shovel: 'мастерит лопату',
        water: 'поливает грядку', cancel: 'убирает погибший посев', source: 'приступает к добыче ресурсов',
        build: 'приступает к строительству', repair: 'приступает к ремонту', tool_repaired: 'чинит инструмент',
        furnishing: 'чинит спальное место', chest: 'чинит сундук', rest: 'отдыхает после смены',
        inn_stay: 'устраивается на ночлег', recovered: 'восстанавливает силы после ночлега',
      };
      return `${traveler} ${actions[event.action ?? ''] ?? 'занимается делами'}${place ? ' · ' + place : ''}.`;
    }
    case 'world.supply.gathered':
      return `${traveler} пополнил дорожные припасы${place ? ' на стоянке ' + place : ''}.${contents ? ' В рюкзаке прибавилось запасов — ' + contents + '.' : ''}`;
    case 'world.dump.scavenged':
      return `${traveler} перебрал вещи на общественной свалке.${contents ? ' Среди них нашлась добыча — ' + contents + '.' : ''}`;
    case 'world.item.found':
      return `${traveler} заметил находку${place ? ' у места ' + place : ' в пути'}.${contents ? ' В рюкзаке нашлось место для добычи — ' + contents + '.' : ''}`;
    case 'world.item.left':
      return `${traveler} заметил на земле находку${place ? ' у места ' + place : ''}. В рюкзаке не хватило места${contents ? ', и на земле осталась добыча — ' + contents : ', и находку пришлось оставить'}.`;
    case 'world.item.lost':
      return `${traveler} потерял часть поклажи${place ? ' по дороге к месту ' + place : ' в пути'}.${contents ? ' На дороге осталась часть груза — ' + contents + '.' : ''}`;
    case 'world.character.arrived':
    case 'world.character.departed': {
      const camp = /^стоянка(\s.*|$)/iu.exec(event.node_name ?? '');
      if (event.type === 'world.character.departed') {
        const behind = camp ? 'стоянку' + camp[1] : place || 'место привала';
        return `${traveler} оставил позади ${behind}.`;
      }
      if (camp) return `${traveler} добрался до стоянки${camp[1]}.`;
      const dwelling = /^жилище(\s+№\s*\d+)?$/iu.exec(event.node_name ?? '');
      if (dwelling) return `${traveler} добрался до жилища${dwelling[1] ?? ''}.`;
      if (!place) return `${traveler} добрался до места назначения.`;
      return alternate ? `Для путника по имени ${traveler} дорога закончилась у цели — ${place}.` : `${traveler} добрался до цели — ${place}.`;
    }
    case 'world.build.hiring':
    case 'world.repair.hiring': {
      const location = place ? ` ${place}` : '';
      const opening = event.type === 'world.build.hiring' ? `На стройке${location} объявили набор рабочих.`
        : `Для ремонта${location} позвали мастеров.`;
      const pay = event.labor_budget ? ` На оплату труда отложили ${priceText(event.labor_budget)}. Долю каждого определял его труд.` : '';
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
    case 'world.market.opened':
      return 'В городе открылся рынок. Торговец занял место за прилавком в ожидании первых покупателей.';
    case 'world.market.restocked':
      return `На городской рынок привезли товар.${contents ? ' На прилавках — ' + contents + '.' : ''}`;
    case 'world.market.bought':
      return `${traveler} забрал покупку с прилавка.${contents ? ' В свёртке — ' + contents + '.' : ''}`;
    case 'world.market.sold':
      return `${traveler} продал товар на рынке.${contents ? ' На прилавке теперь — ' + contents + '.' : ''}`;
    case 'world.sale.listed': {
      const resource = event.resource?.name || event.resource?.code;
      const offer = resource && event.unit_price ? ` На прилавок лёг товар — «${resource}». За штуку просили ${priceText(event.unit_price)}.` : '';
      return `На складе${place ? ' ' + place : ''} выставили на продажу новую партию.${offer}`;
    }
    case 'world.source.completed': {
      const who = event.actor?.name;
      const result = contents ? ` На этот раз добыча — ${contents}.` : '';
      if (!who) return `Работа ${site} завершена.${result}`;
      return (alternate
        ? `${who} закончил работу ${site}.`
        : `Работу ${site} завершил ${who}.`) + result;
    }
    case 'world.mining.completed':
      return (alternate
        ? `Из шахты${place ? ' ' + place : ''} поступила новая партия сырья.`
        : `В шахте${place ? ' ' + place : ''} подготовили очередную партию сырья.`) + (contents ? ` В ней — ${contents}.` : '');
    case 'world.construction.finished':
      if (!place) return 'Рабочие закончили стройку, и на карте появилась новая постройка.';
      return alternate ? `У стройки больше не слышалось стука молотков. На карте появилась новая постройка — ${place}.` : `Стройка подошла к концу. На карте появилась новая постройка — ${place}.`;
    case 'world.construction.started':
      return place ? `На карте появилась новая стройплощадка — ${place}.` : 'На карте появилась новая стройплощадка.';
    case 'world.repair.started':
      return place ? `Пришло время привести в порядок ${place}. Здесь открыли заказ на работы.` : 'В мире открыли новый заказ на ремонт.';
    case 'world.building.repaired':
      return place ? `Ремонт позади. ${place} снова в порядке.` : 'Ремонт позади. Прочность объекта восстановлена.';
    case 'world.crop.dig':
      if (event.actor) return `${traveler} вскапывает грядку${place ? ' ' + place : ''}.`;
      return `Земля на грядке${place ? ' ' + place : ''} вскопана и готова к посеву.`;
    case 'world.crop.sow':
      if (event.actor) return `${traveler} сеет семена на грядке${place ? ' ' + place : ''}.`;
      return `На грядке${place ? ' ' + place : ''} семена уже в земле. Здесь ждут первых всходов.`;
    case 'world.crop.harvested':
      if (event.actor) return `${traveler} собирает урожай с грядки${place ? ' ' + place : ''}.`;
      return `С грядки${place ? ' ' + place : ''} собран урожай. До следующего посева земля свободна.`;
    case 'notification.created':
      return 'Пришло личное уведомление.';
    default:
      return 'В хронике появилась новая запись.';
  }
}
