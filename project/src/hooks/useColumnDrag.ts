import { shallowRef, watch, type Ref } from 'vue';

// Both trays use horizontal drag. Vertical motion belongs to the scrolling list.
export function useColumnDrag<T>(disabled: Ref<boolean>, drop: (bag: boolean, item: T) => void) {
  const drag = shallowRef<{
    id: number; bag: boolean; item: T; start: number; x: number; y: number;
    target: HTMLElement; moving: boolean; over: boolean;
  }>();
  function cancel() { drag.value = undefined; }
  watch(disabled, cancel, { flush: 'sync' });
  function start(e: PointerEvent, bag: boolean, item: T) {
    if (disabled.value || e.button !== 0 || !e.isPrimary || drag.value) return cancel();
    const button = e.currentTarget as HTMLElement;
    const target = button.closest('.columns')?.querySelector<HTMLElement>(bag ? '.store' : '.bag');
    if (!target) return;
    button.setPointerCapture(e.pointerId);
    drag.value = { id: e.pointerId, bag, item, start: e.clientX, x: e.clientX, y: e.clientY, target, moving: false, over: false };
  }
  function move(e: PointerEvent) {
    const d = drag.value;
    if (!d || d.id !== e.pointerId) return;
    const x = e.clientX, y = e.clientY, box = d.target.getBoundingClientRect();
    const over = x >= box.left && x < box.right && y >= box.top && y < box.bottom;
    drag.value = { ...d, x, y, over, moving: d.moving || Math.abs(d.start - x) >= 8 };
  }
  function end(e: PointerEvent) {
    move(e);
    const d = drag.value;
    cancel();
    if (d?.id === e.pointerId && d.moving && d.over) void drop(d.bag, d.item);
  }
  return { drag, start, move, end, cancel };
}
