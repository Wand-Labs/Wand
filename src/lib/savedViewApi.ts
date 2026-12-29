import { api } from './api';
import type { ChartConfig } from './chartApi';
import type { PivotLayout } from './dataApi';

/** How a grid looked when it was kept as a view. */
export interface SavedViewConfig {
  /** table, pivot, chart or a widget view's id. */
  view: string;
  search?: string | null;
  filters?: Record<string, string>;
  sort?: { column: string; direction: 'ascending' | 'descending' } | null;
  order?: string[];
  hidden?: string[];
  /** null: the builder's frozen columns. */
  pinned?: string[] | null;
  widths?: Record<string, number>;
  pivot?: PivotLayout | null;
  /** null: the chart as the builder made it. */
  chart?: ChartConfig | null;
}

/** A view of a grid or model someone made, for themselves or shared with their company (backend: MetaSavedView). */
export interface SavedView {
  id: number;
  name: string;
  config: SavedViewConfig;
  is_shared: boolean;
  /** Who made it, when that is someone else. */
  by: string | null;
  can_edit: boolean;
}

export const savedViewApi = {
  list: (metaId: number) => api<SavedView[]>(`/metas/${metaId}/views`),
  add: (metaId: number, input: Pick<SavedView, 'name' | 'config' | 'is_shared'>) => api<SavedView>(`/metas/${metaId}/views`, { method: 'POST', body: JSON.stringify(input) }),
  save: (metaId: number, id: number, input: Partial<Pick<SavedView, 'name' | 'config' | 'is_shared'>>) =>
    api<SavedView>(`/metas/${metaId}/views/${id}`, { method: 'PUT', body: JSON.stringify(input) }),
  remove: (metaId: number, id: number) => api<void>(`/metas/${metaId}/views/${id}`, { method: 'DELETE' }),
};

const byKey = (o: object | null | undefined) => Object.entries(o ?? {}).sort(([a], [b]) => a.localeCompare(b));

/** Whether two views look the same. The server sends an empty object back as [] and '' as null. */
export function sameView(a: SavedViewConfig, b: SavedViewConfig): boolean {
  const told = (c: SavedViewConfig) =>
    JSON.stringify([
      c.view, c.search ?? '', byKey(c.filters), c.sort ? [c.sort.column, c.sort.direction] : null, c.order ?? [], c.hidden ?? [], c.pinned ?? null, byKey(c.widths),
      c.pivot ? [c.pivot.rows, c.pivot.cols, c.pivot.agg, c.pivot.value ?? ''] : null,
      c.chart ? [c.chart.type ?? null, c.chart.x ?? null, c.chart.bucket ?? null, (c.chart.measures ?? []).map((m) => [m.agg, m.column ?? null])] : null,
    ]);
  return told(a) === told(b);
}

const pickedKey = (metaId: number) => `grid_own_view_${metaId}`;

/** The view this person opened last on this grid, in this browser. */
export function readPickedView(metaId: number): number | null {
  try {
    return Number(localStorage.getItem(pickedKey(metaId))) || null;
  } catch {
    return null;
  }
}

export function savePickedView(metaId: number, id: number | null) {
  try {
    if (id) localStorage.setItem(pickedKey(metaId), String(id));
    else localStorage.removeItem(pickedKey(metaId));
  } catch {
    // Storage can be blocked; the pick lasts until the page reloads.
  }
}
