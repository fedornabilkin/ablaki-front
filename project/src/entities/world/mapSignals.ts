import type { WorldNode } from './types';

export const reasons = {
  repair: 'Нужен ремонт', full: 'Хранилище заполнено', harvest: 'Можно собрать урожай', sold: 'Продажа за последние сутки',
};
export type Attention = { id: number; own: (keyof typeof reasons)[]; below: boolean };

export function describeAttention(signal?: Attention) {
  if (!signal) return '';
  const labels = signal.own.map(key => reasons[key]);
  if (signal.below) labels.push('Требуется внимание внутри');
  return labels.join(' · ');
}

// The server visitor has already filtered descendants and their owners.
// Do not merge notices across cached map boundaries or infer them from coordinates.
export function workPercent(n: WorldNode): number | undefined {
  const d = n.details;
  if (!d.repair_active && n.status !== 'constructing' && n.status !== 'paused') return;
  if (typeof d.work_progress === 'number') return d.work_progress;
  if (!d.repair_active && typeof d.condition === 'number' && typeof d.max_condition === 'number' && d.max_condition > 0) {
    return Math.max(0, Math.min(100, Math.floor(100 * d.condition / d.max_condition)));
  }
}
