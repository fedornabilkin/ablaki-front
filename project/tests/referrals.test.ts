import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '@/services/httpClient';
import { telegramIdentity } from '@/services/api/telegramAuth';
import { clearInvitation, invitation, invitePayload, visitWall } from '@/services/api/referrals';

vi.mock('@/services/httpClient', () => ({ apiClient: { post: vi.fn(), get: vi.fn() } }));
function storage() {
  const values = new Map<string,string>();
  return { getItem:(key:string)=>values.get(key) ?? null, setItem:(key:string,value:string)=>values.set(key,value), removeItem:(key:string)=>values.delete(key) };
}
const visit = (owner:string) => ({ token: (owner==='Alice'?'a':'b').repeat(64), username:owner, expires_at:Date.now()/1000+3600 });
beforeEach(() => {
  vi.stubGlobal('localStorage',storage()); vi.stubGlobal('sessionStorage',storage());
  clearInvitation();
  vi.mocked(apiClient.post).mockReset();
});
afterEach(() => { clearInvitation(); vi.unstubAllGlobals(); vi.useRealTimers(); });
it('passes the first invitation into subsequent visits and registers the explicit choice', async () => {
  vi.mocked(apiClient.post).mockResolvedValueOnce({data:{invitation:visit('Alice')}})
    .mockResolvedValueOnce({data:{invitation:visit('Alice')}}).mockResolvedValueOnce({data:{invitation:visit('Bob')}});
  await Promise.all([visitWall('Alice'),visitWall('Bob')]);
  expect(vi.mocked(apiClient.post).mock.calls[1][1]).toEqual({login:'Bob',choose:false,token:'a'.repeat(64)});
  await visitWall('Bob',true);
  expect(invitePayload()).toEqual({wall_visit_token:'b'.repeat(64)});
  clearInvitation(); expect(invitePayload()).toEqual({});
});
it('preserves binding history after unlinking and accepts older identity responses', async () => {
  const change = { id: 7, event: 'unlinked', created_at: 1700000000, username: 'gardener' };
  vi.mocked(apiClient.get).mockResolvedValueOnce({data:{telegram:null,binding_history:[change]}})
    .mockResolvedValueOnce({data:{telegram:{username:'gardener',connected:true}}});
  expect(await telegramIdentity()).toMatchObject({connected:false,history:[change]});
  expect(await telegramIdentity()).toMatchObject({connected:true,history:[]});
});
it('expired invitations and malformed server replies cannot mark ordinary signup', async () => {
  vi.useFakeTimers();
  vi.mocked(apiClient.post).mockResolvedValueOnce({data:{invitation:visit('Alice')}})
    .mockResolvedValueOnce({data:{invitation:{token:'invalid'}}});
  await visitWall('Alice');
  vi.advanceTimersByTime(3601000);
  expect(invitation()).toBeNull();
  expect(await visitWall('Bob')).toBe(false);
  expect(invitePayload()).toEqual({});
});
it('discards a late wall response after signup and does not restore an already consumed visit', async () => {
  let reply!: (result: any) => void;
  vi.mocked(apiClient.post).mockResolvedValueOnce({data:{invitation:visit('Alice')}})
    .mockReturnValueOnce(new Promise(resolve => { reply = resolve; }));
  await visitWall('Alice');
  const pending = visitWall('Bob', true);
  await Promise.resolve();
  expect(apiClient.post).toHaveBeenCalledTimes(2);
  clearInvitation();
  reply({data:{invitation:visit('Bob')}});
  expect(await pending).toBe(false);
  expect(invitePayload()).toEqual({});
});
