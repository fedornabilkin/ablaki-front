import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useSimpleWorldCommand } from '@/hooks/useSimpleWorldCommand';
import { apiClient } from '@/services/httpClient';

type Fields = Record<string, unknown>;
const operation = 'a'.repeat(32);
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function storage() {
  const values = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

function direct(path: string, body: Fields, data: Fields, wrong: Fields) {
  it('retains the original key until a matching ' + path + ' reply arrives', async () => {
    const saved = storage();
    const ok = { operation_id: operation, ...data };
    const post = vi.spyOn(apiClient, 'post').mockRejectedValueOnce(new Error('lost'))
      .mockResolvedValueOnce({ data: { ...ok, ...wrong } }).mockResolvedValueOnce({ data: ok });
    const first = effectScope(), second = effectScope();
    const open = () => useSimpleWorldCommand(ref('4.' + path), ref(1));
    try {
      const session = first.run(open)!;
      await session.submit(path, body);
      const key = session.pending.value?.key;
      expect(key).toMatch(/^[a-f0-9]{32}$/);
      expect(await session.retry()).toBeUndefined();
      expect(session.pending.value?.key).toBe(key);
      first.stop();
      const restored = second.run(open)!;
      expect(restored.pending.value).toEqual({ path, body, key });
      expect(await restored.retry()).toEqual(ok);
      expect(saved.size).toBe(0);
      expect(post.mock.calls[0]).toEqual(post.mock.calls[1]);
      expect(post.mock.calls[0]).toEqual(post.mock.calls[2]);
    } finally { first.stop(); second.stop(); }
  });
}

const build = { id: 8, node_id: 7, parent_id: 6, owner_user_id: 4, status: 'building', worked_seconds: 10, required_seconds: 120, labor_budget: '2' };
const node = { id: 7, parent_id: 6, hierarchy_level: 5, name: 'Лес', node_type: 'PLOT', owner_user_id: 4, building_kind: null, status: 'constructing', revision: 1 };
const creation = { build, node, changed_node_ids: [7] };
direct('builds', { parent_id: 6, template_id: 3 }, creation, { node: { ...node, id: 9 } });
direct('builds/8/settings', { labor_budget: '2' }, creation, { build: { ...build, id: 7 } });
direct('builds/8/heartbeat', {}, { build, work: { id: 1, build_id: 8, user_id: 4, seconds: 10 }, changed_node_ids: [7] },
  { work: { id: 1, build_id: 7, user_id: 4, seconds: 10 } });
direct('builds/8/cancel', {}, { build: { ...build, status: 'cancelled' }, return_node_id: 6, changed_node_ids: [7] }, { return_node_id: 9 });
direct('objects/7/repair', {}, { ...creation, build: { ...build, job_kind: 'repair', initial_condition: 1 } }, { changed_node_ids: [6] });
