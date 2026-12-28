import type { RouterScrollBehavior } from 'vue-router';

export const scrollBehavior: RouterScrollBehavior = (to, from, saved) => {
  if (saved) return saved;
  const atlas = /^\/world\/(camp|atlas\/[^/]+)(\/|$)/;
  if (atlas.test(to.path) && atlas.test(from.path)) return false;
  if (to.path === from.path) return false;
  return {top: 0};
};
