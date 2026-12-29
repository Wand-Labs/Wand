import { createContext, useContext, useMemo } from 'react';
import type { Filters } from './GridFilters';

/**
 * The values a model's tab keeps its records to (values), and the whole scope they are part of.
 * Unlike the rest of a scope they are not fixed in forms: a new record starts with them, and a
 * record can be changed to leave the tab (a "Draft" tab's record becoming "Sent").
 */
export const TabValues = createContext<{ scope: Filters; values: Filters } | null>(null);

/** What a form opened from this scope has fixed, and what a new record only starts with. */
export function useFormScope(scope?: Filters): { fixed?: Filters; starts?: Filters } {
  const tab = useContext(TabValues);
  return useMemo(() => {
    if (!tab || tab.scope !== scope) return { fixed: scope };
    const fixed = Object.fromEntries(Object.entries(tab.scope).filter(([field]) => !(field in tab.values)));
    return { fixed: Object.keys(fixed).length ? fixed : undefined, starts: tab.values };
  }, [tab, scope]);
}
