import { expect, it, vi } from 'vitest';
import { h } from 'vue';
import { useDailyRewards } from '../src/hooks/useDailyRewards';
import { flushView, mountView } from './helpers/clientView';

const read = vi.hoisted(() => vi.fn());
vi.mock('../src/hooks/useToasts', () => ({ useToasts: () => ({}) }));
vi.mock('../src/services/api/community', () => ({ dailyAvailability: read }));
vi.mock('../src/services/api/portal', () => ({ claimDaily: vi.fn(), errorText: () => 'error' }));
vi.mock('vuex', () => ({ useStore: () => ({ state: { auth: { revision: 1 } }, getters: { 'auth/isAuthenticated': true } }) }));

it('skips repeated foreground focus only for a fresh transfer sheet, never a new day or a reward change', async () => {
  const tab = new EventTarget(), dom = new EventTarget();
  let sheet = true;
  vi.stubGlobal('window', tab);
  vi.stubGlobal('document', Object.assign(dom, { querySelector: () => sheet, visibilityState: 'visible' }));
  const now = vi.spyOn(Date, 'now').mockReturnValue(100000);
  read.mockResolvedValue({ items: [], refresh_at: 200 });
  const page = mountView({ setup() { useDailyRewards(); return () => h('span'); } });
  const focus = async () => { tab.dispatchEvent(new Event('focus')); await flushView(); };
  try {
    await flushView(); await focus();
    expect(read).toHaveBeenCalledTimes(1);
    tab.dispatchEvent(new Event('ablakin:daily-reward')); await flushView();
    expect(read).toHaveBeenCalledTimes(2);
    Object.assign(dom, { visibilityState: 'hidden' });
    dom.dispatchEvent(new Event('visibilitychange'));
    Object.assign(dom, { visibilityState: 'visible' });
    await focus();
    expect(read).toHaveBeenCalledTimes(3);
    sheet = false; await focus();
    expect(read).toHaveBeenCalledTimes(4);
    sheet = true; now.mockReturnValue(161000); await focus();
    expect(read).toHaveBeenCalledTimes(5);
    now.mockReturnValue(200000); await focus();
    expect(read).toHaveBeenCalledTimes(6);
  } finally { page.app.unmount(); now.mockRestore(); vi.unstubAllGlobals(); }
});
