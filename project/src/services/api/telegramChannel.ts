import { apiClient, readApi } from '@/services/httpClient';
import config from '@/config/config';

export interface Channel {
  version: number; revision: number; url: string;
  linked: boolean; claimed: boolean; blocked: boolean;
  items: {name: string; quantity: number}[];
}
export function channelUrl(value: unknown): string | null {
  return typeof value === 'string' && /^https:\/\/t\.me\/[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(value) ? value : null;
}
export function parseChannel(value: unknown): Channel | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Channel;
  const url = channelUrl(row.url);
  if (!url || !Number.isSafeInteger(row.version) || row.version <= 0 || !Number.isSafeInteger(row.revision) || row.revision <= 0
    || [row.linked,row.claimed,row.blocked].some(v => typeof v !== 'boolean')
    || !Array.isArray(row.items) || !row.items.length || row.items.length > 5
    || !row.items.every(i => typeof i?.name === 'string' && i.name.trim() && i.name.length <= 200
      && Number.isInteger(i.quantity) && i.quantity > 0 && i.quantity <= 100)) return null;
  return { version:row.version, revision:row.revision, url, linked:row.linked, claimed:row.claimed, blocked:row.blocked,
    items:row.items.map(({name,quantity}) => ({name,quantity})) };
}

export async function telegramSettings() {
  const { data } = await readApi(config.makeApiUrl('auth/telegram/config'));
  return { enabled: data.telegram?.enabled === true, channel: channelUrl(data.telegram?.channel_url) };
}

export async function checkChannel({ version, revision }: Channel, signal?: AbortSignal) {
  const { data } = await apiClient.post(config.makeApiUrl('auth/telegram/channel-check'), { version, revision }, {signal});
  if (typeof data?.proof !== 'string' || !/^[a-f0-9]{32}$/.test(data.proof)
    || !Number.isInteger(data.ttl) || data.ttl <= 0 || data.ttl > 120) throw new Error('invalid-channel-response');
  return { proof: data.proof as string, ttl: data.ttl as number };
}
