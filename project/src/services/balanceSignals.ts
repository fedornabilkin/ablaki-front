export interface BalanceChange { personal: boolean; objects: boolean }
type Refresh = (change: BalanceChange) => void;
let active: Refresh | undefined;

/** Rotate on login/logout. A command may outlive its view or even its account. */
export function setBalanceSession(refresh?: Refresh) { active = refresh; }

export function notifyBalances(change: BalanceChange) {
  if (change.personal || change.objects) active?.(change);
}

/** Called only after receipt validation. A replay is a reason to read, never a delta.
 * Unknown world writes are reconciled conservatively. Avoid reads for logistics and work pulses.
 */
export function beginWorldPayment(path: string) {
  const session = active;
  return (receipt: Record<string, unknown>) => {
    if (!session || session !== active) return;
    if (/\/(ground-(pick|drop)|rename|move|finance-policy|transfer)$/.test(path)) return;
    if (path.endsWith('/heartbeat')) {
      const work = receipt.work as { ended_at?: number } | undefined;
      const build = receipt.build as { status?: string } | undefined;
      if (!work?.ended_at && !receipt.paid_cr && build?.status !== 'completed') return;
    }
    session({
      personal: !/\/(budget-grant|budget-collect|collect|pay|starter-reserve)$/.test(path),
      objects: !/^\/?economy\/storage\//.test(path),
    });
  };
}
