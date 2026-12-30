import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { MetaParam } from '../lib/metaApi';
import { filtersOf, RuleVars } from './fieldRules';

/** setLookupCriteria(path, {field: value}): exact values a lookup's records must have, by path (lines.item_id). */
export type LookupCriteria = Record<string, Record<string, string>>;

const LookupCriteriaContext = createContext<{ all: LookupCriteria; prefix: string }>({ all: {}, prefix: '' });

/** The form's lookup criteria, for every lookup inside (a detail adds its name with LookupCriteriaScope). */
export function LookupCriteriaProvider({ value, children }: { value: LookupCriteria; children: ReactNode }) {
  const ctx = useMemo(() => ({ all: value, prefix: '' }), [value]);
  return <LookupCriteriaContext.Provider value={ctx}>{children}</LookupCriteriaContext.Provider>;
}

/** Lookups inside a detail's lines go by detail.field. */
export function LookupCriteriaScope({ detail, children }: { detail: string; children: ReactNode }) {
  const { all, prefix } = useContext(LookupCriteriaContext);
  const ctx = useMemo(() => ({ all, prefix: `${prefix}${detail}.` }), [all, prefix, detail]);
  return <LookupCriteriaContext.Provider value={ctx}>{children}</LookupCriteriaContext.Provider>;
}

/** What this lookup's records must have: its own filters (fieldRules) and what a script set for it where it sits, or undefined. */
export function useLookupCriteria(param: MetaParam): Record<string, string> | undefined {
  const { all, prefix } = useContext(LookupCriteriaContext);
  const both = JSON.stringify({ ...filtersOf(param, useContext(RuleVars)), ...all[prefix + param.field_path] });
  return useMemo(() => (both === '{}' ? undefined : (JSON.parse(both) as Record<string, string>)), [both]);
}
