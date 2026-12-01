import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useSimpleWorldCommand } from '../src/hooks/useSimpleWorldCommand';
import { apiClient } from '../src/services/httpClient';
import { visitNode } from '../src/services/api/worldPresence';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('sends gathering and travel commands over HTTP without secure-context APIs and reuses a pending gather key', async () => {
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
  const post = vi.spyOn(apiClient, 'post');
  const scope = effectScope();
  try {
    const runner = scope.run(() => useSimpleWorldCommand(ref('7.gather'), ref(1)))!;
    post.mockRejectedValueOnce(new Error('lost response'));
    await runner.submit('objects/7/gather');
    expect(runner.error.value).toBeTruthy();
    const key = runner.pending.value?.key;
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    post.mockResolvedValueOnce({ data: { gathered_items: [{ name: 'Вода', quantity: 1 }] } });
    expect(await runner.retry()).toHaveProperty('gathered_items');
    expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
    expect(post.mock.calls[0][2]?.headers).toHaveProperty('Idempotency-Key', key);
    post.mockResolvedValueOnce({ data: { current: { node_id: 8, revision: 2 } } });
    expect(await visitNode(8, 1, false)).toMatchObject({ node_id: 8, revision: 2 });
    const travel = post.mock.calls[2][1] as {request_key: string};
    expect(travel).toMatchObject({ request_key: expect.stringMatching(/^[a-f0-9]{32}$/), revision: 1, heartbeat: false });
    expect(travel.request_key).not.toBe(key);
  } finally { scope.stop(); }
});
