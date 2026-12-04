import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiClient } from '@/services/httpClient';
import { clearInvitation, invitation, invitePayload, visitWall } from '@/services/api/referrals';

vi.mock('@/services/httpClient', () => ({ apiClient: { post: vi.fn() } }));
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
