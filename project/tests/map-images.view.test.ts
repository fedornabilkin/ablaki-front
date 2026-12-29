import { effectScope } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useMapImages } from '../src/components/pages/world/mapImages';

const first = '/assets/forest-edge-C0XKwoJf.webp';
const next = '/assets/forest-edge-dOTq2P-R.webp';
const sheet = () => new Response(new Blob(['sheet'], { type: 'image/webp' }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('loads only requested Vite sheets, shares pending reads and releases both revisions', async () => {
  const request = vi.fn(async () => sheet());
  vi.stubGlobal('fetch', request);
  const release = vi.spyOn(URL, 'revokeObjectURL');
  const scope = effectScope();
  const source = scope.run(useMapImages)!;
  for (const path of ['/assets/forest.webp', '/v1/world', first + '?extra', 'https://elsewhere' + first]) {
    expect(source(path)).toBe(path);
  }
  expect(request).not.toHaveBeenCalled();
  const [a, b] = await Promise.all([source(first), source(first)]);
  expect(a).toMatch(/^blob:/);
  expect(b).toBe(a);
  expect(source(first)).toBe(a);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(first, expect.objectContaining({
    cache: 'force-cache', mode: 'same-origin', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
  }));
  const changed = await source(next);
  expect(changed).not.toBe(a);
  expect(request).toHaveBeenCalledTimes(2);
  scope.stop();
  expect(release.mock.calls).toEqual([[a], [changed]]);
});

it('does not retain failures or create object URLs after disposal', async () => {
  const create = vi.spyOn(URL, 'createObjectURL');
  const request = vi.fn().mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(new Response('<html/>')).mockResolvedValueOnce(sheet());
  vi.stubGlobal('fetch', request);
  const scope = effectScope();
  const source = scope.run(useMapImages)!;
  expect(await source(first)).toBe(first);
  expect(await source(first)).toBe(first);
  const result = source(first);
  scope.stop();
  expect(await result).toBe('');
  expect(create).not.toHaveBeenCalled();
});
