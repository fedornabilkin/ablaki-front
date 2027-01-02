import { readApi } from '@/services/httpClient';
import config from '@/config/config';
import { creditAmount, creditUnits } from '@/entities/world/credits';
import { integer, record } from './world';

const invalid = (): never => { throw new Error('invalid-estate-response'); };
const flag = (v: unknown) => typeof v === 'boolean' ? v : invalid();
const id = (v: unknown) => integer(v, 1, 2147483647);
type Materials = Record<string, number>;
function cost(input: unknown) {
  const v = record(input), goods: Materials = {};
  if (!Array.isArray(v.goods) || v.goods.length) {
    for (const [key, n] of Object.entries(record(v.goods))) {
      if (!/^[a-z][a-z0-9-]{0,79}$/.test(key)) invalid();
      goods[key] = integer(n, 1, 10000);
    }
  }
  return { fee: creditAmount(v.fee), goods };
}

function facility(value: unknown) {
  const r = record(value), point = record(r.cell);
  const code = r.code;
  if (code !== 'water-source' && code !== 'workshop-building' && code !== 'warehouse') return invalid();
  const price = cost(r), node = integer(r.node, 0, 2147483647), project = integer(r.project, 0, 2147483647);
  const selected = flag(r.selected), usable = flag(r.usable);
  if ((node && (creditUnits(price.fee) || Object.keys(price.goods).length)) ||
    (!node && (selected || project || usable)) || (project && usable)) return invalid();
  return { code, node, project, selected, usable, ...price, wear: integer(r.wear, 0, 10000),
    x: integer(point.x, -1000000, 1000000), y: integer(point.y, -1000000, 1000000) };
}

export function parseEstate(input: unknown, site: number) {
  const r = record(input);
  if (id(r.site_id) !== site || (r.kind !== 'estate' && r.kind !== 'house')
    || typeof r.token !== 'string' || !/^[a-f0-9]{64}$/.test(r.token)
    || !Array.isArray(r.parts) || !Array.isArray(r.receipts) || !Array.isArray(r.homes)) return invalid();
  const count = integer(r.count, 0, 6);
  const paid = cost(r.paid), credited = cost(r.credited), left = cost(r.left), full = cost(r.full);
  const parts = [...r.receipts, ...r.parts].map((part, i) => {
    if (integer(record(part).number, 1, 6) !== i + 1) invalid();
    return { number: i + 1, ...cost(part) };
  });
  const paidSum = (from: number, to: number) => parts.slice(from, to).reduce((total, p) => total + creditUnits(p.fee), 0n);
  if (parts.length !== 6 || r.receipts.length !== count || paidSum(0, count) !== creditUnits(paid.fee)
    || paidSum(count, 6) !== creditUnits(left.fee) || paidSum(0, 6) + creditUnits(credited.fee) !== creditUnits(full.fee)) invalid();
  for (const key of new Set([full, paid, credited, left, ...parts].flatMap(p => Object.keys(p.goods)))) {
    const qty = (from: number, to: number) => parts.slice(from, to).reduce((n, p) => n + (p.goods[key] || 0), 0);
    if (qty(0, count) !== (paid.goods[key] || 0) || qty(count, 6) !== (left.goods[key] || 0) ||
      qty(0, 6) + (credited.goods[key] || 0) !== full.goods[key]) invalid();
  }
  const cell = r.cell == null ? null : { x: integer(record(r.cell).x, -1000000, 1000000), y: integer(record(r.cell).y, -1000000, 1000000) };
  const homes = r.homes.map(v => { const home = record(v); return { id: id(home.id), name: String(home.label) }; });
  const done = flag(r.done), working = flag(r.working), paused = flag(r.paused);
  if (done && (r.kind !== 'estate' || count !== 6) || working && !count ||
    r.action !== null && r.action !== (paused ? 'resume' : working ? 'pause' : 'part')) invalid();
  const facilities = r.improvements === undefined ? [] : Array.isArray(r.improvements) && done ? r.improvements.map(facility) : invalid();
  if (new Set(facilities.map(v => v.code)).size !== facilities.length ||
    (facilities.some(v => v.selected) && facilities.length !== 1)) return invalid();
  const stages = r.yard_schedule === true, wall = stages && flag(r.wall), yard = stages && flag(r.yard);
  if (stages && (r.kind !== 'estate' || (wall && count < 1) || (yard && (!wall || count < 2)))) return invalid();
  return { facilities, stages, wall, yard, site, count, paid, credited, full, left, parts, homes, done, working, paused, cell,
    at: flag(r.at_site), verified: flag(record(r.credited).verified), house: integer(r.house_id, 0, 2147483647),
    active: r.action != null, budget: creditAmount(r.budget), short: creditAmount(r.personal),
    token: r.token, estate: r.kind === 'estate', changed: flag(r.changed), pause: flag(r.may_pause),
    version: id(r.version), build: integer(r.build_id, 0, 2147483647), seconds: integer(r.worked_seconds, 0, 2147483647),
    end: integer(r.work_to, 0, 2147483647), total: id(r.total_seconds) };
}

export async function loadEstate(site: number, home?: number) {
  const url = config.makeApiUrl('v1/world/nodes/' + id(site) + '/estate');
  return parseEstate((await readApi(home ? url + '?home=' + id(home) : url)).data, site);
}
