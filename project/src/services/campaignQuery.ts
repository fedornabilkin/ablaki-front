import type { LocationQuery } from 'vue-router';

// Only public campaign tags may follow a user to a different destination.
export function campaignQuery(source: LocationQuery): Record<string, string> {
  const query: Record<string, string> = {};
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
    const value = source[key];
    if (typeof value === 'string' && value.trim()) query[key] = value;
  }
  return query;
}
