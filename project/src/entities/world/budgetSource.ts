// Only a pending command for this object may be reconciled in its budget panel.
export function budgetSource(path: string): number | undefined {
  const match = /^\/nodes\/([1-9]\d*)\/(?:invest|budget-grant|budget-collect|finance-policy|collect|pay)$/.exec(path);
  return match && Number.isSafeInteger(Number(match[1])) ? Number(match[1]) : undefined;
}
