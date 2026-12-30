import { computed, inject, ref, watch, type InjectionKey, type ShallowRef } from 'vue';
import type { Build } from '@/services/api/simpleWorld';
import { workPercent } from '@/entities/world/mapSignals';
import type { WorldNode } from '@/entities/world/types';
import { projectedBuildSeconds } from '@/entities/world/buildProgress';

export type WorkSignal = { id: number; repair: boolean; until: number; received: number; progress?: number };
export const atlasWorkKey: InjectionKey<ShallowRef<WorkSignal | undefined>> = Symbol('atlasWork');

export function displayedProgress(node: WorldNode, live?: WorkSignal) {
  return live?.id === node.id && Date.now() - live.received < 60000 ? live.progress : workPercent(node);
}

// A successful panel receipt can arrive before the next map snapshot.
export function panelSignal(build: Build, justStarted = false): WorkSignal {
  let seconds = justStarted ? 60 : 0;
  if (build.server_time) {
    for (const shift of build.live_work ?? []) {
      seconds = Math.max(seconds, shift.last_seen_at + 60 - build.server_time);
    }
  }
  const remaining = build.required_seconds - projectedBuildSeconds(build, 0);
  const ttl = build.status === 'building' ? Math.max(0, Math.min(60, seconds, remaining)) : 0;
  const received = Date.now();
  const progress = build.status === 'building' && build.required_seconds > 0
    ? Math.min(100, Math.floor(100 * projectedBuildSeconds(build, 0) / build.required_seconds)) : undefined;
  return { id: build.node_id, progress, repair: build.job_kind === 'repair', until: received + 1000 * ttl, received };
}

// One expiry timer per visible scene, no polling or renewal on pan.
export function useWorkTools(objects: () => { node: WorldNode; transform: string }[]) {
  const panel = inject(atlasWorkKey, undefined);
  const clock = ref(0);
  const tools = computed(() => {
    const now = Math.max(clock.value, Date.now());
    return objects().flatMap(({ node, transform }) => {
      const reading = panel?.value;
      const snapshot = node.details.work_live_until;
      const local = reading?.id === node.id && now < reading.received + 60000 ? reading : undefined;
      const until = local?.until ?? (typeof snapshot === 'number' ? snapshot : 0);
      if (until <= now || (!local && node.status === 'paused') || node.status === 'archived') return [];
      return [{ id: node.id, transform, until, repair: local?.repair ?? !!node.details.repair_active }];
    });
  });
  watch(tools, (current, _, cleanup) => {
    if (!current.length) return;
    const next = Math.min(...current.map(t => t.until));
    const timer = setTimeout(() => { clock.value = Date.now(); }, Math.max(1, next - Date.now()));
    cleanup(() => clearTimeout(timer));
  }, { immediate: true });
  return tools;
}
