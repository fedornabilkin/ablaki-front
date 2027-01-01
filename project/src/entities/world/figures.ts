// Map-local coordinates. The server expresses time relative to its snapshot.
type Address = [number, number, number];
type Leg = [number, number, number, number, number, number, number];
export interface Figure { at: Address; legs?: Leg[] }

function tuple(a: unknown, n: number): a is number[] {
  return Array.isArray(a) && a.length === n && a.every(Number.isFinite) && Number.isSafeInteger(a[0]) && a[0] > 0;
}

export function readFigures(data: unknown): Figure[] {
  const rows = (data as { figures?: Figure[] } | null)?.figures;
  if (!Array.isArray(rows) || rows.length > 100) return [];
  return rows.filter(row => {
    if (!tuple(row?.at, 3) || !row.at.every(Number.isSafeInteger)) return false;
    const legs = row.legs;
    if (legs === undefined) return true;
    if (!Array.isArray(legs) || !legs.length || legs.length > 80) return false;
    if (!legs.every((a, i) => tuple(a, 7) && a[2] >= a[1] && (i ? a[1] === legs[i - 1][2] : a[1] <= 0))) return false;
    const last = legs[legs.length - 1];
    return last[0] === row.at[0] && last[5] === row.at[1] && last[6] === row.at[2];
  });
}

export function figureAt(row: Figure, elapsed: number): Address {
  const a = row.legs?.find(leg => leg[2] > elapsed && leg[2] > leg[1]);
  if (!a) return row.at;
  const k = Math.max(0, (elapsed - a[1]) / (a[2] - a[1]));
  return [a[0], a[3] + (a[5] - a[3]) * k, a[4] + (a[6] - a[4]) * k];
}

// Local isometric +x and +y both project to the right. Stop exactly on the last server sample.
export function figurePose(row: Figure, elapsed: number, reduced: boolean) {
  const leg = row.legs?.find(l => l[1] <= elapsed && elapsed < l[2]);
  if (!leg || reduced || (leg[3] === leg[5] && leg[4] === leg[6])) return;
  const phase = (elapsed - row.legs![0][1]) * Math.PI / 380;
  const foot = 3.6 * Math.sin(phase);
  const right = leg[5] - leg[3] + leg[6] - leg[4] >= 0;
  return {
    body: 'translate(0 ' + (-1.4 * Math.abs(Math.cos(phase))).toFixed(2) + ') scale(' + (right ? 1 : -1) + ' 1)',
    left: 'translate(' + foot.toFixed(2) + ' ' + Math.min(0, 2 * Math.cos(phase)).toFixed(2) + ')',
    right: 'translate(' + (-foot).toFixed(2) + ' ' + Math.min(0, -2 * Math.cos(phase)).toFixed(2) + ')',
  };
}
