import { expect, it, vi } from 'vitest';
import { readApi } from '../src/services/httpClient';
import { discardPlace } from '../src/services/api/worldGround';

vi.mock('../src/services/httpClient', () => ({ readApi: vi.fn() }));
const read = vi.mocked(readApi);
const position = { world_id: 2, x_mm: -35200, y_mm: 0 };
const place = {
  node_id: 23, name: 'Площадь', presence_revision: 0, position,
  backpack: [{ id: 98, item_id: 25, slot: 1, revision: 3, name: 'Топор', quantity: 1 }],
};

it('binds the discard prompt to the observed position and the inventory row, including signed coordinates', async () => {
  read.mockResolvedValueOnce({ data: place } as Awaited<ReturnType<typeof readApi>>);
  const signal = new AbortController().signal;
  const preview = await discardPlace(signal);
  expect(read).toHaveBeenCalledWith(expect.stringMatching(/v1\/world\/ground$/), { signal });
  expect(preview).toEqual({ node: 23, name: 'Площадь', location: { presence_revision: 0, position },
    items: [{ id: 98, itemId: 25, slot: 1, revision: 3, name: 'Топор', quantity: 1 }] });
});

it.each([{ name: ' ' }, { node_id: 0 }, { position: {} }, { position: { ...position, x_mm: 1.5 } },
  { presence_revision: -1 }, { backpack: [{ ...place.backpack[0], id: 0 }] }])('rejects an incomplete discard preview %j', async patch => {
  read.mockResolvedValueOnce({ data: { ...place, ...patch } } as Awaited<ReturnType<typeof readApi>>);
  await expect(discardPlace(new AbortController().signal)).rejects.toThrow();
});
