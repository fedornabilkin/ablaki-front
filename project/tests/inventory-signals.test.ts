import { expect, it, vi } from 'vitest';
import { announceInventoryChange, observeInventoryChanges } from '../src/services/inventorySignals';

it('broadcasts one hint without echoing it into the submitting panel or persisting account data', () => {
  const channels = new Set<Bus>();
  class Bus {
    onmessage?: (e: { data: string }) => void;
    constructor() { channels.add(this); }
    postMessage(data: string) {
      for (const other of channels) if (this !== other) other.onmessage?.({ data });
    }
    close() { channels.delete(this); }
  }
  vi.stubGlobal('window', { BroadcastChannel: Bus });
  const refresh = vi.fn(), foreign = new Bus(), received = vi.fn();
  foreign.onmessage = received;
  const stop = observeInventoryChanges(refresh);
  try {
    announceInventoryChange();
    expect(received).toHaveBeenCalledExactlyOnceWith({ data: 'changed' });
    expect(refresh).not.toHaveBeenCalled();
    foreign.postMessage('unrelated');
    foreign.postMessage('changed');
    expect(refresh).toHaveBeenCalledOnce();
  } finally { stop(); vi.unstubAllGlobals(); }
  expect(channels.size).toBe(1);
});
