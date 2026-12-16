import { apiClient, readApi } from '@/services/httpClient';
import config from '@/config/config';
import { integer, record, parseWorldQuote } from './world';
import { creditAmount, creditUnits, investmentAmount } from '@/entities/world/credits';
import { budgetBranch, type ChildBalances, type GrantTarget } from '@/entities/world/budgetTree';
import { totalAmount } from './worldFinanceReport';
const invalid = (): never => { throw new Error('invalid-economy-response'); };
const text = (value: unknown, max = 255) => typeof value === 'string' && value.length <= max ? value : invalid();
const boolean = (value: unknown) => typeof value === 'boolean' ? value : invalid();
const id = (value: unknown) => integer(value, 1, 2147483647);
const url = (node: number, suffix: string) => config.makeApiUrl(`v1/world/nodes/${id(node)}/${suffix}`);
function collectionRule(value: unknown) {
  if (value === null) return null;
  const r = record(value), loss = r.loss_policy === null ? null : record(r.loss_policy);
  if (!['root', 'unconfigured', 'published'].includes(String(r.status)) || r.basis !== 'collected_revenue') invalid();
  const source = r.source === 'world' || r.source === 'parent' ? r.source : null;
  const rule = { source, parentName: typeof r.parent_name === 'string' ? text(r.parent_name) : null, revision: id(r.revision), parent_node_id: r.parent_node_id === null ? null : id(r.parent_node_id), status: text(r.status, 24),
    rate_bps: r.rate_bps === null ? null : integer(r.rate_bps, 0, 10000), due_seconds: r.due_seconds === null ? null : integer(r.due_seconds, 3600, 31536000),
    loss: loss ? { protected_seconds: integer(loss.protected_seconds, 0, 31536000), period_seconds: integer(loss.loss_period_seconds, 3600, 2592000), rate_bps: integer(loss.loss_rate_bps, 0, 10000) } : null };
  if (rule.status === 'published' && (rule.rate_bps === null || (!source && (rule.due_seconds === null || !rule.loss)))) invalid();
  return rule;
}
export type { ChildBalances, GrantTarget } from '@/entities/world/budgetTree';
export type CollectionLevel = number | 'first_two' | 'all';

function childBalances(value: unknown): ChildBalances {
  const row = record(value);
  const budget = totalAmount(row.budget), available = totalAmount(row.available);
  if (creditUnits(available) > creditUnits(budget) || !Array.isArray(row.levels) || !row.levels.length || row.levels.length > 32) return invalid();
  const levels = row.levels.map((depth, index) => integer(depth, index + 1, index + 1));
  return { budget, available, levels };
}

export function collectionLevel(value: unknown): CollectionLevel {
  return value === 'all' || value === 'first_two' ? value : integer(value, 1, 32);
}

export async function previewBudgetCollection(node: number, level: CollectionLevel) {
  const input = { level: collectionLevel(level) };
  const quote = parseWorldQuote((await apiClient.post(url(node, 'budget-collect-preview'), input)).data);
  const terms = quote.terms;
  if (terms.node_id !== node || terms.level !== level || terms.currency !== 'Cr' || terms.amount === '0.0000') invalid();
  if (quote.expires_at <= quote.server_time || !quote.expected_revisions[`node:${node}`]) invalid();
  // Legacy quotes only carried the parent revision. A detailed quote must identify the same destination account.
  if (terms.destination_id !== undefined || terms.plan_hash !== undefined) {
    if (!quote.expected_revisions[`account:${integer(terms.destination_id, 1)}`]
      || typeof terms.plan_hash !== 'string' || !/^[a-f0-9]{64}$/.test(terms.plan_hash)) invalid();
  }
  return { quote, input, amount: creditAmount(terms.amount), count: integer(terms.count, 1) };
}

export async function loadNodeEconomy(node: number, page: number, includeTargets = false) {
  const r = record((await readApi(url(node, 'economy'), { params: includeTargets ? { page, include: 'grant_targets' } : { page } })).data), entries = record(r.entries), meta = record(entries._meta);
  if (r.currency !== 'Cr' || !Array.isArray(entries.items) || entries.items.length > 50) invalid();
  const b = r.balances === null ? null : record(r.balances), owner = boolean(r.can_view_finances);
  const rule = collectionRule(r.collection_rule), collect = boolean(r.collect_available), pay = boolean(r.can_pay), catchingUp = boolean(r.treasury_catching_up);
  if (owner !== (b !== null) || (!owner && (entries.items.length || rule || collect || pay || catchingUp)) || (collect && (rule?.status !== 'published' || catchingUp))) invalid();
  const items = entries.items.map(value => { const item = record(value); return { id: id(item.id), kind: text(item.kind, 32), amount: creditAmount(item.amount), purpose: text(item.purpose), created_at: integer(item.created_at) }; });
  const total = integer(meta.totalCount), pageSize = integer(meta.perPage, 50, 50), currentPage = integer(meta.currentPage, 1, 1000000);
  if (integer(meta.pageCount) !== Math.ceil(total / pageSize) || new Set(items.map(i => i.id)).size !== items.length || id(r.node_id) !== node) invalid();
  const child = r.child_policy == null ? null : record(r.child_policy);
  const childPolicy = child ? { rate: integer(child.rate_bps, 0, 10000), configured: boolean(child.configured_here), world: boolean(child.world) } : null;
  const canGrant = owner && boolean(r.can_grant);
  const rawTargets = canGrant ? r.grant_targets ?? [] : [];
  if (!Array.isArray(rawTargets)) return invalid();
  const seen = new Set([node]);
  const targets: GrantTarget[] = rawTargets.map((raw: unknown) => {
    const t = record(raw), target = id(t.id);
    if (seen.has(target)) return invalid();
    seen.add(target);
    return { id: target, name: text(t.name), parent_id: t.parent_id === null ? null : id(t.parent_id) };
  });
  const balances = b ? { budget: creditAmount(b.budget), reserved: creditAmount(b.reserved), available: creditAmount(b.available), treasury: creditAmount(b.treasury) } : null;
  const branch = owner && balances && r.budget_tree != null ? budgetBranch(r.budget_tree, node, balances) : null;
  const children = branch ? branch.children : owner && r.child_balances != null ? childBalances(r.child_balances) : null;
  return { targets, branch, children, unified: r.unified_budget === true, childPolicy, treasury_enabled: r.treasury_enabled === undefined ? true : boolean(r.treasury_enabled), node_id: node, balances,
    can_invest: boolean(r.can_invest), can_grant: canGrant, wallet_ready: boolean(r.wallet_ready), can_collect: collect, can_pay: pay, catching_up: catchingUp, rule, entries: { items, total, pageSize, currentPage } };
}
export async function loadObligations(node: number, page: number) {
  const r = record((await readApi(url(node, 'obligations'), { params: { page } })).data), meta = record(r._meta);
  if (id(r.node_id) !== node || !Array.isArray(r.items) || r.items.length > 50) invalid();
  const items = (r.items as unknown[]).map(value => {
    const item = record(value);
    if (item.status !== 'pending' && item.status !== 'paid') invalid();
    const paid = item.paid_at === null ? null : integer(item.paid_at);
    if ((item.status === 'paid') !== (paid !== null)) invalid();
    return { id: id(item.id), amount: creditAmount(item.amount), parent_node_id: id(item.parent_node_id), rule_revision: id(item.rule_revision),
      status: item.status as 'pending' | 'paid', due_at: integer(item.due_at), paid_at: paid };
  });
  const total = integer(meta.totalCount), pageSize = integer(meta.perPage, 50, 50), currentPage = integer(meta.currentPage, 1, 1000000);
  if (integer(meta.pageCount) !== Math.ceil(total / pageSize) || items.length > total || new Set(items.map(i => i.id)).size !== items.length) invalid();
  return { items, total, pageSize, currentPage, server_time: integer(r.server_time) };
}
export async function previewCollection(node: number) {
  const quote = parseWorldQuote((await apiClient.post(url(node, 'collect-preview'), {})).data), t = quote.terms;
  if (id(t.node_id) !== node || typeof t.plan_hash !== 'string' || !/^[a-f0-9]{64}$/.test(t.plan_hash)) invalid();
  return { quote, collected: creditAmount(t.collected), reserved: creditAmount(t.reserved_for_parent),
    budget_after: creditAmount(t.budget_after), available_after: creditAmount(t.available_after), treasury_after: creditAmount(t.treasury_after),
    parent_node_id: t.parent_node_id === null ? null : id(t.parent_node_id), more_pending: boolean(t.more_pending),
    rule_revision: id(t.rule_revision), due_seconds: integer(t.due_seconds, 3600, 31536000) };
}
export async function previewBudgetGrant(node: number, destination: number, amount: string, purpose: string) {
  const input = { destination_node_id: id(destination), amount: investmentAmount(amount), purpose: purpose.trim() };
  if (node === destination || !input.purpose || input.purpose.length > 255) invalid();
  const quote = parseWorldQuote((await apiClient.post(url(node, 'budget-grant-preview'), input)).data), terms = quote.terms;
  if (terms.source_node_id !== node || terms.destination_node_id !== destination || terms.amount !== input.amount
    || terms.purpose !== input.purpose || terms.currency !== 'Cr' || quote.expires_at <= quote.server_time) invalid();
  const source = integer(terms.source_budget_id, 1), target = integer(terms.destination_budget_id, 1);
  const revisions = quote.expected_revisions;
  if (source === target || !revisions[`node:${node}`] || !revisions[`node:${destination}`]
    || !revisions[`account:${source}`] || !revisions[`account:${target}`]) invalid();
  const sourceAvailableAfter = creditAmount(terms.source_available_after), destinationBudgetAfter = creditAmount(terms.destination_after);
  if (creditUnits(sourceAvailableAfter) > creditUnits(creditAmount(terms.source_after))
    || creditUnits(destinationBudgetAfter) < creditUnits(input.amount)) invalid();
  return { quote, input, sourceAvailableAfter, destinationBudgetAfter };
}
export async function previewPayment(node: number, obligation: number) {
  const input = { obligation_id: id(obligation) };
  const quote = parseWorldQuote((await apiClient.post(url(node, 'pay-preview'), input)).data), t = quote.terms;
  if (id(t.node_id) !== node || id(t.obligation_id) !== obligation || t.destination !== 'parent_treasury') invalid();
  return { quote, input, amount: creditAmount(t.payment_amount), parent_node_id: id(t.parent_node_id), budget_after: creditAmount(t.budget_after), reserved_after: creditAmount(t.reserved_after) };
}
export function childPolicyInput(value: unknown) {
  const r = record(value);
  if (r.scope !== 'children') invalid();
  return { scope: 'children', rate_bps: r.rate_bps === null ? null : integer(r.rate_bps, 0, 10000) };
}
export async function previewChildPolicy(node: number, rate: number | null) {
  const input = childPolicyInput({ scope: 'children', rate_bps: rate });
  const quote = parseWorldQuote((await apiClient.post(url(node, 'finance-policy-preview'), input)).data);
  if (quote.terms.node_id !== node || quote.terms.scope !== input.scope || quote.terms.rate_bps !== rate) invalid();
  return { quote, input, effective: integer(quote.terms.effective_bps, 0, 10000) };
}
export interface FinancePolicyInput { rate_bps: number; due_seconds: number; protected_seconds: number; loss_period_seconds: number; loss_rate_bps: number; reason: string }
export function financePolicyInput(value: unknown): FinancePolicyInput {
  const r = record(value), reason = text(r.reason).trim();
  if (!reason) invalid();
  return { rate_bps: integer(r.rate_bps, 0, 10000), due_seconds: integer(r.due_seconds, 3600, 31536000), protected_seconds: integer(r.protected_seconds, 0, 31536000),
    loss_period_seconds: integer(r.loss_period_seconds, 3600, 2592000), loss_rate_bps: integer(r.loss_rate_bps, 0, 10000), reason };
}
export async function previewFinancePolicy(node: number, payload: FinancePolicyInput) {
  const input = financePolicyInput(payload), quote = parseWorldQuote((await apiClient.post(url(node, 'finance-policy-preview'), input)).data), t = quote.terms;
  for (const key of Object.keys(input) as (keyof FinancePolicyInput)[]) if (t[key] !== input[key]) invalid();
  if (id(t.node_id) !== node || t.basis !== 'collected_revenue' || t.existing_receipts_unchanged !== true || t.existing_obligations_unchanged !== true) invalid();
  return { quote, input, revision: id(t.revision), parent_node_id: t.parent_node_id === null ? null : id(t.parent_node_id) };
}
export async function previewInvestment(node: number, amount: string, purpose: string) {
  const input = { amount: investmentAmount(amount), purpose: purpose.trim() };
  const quote = parseWorldQuote((await apiClient.post(url(node, 'invest-preview'), input)).data), t = quote.terms;
  if (id(t.node_id) !== node || t.currency !== 'Cr' || t.destination !== 'budget' || t.automatic_return !== false || t.amount !== input.amount || t.purpose !== input.purpose) invalid();
  return { quote, input, name: text(t.node_name, 120), amount: creditAmount(t.amount), wallet_before: creditAmount(t.wallet_before), wallet_after: creditAmount(t.wallet_after) };
}
