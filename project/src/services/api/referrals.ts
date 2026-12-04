import { record } from './portal';
import config from '@/config/config';
import { apiClient } from '@/services/httpClient';

interface Invitation { token: string; username: string; expires_at: number }
const key = 'ablaki.wall-invitation.v1';
let memory: Invitation | null = null;
const url = (action: string) => config.makeApiUrl('referral/' + action);
function valid(value: any): value is Invitation {
  return typeof value?.username === 'string' && /^[a-f0-9]{64}$/.test(value.token) && value.expires_at * 1000 > Date.now();
}
export function invitation(): Invitation | null {
  for (const get of [() => sessionStorage, () => localStorage]) {
    try {
      const value = JSON.parse(get().getItem(key) || 'null');
      if (valid(value)) return value;
    } catch { /* Storage may be unavailable in private mode. */ }
  }
  return valid(memory) ? memory : null;
}
function save(value: Invitation | null) {
  memory = value;
  for (const get of [() => sessionStorage, () => localStorage]) {
    try { if (value) get().setItem(key, JSON.stringify(value)); else get().removeItem(key); } catch { /* In-memory fallback. */ }
  }
}
export function invitePayload() {
  const prior = invitation();
  return prior ? { wall_visit_token: prior.token } : {};
}
let queue: Promise<unknown> = Promise.resolve();
let generation = 0;
export function clearInvitation() { generation++; save(null); }
export function visitWall(login: string, choose = false): Promise<boolean> {
  const current = generation;
  const visit = async () => {
    if (current !== generation) return false;
    const { data } = await apiClient.post(url('visit'), { login, choose, token: invitation()?.token || '' });
    if (current !== generation || !valid(data.invitation)) return false;
    save(data.invitation);
    return true;
  };
  const request = queue.then(visit, visit);
  queue = request.catch(() => {});
  return request;
}
export async function shortWall(name: string) {
  return record((await apiClient.get(url('wall'), { params: { name } })).data);
}
export type ReferralView = 'people' | 'rewards' | 'prizes';
export interface ReferralRow {
  id?: number; user_id?: number; username?: string; level?: number; status?: string; event?: string; role?: string;
  credits?: number; rating?: number; paid_rating?: number; due_at?: number; week?: string; title?: string; starts_at?: number; ends_at?: number; item_names?: Record<string, string>; place?: number;
  score?: number; awarded_at?: number; claimed_at?: number; operation_id?: string; items?: Record<string, number>;
}
export interface ReferralDashboard {
  items: ReferralRow[]; pages: number; total: number; totals: Record<string, number>; username: string; wall_path: string;
  enabled: boolean; verified: boolean; telegram_status: 'confirmed' | 'unverified_history' | 'unlinked'; can_invite: boolean; inviter: string | null;
}
export async function dashboard(view: ReferralView, page: number, q: string, level: number): Promise<ReferralDashboard> {
  return (await apiClient.get(url('dashboard'), { params: { view, page, q, level } })).data;
}
export async function referralCommand(action: 'handle' | 'preference' | 'claim', input: object) {
  return (await apiClient.post(url(action), input)).data;
}
