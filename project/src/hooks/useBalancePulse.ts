import { ref, watch } from 'vue';
import { creditUnits } from '@/entities/world/credits';

const amount = (input: unknown) => {
  try { return creditUnits(String(input)); } catch { return null; }
};

/** Compare confirmed decimal amounts, not rounded labels or intermediate animation frames. */
export function useBalancePulse(value: () => unknown, identity: () => unknown) {
  const direction = ref('');
  watch([() => amount(value()), identity], ([next, owner], [previous, oldOwner], cleanup) => {
    direction.value = '';
    if (owner !== oldOwner || next === null || previous === null || next === previous
      || typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    direction.value = next > previous ? 'credit-up' : 'credit-down';
    const timer = setTimeout(() => { direction.value = ''; }, 900);
    cleanup(() => clearTimeout(timer));
  });
  return direction;
}
