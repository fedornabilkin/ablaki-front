import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it('restores a known layout and ignores arbitrary values in browser storage', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: values.get.bind(values), setItem: values.set.bind(values) });
  const { currentDesign, selectDesign } = await import('../src/theme/design');
  expect(currentDesign.value).toBe('panorama');
  selectDesign('columns');
  expect(values.get('ablakin.design')).toBe('columns');
  vi.resetModules();
  expect((await import('../src/theme/design')).currentDesign.value).toBe('columns');
  values.set('ablakin.design', 'constructor');
  vi.resetModules();
  expect((await import('../src/theme/design')).currentDesign.value).toBe('panorama');
});

it('can switch layouts when the browser denies storage access', async () => {
  const denied = () => { throw new Error('Storage disabled'); };
  vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
  const { currentDesign, selectDesign } = await import('../src/theme/design');
  expect(currentDesign.value).toBe('panorama');
  selectDesign('compact');
  expect(currentDesign.value).toBe('compact');
});
