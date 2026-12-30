import { expect, it, vi } from 'vitest';
import { parseChannel, channelUrl, checkChannel } from '../src/services/api/telegramChannel';
import { checkDirectReceipt } from '../src/services/api/worldCommandReceipt';
import { apiClient } from '../src/services/httpClient';
vi.mock('../src/services/httpClient', () => ({ apiClient: { post: vi.fn() } }));

const sample = { version: 5, revision: 12, url: 'https://t.me/example_channel', linked:true, claimed:false,
  blocked:false, items:[{ name:'Вода', quantity:3 }] };
it('ignores inactive and legacy responses and only accepts a public channel link', () => {
  expect(parseChannel(undefined)).toBeNull();
  expect(parseChannel(null)).toBeNull();
  for (const url of ['https://t.me.evil.org/test','http://t.me/channel','https://t.me/+secret',
    'https://t.me/name?start=x','https://t.me/abcde/1','javascript:alert(1)']) expect(channelUrl(url)).toBeNull();
  expect(parseChannel(sample)).toEqual(sample);
  for (const bad of [{ revision:0 },{ claimed:1 },{ url:'https://example.org' },{ items:[] },{ items:[{ name:'',quantity:1 }] }])
    expect(parseChannel({ ...sample,...bad })).toBeNull();
});
it('only sends campaign version and revision, never Telegram subjects or desired quantities', async () => {
  vi.mocked(apiClient.post).mockResolvedValueOnce({data:{proof:'a'.repeat(32),ttl:90}});
  expect(await checkChannel(sample)).toMatchObject({proof:'a'.repeat(32)});
  expect(vi.mocked(apiClient.post).mock.calls[0][1]).toEqual({version:5,revision:12});
  vi.mocked(apiClient.post).mockResolvedValueOnce({data:{proof:'',ttl:90}});
  await expect(checkChannel(sample)).rejects.toThrow();
});
it('does not release the command key on a missing or unrelated receipt', () => {
  const match = (reply:object) => checkDirectReceipt('economy/goals/claim', {code:'telegram-channel',version:5}, reply);
  const op = {operation_id:'a'.repeat(32)};
  for (const reply of [{ ...op, telegram_reward:{claimed:true}}, {channel_reward:{claimed:true,version:5}},
    {...op, channel_reward:{claimed:true,version:6}}, {...op, channel_reward:{claimed:false,version:5}}])
    expect(() => match(reply)).toThrow();
  expect(() => match({...op,channel_reward:{claimed:true,version:5}})).not.toThrow();
});
