import { creditUnits, formatExactCredits } from './credits';
import { narrateActivity } from './activityStory';
import type { AbsenceEntry } from '@/services/api/worldAbsence';
import { phases } from '@/services/api/worldAutomation';

export const sectionNames = { personal: 'Персонаж', here: 'Здесь', nearby: 'Рядом' };
const titles: Record<string, string> = {
  'world.character.activity': 'Дела персонажей',
  'world.source.completed': 'Добыча ресурсов', 'world.mining.completed': 'Партии сырья',
  'world.construction.started': 'Начало стройки', 'world.construction.finished': 'Новая постройка',
  'world.repair.started': 'Начало ремонта', 'world.building.repaired': 'Завершение ремонта',
  'world.crop.dig': 'Подготовка грядки', 'world.crop.sow': 'Посев', 'world.crop.harvested': 'Урожай',
  'world.build.hiring': 'Работа на стройке', 'world.repair.hiring': 'Работа на ремонте',
  'world.market.opened': 'Открытие рынка', 'world.market.restocked': 'Поставки на рынок',
  'world.market.bought': 'Покупки на рынке', 'world.market.sold': 'Продажи на рынке',
  'world.mine.stock-arrived': 'Поставка на склад', 'world.sale.listed': 'Товары в продаже',
  'world.canteen.serving': 'Общественная столовая', 'world.dump.scavenged': 'Посещение свалки',
  'world.item.found': 'Находки', 'world.item.left': 'Находки, оставленные на земле', 'world.item.lost': 'Потерянные вещи',
};
const accounts: Record<string, string> = {
  source_completed: 'Персонаж закончил партию добычи', build_completed: 'Строительные работы завершились',
  build_paid: 'Персонаж получил оплату за строительство', repair_paid: 'Персонаж получил оплату за ремонт',
  lunch: 'Персонаж сделал перерыв на обед', eating: 'Персонаж поел', dose: 'Персонаж выпил эликсир самостоятельности',
  rest: 'Персонаж устроился на отдых', hired: 'Персонаж занял рабочее место', released: 'Персонаж покинул рабочее место',
  missing_tool: 'Работа ждёт исправного инструмента', tool_repaired: 'Персонаж починил инструмент',
};
const reasons: Record<string, string> = { places_reduced: 'сокращено число мест', hiring_closed: 'владелец закрыл найм',
  insufficient_budget: 'недостаточно средств на оплату' };
const gameDate = new Intl.DateTimeFormat('ru-RU', { timeZone: 'Europe/Moscow', day: 'numeric', month: 'long', year: 'numeric' });
export function story(row: AbsenceEntry) {
  if (row.event) return narrateActivity(row.event);
  if (row.kind === 'no_elixir' && row.reason === 'return_to_lodging') return 'Эликсиры закончились. Персонаж отправился к месту ночлега.';
  if (row.kind === 'no_elixir' && row.reason === 'at_lodging') return 'Эликсиры закончились, когда персонаж уже был у места ночлега.';
  if (row.kind === 'no_elixir' && row.place) return 'Эликсиры закончились. Место ночлега — «' + row.place + '».';
  const title = accounts[row.kind] ?? phases[row.kind] ?? 'Событие персонажа';
  return row.reason && reasons[row.reason] ? title + ' — ' + reasons[row.reason] : title;
}
export function absenceGroups(rows: AbsenceEntry[]) {
  type Group = { area: string | null; day: string; section: AbsenceEntry['section']; place: string | null; node: number | null; title: string;
    rows: AbsenceEntry[]; items: Map<string, { name: string; quantity: number }>; earned: bigint; xp: number; quantity: number };
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const day = gameDate.format(row.gameAt * 1000), key = JSON.stringify([day, row.section, row.areaId, row.node, row.kind]);
    let group = groups.get(key);
    if (!group) {
      group = { day, area: row.areaId !== row.node ? row.area : null, section: row.section, place: row.place, node: row.node, title: phases[row.kind] ?? titles[row.kind] ?? 'Событие',
        rows: [], items: new Map(), earned: 0n, xp: 0, quantity: 0 };
      groups.set(key, group);
    }
    group.rows.push(row);
    group.earned += row.earned ? creditUnits(row.earned) : 0n;
    group.xp += row.xp ?? 0;
    group.quantity += row.quantity;
    for (const item of row.items) {
      const current = group.items.get(item.code);
      group.items.set(item.code, { name: item.name, quantity: (current?.quantity ?? 0) + item.quantity });
    }
  }
  return [...groups.entries()].map(([key, g]) => {
    const totals = [...g.items.values()].map(item => item.name + ' × ' + item.quantity);
    if (!totals.length && g.quantity) totals.push(g.quantity + ' ед.');
    if (g.earned) totals.push('+' + formatExactCredits(g.earned / 10000n + '.' + String(g.earned % 10000n).padStart(4, '0')) + ' Cr');
    if (g.xp) totals.push('+' + g.xp + ' опыта');
    return { key, ...g, totals: totals.join(' · ') };
  });
}
