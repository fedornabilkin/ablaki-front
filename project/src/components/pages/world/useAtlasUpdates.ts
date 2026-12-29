import { watch, type Ref } from 'vue';
import type { Activity } from '@/services/api/worldActivity';
import type { AtlasTile } from '@/entities/world/campAtlas';
import { accessible } from '@/entities/world/mapZoom';

const buildingEvents = new Set(['world.construction.started', 'world.construction.finished',
  'world.repair.started', 'world.building.repaired']);

export function useAtlasUpdates(
  current: () => AtlasTile | undefined, visible: (id: number) => boolean, editing: Ref<boolean>,
  refresh: (tile: AtlasTile, changes: Set<number>, valid: () => boolean) => Promise<unknown>,
) {
  let enqueue = (_node: number, _events: Activity[], _recovered: boolean) => {};
  let commit = (_id: number) => {};
  let resume = () => {};
  watch(editing, () => resume());
  watch(() => current()?.node.id, (id, _, cleanup) => {
    if (!id) return;
    let pending = new Set<number>();
    let reconcile = false, running = false, stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    function schedule() {
      if (stopped || running || editing.value || timer || (!pending.size && !reconcile)) return;
      timer = setTimeout(flush, 200);
    }
    async function flush() {
      clearTimeout(timer);
      timer = undefined;
      const tile = current();
      if (stopped || running || editing.value || !tile || tile.node.id !== id) return;
      const changes = pending;
      pending = new Set();
      reconcile = false;
      running = true;
      try {
        await refresh(tile, changes, () => !stopped && !editing.value && current() === tile);
      } finally {
        // The user may have opened the build dialog while the read was in flight.
        if (!stopped && editing.value) reconcile = true;
        running = false;
        schedule();
      }
    }
    enqueue = (node, events, recovered) => {
      const tile = current();
      if (stopped || node !== id || !tile || !accessible(tile.node)) return;
      for (const event of events) {
        if (event.world_id !== tile.node.root_id || !event.node_id || !buildingEvents.has(event.type)) continue;
        const target = event.node_id === node ? tile.node : tile.map.items.find(n => n.id === event.node_id && n.parent_id === node);
        if (target && accessible(target) && (target.id === node || visible(target.id))) pending.add(target.id);
      }
      reconcile ||= recovered;
      schedule();
    };
    // A completed operation already requires a read. Fold queued notifications into it.
    commit = changed => { pending.add(changed); void flush(); };
    resume = schedule;
    cleanup(() => { stopped = true; clearTimeout(timer); });
  }, { immediate: true, flush: 'sync' });
  return {
    reconcile: (node: number, changes: Activity[], recovered: boolean) => enqueue(node, changes, recovered),
    committed: (changed: number) => commit(changed),
  };
}
