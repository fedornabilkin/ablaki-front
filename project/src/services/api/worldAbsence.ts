import config from '@/config/config';
import { creditAmount } from '@/entities/world/credits';
import { apiClient, readApi } from '@/services/httpClient';
import { integer, record } from './world';
import { parseActivity, type Activity } from './worldActivity';

type Section = 'personal' | 'here' | 'nearby';
type Material = { code: string; name: string; quantity: number };
export interface AbsenceEntry {
  id: string; section: Section; at: number; gameAt: number; kind: string; node: number | null; place: string | null; area: string | null; areaId: number | null;
  homeArrived: number | null; supplement: boolean; items: Material[]; quantity: number; xp: number | null; earned: string | null; reason: string | null; event?: Activity;
}
const url = () => config.makeApiUrl('v1/world/activity/absence');
const text = (value: unknown) => { if (typeof value !== 'string') throw Error('invalid-absence'); return value; };
const flag = (value: unknown) => { if (typeof value !== 'boolean') throw Error('invalid-absence'); return value; };
const nullableText = (value: unknown) => value == null ? null : text(value);
const node = (value: unknown) => value == null ? null : integer(value, 1);
function materials(value: unknown): Material[] {
  if (!Array.isArray(value)) throw Error('invalid-absence');
  return value.map(raw => {
    const item = record(raw);
    return { code: text(item.code), name: text(item.name), quantity: integer(item.quantity, 1) };
  });
}
function entry(raw: unknown): AbsenceEntry {
  const r = record(raw);
  if (!['personal', 'here', 'nearby'].includes(String(r.section))) throw Error('invalid-absence');
  const id = text(r.id), at = integer(r.at), kind = text(r.kind), place = nullableText(r.place), location = node(r.node_id);
  let event: Activity | undefined;
  if (r.event) {
    const data = record(r.event);
    if (location !== null) event = parseActivity(data);
    else {
      if (r.section !== 'personal' || data.version !== 1) throw Error('invalid-absence');
      event = { version: 1, id, type: kind, server_time: at, cursor: integer(data.cursor, 1), items: materials(data.items ?? []) };
    }
  }
  return { id, at, kind, place, area: nullableText(r.area), areaId: node(r.area_id), node: location, section: r.section as Section, gameAt: integer(r.game_at),
    homeArrived: r.home_arrived_at == null ? null : integer(r.home_arrived_at), supplement: flag(r.supplement), event, items: event?.items ?? materials(r.items ?? []),
    earned: r.earned_cr == null ? null : creditAmount(r.earned_cr), xp: r.experience == null ? null : integer(r.experience),
    quantity: integer(r.quantity ?? 0), reason: nullableText(r.reason) };
}
export function parseAbsence(data: unknown) {
  const r = record(data);
  if (r.period === null) return null;
  const p = record(r.period), c = record(r.character);
  if (!Array.isArray(r.version) || r.version.length !== 2 || !Array.isArray(r.items) || r.items.length > 30) throw Error('invalid-absence');
  const start = integer(p.start);
  return { id: integer(p.id, 1), start, end: integer(p.end, start), read: flag(p.read), total: integer(r.total),
    version: r.version.map(v => integer(v)), entries: r.items.map(entry), next: nullableText(r.next), older: node(r.older), newer: node(r.newer),
    character: { serverTime: integer(c.server_time), phase: text(c.phase), until: integer(c.until), doses: integer(c.doses), jobId: node(c.job_id), job: nullableText(c.job), employer: nullableText(c.employer) } };
}
export type AbsencePage = NonNullable<ReturnType<typeof parseAbsence>>;
export async function loadAbsence(signal: AbortSignal, period?: number, cursor?: string) {
  return parseAbsence((await readApi(url(), { signal, params: { period, cursor } })).data);
}
export async function readAbsence(period: number, version: number[], signal: AbortSignal) {
  await apiClient.post(url() + '/read', { period, version }, { signal });
}
