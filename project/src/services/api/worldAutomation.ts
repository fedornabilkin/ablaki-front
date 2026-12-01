import { creditAmount } from '@/entities/world/credits';
import config from '@/config/config';
import { readApi } from '@/services/httpClient';
import { integer, record } from './world';

export const phases: Record<string, string> = {
  travel: 'В пути', idle: 'Ждёт подходящей работы', manual: 'Под управлением игрока', rest: 'Ночной отдых',
  lunch: 'Обеденный перерыв', eating: 'Поел', waiting_food: 'Ждёт доступной еды', waiting_materials: 'Ждёт материалы для ремонта', source: 'Добывает ресурсы',
  build: 'Участвует в строительстве', repair: 'Ремонтирует объект', furnishing: 'Починил спальное место', chest: 'Починил сундук',
  tool_repaired: 'Починил инструмент', missing_tool: 'Нужен исправный инструмент', blocked: 'Работа временно недоступна',
  no_elixir: 'Эликсиры закончились', dose: 'Использовал эликсир', hired: 'Занял рабочее место',
  source_completed: 'Завершил партию добычи', build_completed: 'Завершил строительные работы',
  elixir_received: 'Получил эликсир автоматизации',
  build_paid: 'Оплата строительных работ', repair_paid: 'Оплата ремонта',
  released: 'Рабочее место освобождено', paused: 'Автоматизация приостановлена',
};
export function parseAutomation(value: unknown) {
  const r = record(value);
  if (r.enabled === false) return null;
  if (r.enabled !== true || typeof r.phase !== 'string' || !Array.isArray(r.diary) || r.diary.length > 30) throw new Error('invalid-world-response');
  const node = (v: unknown) => v == null ? null : integer(v, 1);
  return { doses: integer(r.doses), until: integer(r.until_at), phase: r.phase, job: node(r.job_node), serverTime: integer(r.server_time),
    diary: r.diary.map(value => {
      const row = record(value);
      if (typeof row.kind !== 'string') throw new Error('invalid-world-response');
      const facts = row.facts ? record(row.facts) : {};
      return { quantity: facts.quantity == null ? null : integer(facts.quantity, 1),
        earned: facts.earned_cr == null ? null : creditAmount(facts.earned_cr), kind: row.kind, at: integer(row.created_at), node: node(row.node_id) };
    }) };
}
export async function loadAutomation() {
  return parseAutomation((await readApi(config.makeApiUrl('v1/world/economy/automation'))).data);
}
