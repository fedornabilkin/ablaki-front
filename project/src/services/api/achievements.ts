import config from '@/config/config';
import { readApi } from '@/services/httpClient';
import { integer, record } from './world';

export type BadgeStatus = 'all' | 'earned' | 'missing';
export interface BadgeWall { name: string; exact: boolean }
export interface Achievement { name: string; earnedAt: number | null; code?: string }
export interface AchievementPage { items: Achievement[]; total: number; pageSize: number; currentPage: number }

export function parseAchievements(value: unknown, page: number, publicOnly: boolean): AchievementPage {
  const data = record(value), meta = record(data._meta);
  const pageSize = integer(meta.perPage, 1, 100), total = integer(meta.totalCount);
  if (integer(meta.currentPage, 1) !== page || !Array.isArray(data.items)
    || data.items.length > pageSize || data.items.length > total) throw new Error('invalid-achievements');
  const items = data.items.map((item): Achievement => {
    const row = record(item);
    if (typeof row.name !== 'string' || !row.name.trim() || row.name.length > 240) throw new Error('invalid-name');
    if (publicOnly) return { name: row.name, earnedAt: integer(row.earned_at, 0, 253402300799) };
    const earnedAt = row.earned_at === null ? null : integer(row.earned_at, 0, 253402300799);
    if (row.earned !== (earnedAt !== null) || typeof row.code !== 'string' || !/^[a-z][a-z0-9_]{1,79}$/.test(row.code)) throw new Error('invalid-status');
    return { name: row.name, earnedAt, code: row.code };
  });
  return { items, total, pageSize, currentPage: page };
}

export async function achievements(page: number, status: BadgeStatus, query: string, signal: AbortSignal, wall?: BadgeWall) {
  const path = wall ? 'referral/wall' : 'v1/world/achievements';
  const params = wall ? { name: wall.name, lookup: wall.exact ? 'login' : undefined, achievements_page: page }
    : { page, q: query.trim() || undefined, status };
  return parseAchievements((await readApi(config.makeApiUrl(path), { params, signal })).data, page, !!wall);
}
