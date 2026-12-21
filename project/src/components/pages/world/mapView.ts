import type { InjectionKey, Ref } from 'vue';

export type Modifiers = Partial<Pick<MouseEvent, 'ctrlKey' | 'metaKey' | 'shiftKey'>>;

// A demo route can supply its own node URL. Both routes use the world board.
export const mapViewKey: InjectionKey<{
  id: Ref<number | undefined>;
  link: (id: number) => string;
}> = Symbol('world-map-view');
