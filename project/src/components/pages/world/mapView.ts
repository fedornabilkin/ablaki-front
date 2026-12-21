import type { Component, InjectionKey, Ref } from 'vue';

export type Modifiers = Partial<Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>>;

// An alternative board only changes presentation and navigation. WorldMap
// still owns the selection, permissions, quotes and command lifecycle.
export const mapViewKey: InjectionKey<{
  board: Component;
  id: Ref<number | undefined>;
  link: (id: number) => string;
}> = Symbol('world-map-view');
