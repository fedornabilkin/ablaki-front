<script setup lang="ts">
import { computed, onScopeDispose, shallowReactive, shallowRef, ref, watch } from 'vue';
import { campsite, type AtlasTile } from '@/entities/world/campAtlas';
import type { MapPoint } from '@/entities/world/coordinates';
import { plotCenter, type PlotGrid, type View } from '@/entities/world/mapScene';
import { figureCamps, figureAt, figurePose, readFigures, type Figure } from '@/entities/world/figures';
import { subscribeSocket } from '@/services/worldSocket';
import config from '@/config/config';

const props = defineProps<{ tiles: AtlasTile[]; focus: number; scale: number; grid: PlotGrid; view: View; offset: MapPoint }>();
const yards = computed(() => new Map(props.tiles.filter(t => {
  const parent = t.page.navigation?.breadcrumbs.at(-2);
  return !t.survey && t.node.id > 0 && parent && campsite(parent) && t.node.parent_id === parent.id;
}).map(t => [t.node.id, t])));
const camps = computed(() => figureCamps(yards.value, props.focus, props.grid, props.view));
const reduced = typeof window === 'undefined' ? undefined : window.matchMedia?.('(prefers-reduced-motion: reduce)');

function follow(id: number) {
  const frame = shallowRef<Figure[]>([]);
  const elapsed = ref(0);
  let stopped = false, dirty = false, linked = false, last = -Infinity;
  let pending: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout>, animation = 0, due = Infinity;
  function schedule(delay: number) {
    // Repeated socket failures must not postpone the first read or HTTP fallback.
    const next = performance.now() + delay;
    if (stopped || document.hidden || next >= due) return;
    clearTimeout(timer);
    due = next;
    timer = setTimeout(() => { due = Infinity; void load(); }, delay);
  }
  function reconcile() {
    if (pending) dirty = true;
    else schedule(Math.max(100, 750 - (performance.now() - last)));
  }
  async function load() {
    if (stopped || document.hidden || pending) return;
    const controller = pending = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    last = performance.now();
    try {
      const response = await fetch(config.makeApiUrl('v1/world/atlas') + '?view=figures&id=' + id,
        { signal: controller.signal, credentials: 'omit', cache: 'no-store' });
      const data = response.ok ? readFigures(await response.json()) : [];
      if (stopped || pending !== controller) return;
      cancelAnimationFrame(animation);
      const start = (last + performance.now()) / 2;
      const end = Math.max(0, ...data.map(f => f.legs?.at(-1)?.[2] ?? 0));
      frame.value = data;
      function paint() {
        const t = performance.now() - start;
        if (t >= end || t - elapsed.value >= (reduced?.matches ? 500 : 32)) elapsed.value = t;
        if (t < end) animation = requestAnimationFrame(paint);
      }
      elapsed.value = performance.now() - start;
      paint();
    } catch {
      if (pending === controller) frame.value = [];
    } finally {
      clearTimeout(timeout);
      if (pending === controller) {
        pending = undefined;
        if (dirty) { dirty = false; reconcile(); }
        else schedule(linked ? 30000 : 10000);
      }
    }
  }
  function clear() {
    cancelAnimationFrame(animation);
    clearTimeout(timer);
    due = Infinity;
    pending?.abort();
    pending = undefined;
    dirty = false;
    frame.value = [];
  }
  function visibility() {
    clear();
    if (!document.hidden) void load();
  }
  // Keep the single socket slot for the focused camp. Adjacent visible camps
  // retain their frames on hand-off and use the existing bounded HTTP fallback.
  function subscribe() {
    const unsubscribe = subscribeSocket('figures', () => ({ node: id }), data => {
      const msg = data as { ready?: boolean; changed?: boolean } | null;
      if (msg?.ready) {
        linked = true;
        if (last === -Infinity) schedule(0);
        else reconcile();
      } else if (msg?.changed) reconcile();
    }, revoked => {
      linked = false;
      if (revoked) clear();
      schedule(10000);
    });
    return () => {
      unsubscribe();
      linked = false;
      schedule(10000);
    };
  }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('online', reconcile);
  schedule(120);
  function dispose() {
    stopped = true;
    clear();
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('online', reconcile);
  }
  return { frame, elapsed, dispose, subscribe };
}

const feeds = shallowReactive(new Map<number, ReturnType<typeof follow>>());
watch(camps, ids => {
  if (typeof window === 'undefined') return;
  for (const [id, feed] of feeds) {
    if (ids.includes(id)) continue;
    feed.dispose();
    feeds.delete(id);
  }
  for (const id of ids) if (!feeds.has(id)) feeds.set(id, follow(id));
}, { immediate: true });
watch(() => camps.value[0], (id, _, cleanup) => {
  const feed = feeds.get(id);
  if (feed) cleanup(feed.subscribe());
}, { immediate: true });
onScopeDispose(() => feeds.forEach(feed => feed.dispose()));

const visible = computed(() => {
  const { view, scale, grid, offset } = props;
  const size = Math.min(3, Math.max(.52, .87 / scale));
  const stacks = new Map<string, number>();
  return [...feeds].flatMap(([camp, { frame, elapsed }]) => frame.value.flatMap(row => {
    const [id, x, y] = figureAt(row, elapsed.value);
    const tile = yards.value.get(id);
    if (!tile || tile.node.parent_id !== camp) return [];
    const point = plotCenter(grid, { x: x + tile.offset.x, y: y + tile.offset.y });
    if (point.x < view.x - 64 || point.x > view.x + view.width + 64 || point.y < view.y - 12 || point.y > view.y + view.height + 70) return [];
    const key = id + ':' + x + ':' + y;
    const i = stacks.get(key) || 0;
    stacks.set(key, i + 1);
    const dx = ((i % 5 + 1) >> 1) * (i % 2 ? -15 : 15);
    const dy = Math.floor(i / 5) * 9;
    const transform = 'translate(' + (point.x - offset.x + dx * size) + ' ' + (point.y - offset.y + dy * size) + ') scale(' + size + ')';
    return [{ transform, pose: figurePose(row, elapsed.value, !!reduced?.matches) }];
  }));
});
</script>

<template lang="pug">
g.walkers(v-if="visible.length" pointer-events="none" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round")
  g.walker(v-for="(pos,i) in visible" :key="i" :transform="pos.transform" :class="{ walking: !!pos.pose }" stroke="#291f21" stroke-width="1.5")
    ellipse(rx="10" ry="3.3" cy="0" fill="#20180e" opacity=".38" stroke="none")
    g(:transform="pos.pose?.body")
      path.foot(d="M-4 -9 L-4 -2 H-6" :transform="pos.pose?.left" fill="none" stroke-width="4")
      path.foot(d="M4 -9 L4 -2 H6" :transform="pos.pose?.right" fill="none" stroke-width="4")
      path(d="M-8 -24 Q-6 -34 0 -33 Q7 -33 8 -25 L6 -19 L9 -7 L5 -5 H-5 L-9 -7 L-8 -18Z" fill="#fff1cb" stroke="#fff1cb" stroke-width="3")
      path(d="M-6 -18 Q0 -23 6 -18 L9 -6 Q0 -2 -9 -6Z" fill="#24736e")
      path(d="M-4 -15 L-6 -8 M3 -14 L5 -8" stroke="#6bafa2" stroke-width="2")
      path(d="M-7 -20 L-10 -11 L-4 -15 Q1 -13 7 -18 L6 -21Z" fill="#f87831")
      circle(cy="-24" r="7.6" fill="#ffcf91")
      path(d="M-9 -24 Q-7 -36 1 -33 Q7 -32 9 -26 L5 -24 L2 -26 Q0 -23 -9 -24Z" fill="#76452d")
      path(d="M-5 -29 Q-2 -32 2 -31" stroke="#e5b478")
      path(d="M-2 -22 v1 M4 -22 v1" stroke-width="2")
</template>
