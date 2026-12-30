import { shallowRef } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { clientView, findView, flushView, mountView } from './helpers/clientView';
import WorldRim from '../src/components/pages/world/WorldRim.vue';
import { atlasSpace } from '../src/entities/world/atlasSpace';
import { rowHeight, spacing } from '../src/entities/world/mapScene';
import type { WorldNode } from '../src/entities/world/types';

clientView(WorldRim, 'components/pages/world/WorldRim.vue');
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it.each([false, true])('clips the gaze to the dark side, reduced motion = %s', async reduced => {
  const space = atlasSpace([{ id: 1, type: 'WORLD', map: { x: -2, y: -2, width: 5, height: 5 } } as WorldNode])!;
  const ref = shallowRef<InstanceType<typeof WorldRim>>();
  // The component captures the generator at setup. Control the first draw and the next entry.
  const random = vi.spyOn(Math, 'random').mockReturnValue(.5);
  const { root, app } = mountView(WorldRim, () => ({ ref }));
  vi.stubGlobal('document', { hidden: false });
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) });
  const view = space.limit({ x: 10000, y: 10000, width: 350, height: 210 });
  const gaze = () => findView(root, n => n.props.class === 'gaze');
  ref.value!.draw(space, view, 1, false);
  await flushView();
  expect(findView(root, n => n.tag === 'svg')?.props['aria-hidden']).toBe('true');
  expect(gaze()).toBeUndefined();
  ref.value!.draw(space, view, 1, true);
  await flushView();
  expect(gaze()).toBeUndefined();
  random.mockReturnValue(.499);
  ref.value!.draw(space, view, 1, true);
  await flushView();
  expect(gaze()).toBeUndefined();
  ref.value!.draw(space, { ...view, x: (spacing - view.width) / 2, y: (rowHeight - view.height) / 2 }, 1, true);
  ref.value!.draw(space, view, 1, true);
  await flushView();
  if (reduced) expect(gaze()).toBeUndefined();
  else {
    expect(gaze()?.parent?.parent?.props['clip-path']).toMatch(/^url\(#world-rim-\d+-void\)$/);
    gaze()!.props.onAnimationend({ target: null, currentTarget: null });
    await flushView();
    expect(gaze()).toBeUndefined();
  }
  app.unmount();
});
