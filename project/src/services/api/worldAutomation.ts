import { creditAmount } from '@/entities/world/credits';
import config from '@/config/config';
import { readApi } from '@/services/httpClient';
import { integer, record } from './world';

export const phases: Record<string, string> = {
  cleanup_collected: 'Подобрал выброшенные вещи', cleanup_delivered: 'Доставил вещи на свалку',
  travel: 'В пути', idle: 'Ждёт подходящей работы', manual: 'Под управлением игрока', rest: 'Ночной отдых',
  lunch: 'Обеденный перерыв', eating: 'Поел', waiting_food: 'Ждёт доступной еды', waiting_materials: 'Ждёт материалы для ремонта', source: 'Добывает ресурсы',
  yard_explore: 'Исследовал клетку', yard_buy: 'Приобрёл участок', yard_place: 'Разместил объект для строительства',
  yard_wait: 'Освоение участка отложено',
  build: 'Участвует в строительстве', repair: 'Ремонтирует объект', furnishing: 'Починил спальное место', chest: 'Починил сундук',
  tool_repaired: 'Починил инструмент', missing_tool: 'Нужен исправный инструмент', blocked: 'Работа временно недоступна',
  no_elixir: 'Эликсиры закончились', dose: 'Использовал эликсир', hired: 'Занял рабочее место',
  source_completed: 'Завершил партию добычи', build_completed: 'Завершил строительные работы',
  elixir_received: 'Получил эликсир самостоятельности',
  supply_travel: 'Идёт за ежедневными ресурсами', gather: 'Собрал ежедневные ресурсы',
  food_travel: 'Идёт за продуктами или к месту работы с едой', dig: 'Вскопал грядку', sow: 'Посадил семена',
  water: 'Полил грядку', mulch: 'Укрыл грядку волокном', harvest: 'Собрал урожай', cancel: 'Убрал погибший урожай', cook: 'Приготовил еду',
  stock_seeds: 'Доставил семена на склад',
  stock_kitchen: 'Доставил порцию в столовую',
  deliver_crop: 'Доставил урожай на склад для столовой',
  buy_supplies: 'Купил припасы на складе', buy_meal: 'Купил порцию и поел в столовой', inn_stay: 'Оплатил место в общественном ночлеге',
  make_shovel: 'Изготовил огородную лопату',
  make_seeds: 'Подготовил семена', fetch_harvest: 'Забрал свои припасы со склада', crop_growing: 'Ждёт созревания урожая',
  food_recovery: 'Ждёт следующего безопасного приёма пищи', needs_help: 'Нужна помощь игрока', resumed: 'Вернулся к самостоятельным действиям',
  build_paid: 'Оплата строительных работ', repair_paid: 'Оплата ремонта',
  released: 'Рабочее место освобождено', paused: 'Автоматизация приостановлена',
};
function diaryHint(kind: string, reason: unknown) {
  if (kind === 'needs_help' || kind === 'blocked') {
    // A second blocked reason describes the failed return to lodging.
    if (typeof reason === 'string' && reason.endsWith('+blocked')) reason = reason.slice(0, -8);
    if (reason === 'route_unavailable') return 'Нет прохода к рабочему месту. Проверьте вход и исследованные клетки.';
    if (reason === 'work_cooldown') return 'Источник восстанавливается. Персонаж проверит его позднее.';
    if (reason === 'work_limit') return 'Дневной лимит добычи исчерпан. Персонаж проверит работу в следующий игровой день.';
    if (reason === 'storage_full') return 'Мини-склад заполнен. Работа продолжится, когда освободится место.';
    if (reason === 'storage_missing') return 'Мини-склад недоступен. Персонаж ждёт восстановления склада.';
  }
  if (kind === 'released' && reason === 'insufficient_budget') return 'В бюджете не хватило средств на следующую партию. Персонаж может выбрать другую работу.';
  return undefined;
}

export function parseAutomation(value: unknown) {
  const r = record(value);
  if (r.enabled === false) return null;
  if (r.enabled !== true || typeof r.phase !== 'string' || !Array.isArray(r.diary) || r.diary.length > 30) throw new Error('invalid-world-response');
  const node = (v: unknown) => v == null ? null : integer(v, 1);
  const diary = r.diary.map(value => {
    const row = record(value);
    if (typeof row.kind !== 'string') throw new Error('invalid-world-response');
    const facts = row.facts ? record(row.facts) : {};
    return { hint: diaryHint(row.kind, facts.reason), quantity: facts.quantity == null ? null : integer(facts.quantity, 1),
      earned: facts.earned_cr == null ? null : creditAmount(facts.earned_cr), kind: row.kind, at: integer(row.created_at), node: node(row.node_id), nodeName: typeof row.node_name === 'string' ? row.node_name : undefined };
  });
  // Only the current stop can explain the phase. Earlier notices stay in the history.
  const notice = diary.find(row => row.kind !== 'blocked');
  const current = diary[0]?.kind === 'blocked' ? diary[0].hint : undefined;
  const previous = notice?.kind === 'needs_help' && notice.node === node(r.job_node) ? notice.hint : undefined;
  const hint = r.phase === 'blocked' ? current ?? previous : undefined;
  return { doses: integer(r.doses), until: integer(r.until_at), phase: r.phase, job: node(r.job_node), jobName: typeof r.job_name === 'string' ? r.job_name : undefined, serverTime: integer(r.server_time), diary, hint };
}
export async function loadAutomation() {
  return parseAutomation((await readApi(config.makeApiUrl('v1/world/economy/automation'))).data);
}
