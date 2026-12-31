import config from '@/config/config';
import { apiClient, readApi } from '@/services/httpClient';
import { integer, record } from './world';
export interface Notification { id: number; type: string; title: string; body: string; created_at: number; read_at: number | null; target: string | null }
const url = (path = '') => config.makeApiUrl('v1/notifications' + path);
function text(value: unknown): string { if (typeof value !== 'string' || value.length > 10000) throw new Error('invalid-notification'); return value; }
export function parseNotification(value: unknown): Notification {
  const r = record(value);
  if (r.target !== null && (typeof r.target !== 'string' || !/^\/(?:world\/nodes\/[1-9][0-9]*|notifications\/absence(?:\/[1-9][0-9]*)?)$/.test(r.target))) throw new Error('invalid-target');
  return { id: integer(r.id, 1), type: text(r.type), title: text(r.title), body: text(r.body), created_at: integer(r.created_at),
    read_at: r.read_at === null ? null : integer(r.read_at), target: r.type === 'progression' && r.achievement_code === 'first_construction' && r.target === null
      ? '/users/profile?achievements=earned' : r.target as string | null };
}
export async function notifications(signal: AbortSignal, cursor?: string) {
  return parseInbox((await readApi(url(), { signal, params: { cursor } })).data);
}
export function parseInbox(data: unknown) {
  const r = record(data);
  if (!Array.isArray(r.items) || r.items.length > 30) throw new Error('invalid-notifications');
  return { items: r.items.map(parseNotification), unread_count: integer(r.unread_count), next_cursor: r.next_cursor === null ? null : text(r.next_cursor) };
}
export async function notificationPage(signal: AbortSignal, page: number, q: string, status: string, type: string) {
  const { data } = await readApi(url(), { signal, params: { page, q: q || undefined, status: status || undefined, type: type || undefined } });
  const r = record(data), meta = record(r._meta);
  const pageSize = integer(meta.perPage, 1, 100);
  if (!Array.isArray(r.items) || r.items.length > pageSize) throw new Error('invalid-notifications');
  return { items: r.items.map(parseNotification), total: integer(meta.totalCount), pageSize };
}
export async function notificationCount(signal: AbortSignal) { return integer(record((await readApi(url('/unread-count'), { signal })).data).unread_count); }
export async function readNotification(id: number) {
  const r = record((await apiClient.post(url(`/${integer(id, 1)}/read`))).data);
  return { item: parseNotification(r.item), unread_count: integer(r.unread_count) };
}
export async function readAllNotifications(key: string) {
  const r = record((await apiClient.post(url('/read-all'), {}, { headers: { 'Idempotency-Key': key } })).data);
  return { unread_count: integer(r.unread_count), through_id: integer(r.through_id) };
}
export const notificationBadge = (count: number) => count > 99 ? '99+' : count ? String(count) : '';

export interface NotificationPreference { type: string; channel: 'in_app'; enabled: boolean; revision: number; timezone: string; quiet_start_minute: number | null; quiet_end_minute: number | null }
function parsePreferences(value: unknown): NotificationPreference[] {
  const r = record(value);
  if (!Array.isArray(r.items) || r.items.length > 30) throw new Error('invalid-preferences');
  return r.items.map(value => {
    const p = record(value);
    if (p.channel !== 'in_app' || typeof p.enabled !== 'boolean') throw new Error('invalid-preferences');
    return { type: text(p.type), channel: 'in_app', enabled: p.enabled, revision: integer(p.revision), timezone: text(p.timezone),
      quiet_start_minute: p.quiet_start_minute === null ? null : integer(p.quiet_start_minute, 0, 1439),
      quiet_end_minute: p.quiet_end_minute === null ? null : integer(p.quiet_end_minute, 0, 1439) };
  });
}
const preferencesUrl = () => config.makeApiUrl('v1/world/notification-preferences');
export async function notificationPreferences(signal: AbortSignal) { return parsePreferences((await readApi(preferencesUrl(), { signal })).data); }
export async function configureNotification(preference: NotificationPreference, enabled: boolean) {
  return parsePreferences((await apiClient.post(preferencesUrl(), { ...preference, enabled, expected_revision: preference.revision })).data);
}
