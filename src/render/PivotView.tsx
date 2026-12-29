import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SwitchHorizontal01, XClose } from '@untitledui/icons';
import { Button as AriaButton } from 'react-aria-components';
import type { MetaParam } from '../lib/metaApi';
import type { WfmStatus } from '../lib/workflowApi';
import { ApiError } from '../lib/api';
import { dataApi, type ListQuery, type PivotAgg, type PivotLayout as Layout, type PivotResult, type PivotVersion } from '../lib/dataApi';
import { Alert } from '../components/ui';
import { ComboField, type ComboOption } from '../components/ComboField';
import { SkeletonTable } from '@/components/Skeletons';
import { Button } from '@/components/base/buttons/button';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { Cell, formatNumber } from './Cell';
import { PivotVersions } from './PivotVersions';
import { StatusBadge } from './StatusDialog';

/** The layout on screen, the version it was picked from, and whether it has been changed since. */
interface Shown {
  layout: Layout;
  version: number | null;
  changed: boolean;
}

/** The server takes this many of each (MetaDataController::pivot). */
const MAX = { rows: 4, cols: 3 };
const TYPES = ['string', 'text', 'integer', 'decimal', 'boolean', 'date', 'datetime', 'time'];
const AGGS: PivotAgg[] = ['count', 'sum', 'avg', 'min', 'max', 'show'];
const aggLabel = (agg: PivotAgg) =>
  ({ count: t('Count of records'), sum: t('Sum'), avg: t('Average'), min: t('Smallest'), max: t('Largest'), show: t('The value itself') })[agg];
const periodLabel = (period: string) => ({ day: t('Day'), month: t('Month'), quarter: t('Quarter'), year: t('Year') })[period] ?? period;

/** The columns a pivot can group by or show: plain values, no files, places or secrets. */
export const pivotParams = (columns: MetaParam[]) => columns.filter((p) => TYPES.includes(p.data_type) && p.render_type !== 'secret');

const nameOf = (p: MetaParam) => (p.id === -1 ? t('Status') : p.label_name || p.param_name);
const isNumber = (p: MetaParam) => ['integer', 'decimal'].includes(p.data_type) && !p.is_select && p.field_path !== 'status_id';

/** The columns this kind of value can be worked out from. */
function valueParams(params: MetaParam[], agg: PivotAgg): MetaParam[] {
  if (agg === 'show') return params;
  if (agg === 'min' || agg === 'max') return params.filter((p) => isNumber(p) || ['date', 'datetime', 'time'].includes(p.data_type));
  return params.filter(isNumber);
}

const layoutKey = (metaId: number) => `grid_pivot_${metaId}`;

/** A layout without columns the grid no longer has. */
function fit(saved: Partial<Layout> | null, params: MetaParam[]): Layout | null {
  const has = (picked: unknown): picked is string => typeof picked === 'string' && params.some((p) => p.field_path === picked.split(':')[0]);
  if (!saved || !Array.isArray(saved.rows) || !Array.isArray(saved.cols)) return null;
  const agg = AGGS.find((a) => a === saved.agg) ?? 'count';
  const value = valueParams(params, agg).some((p) => p.field_path === saved.value) ? saved.value! : '';
  return { rows: saved.rows.filter(has), cols: saved.cols.filter(has), agg: value ? agg : 'count', value };
}

/** What this browser kept, if anything. */
function readKept(metaId: number, params: MetaParam[]): Shown | null {
  try {
    const saved = JSON.parse(localStorage.getItem(layoutKey(metaId)) ?? 'null') as (Partial<Layout> & Partial<Shown>) | null;
    const layout = fit(saved, params);
    return layout && { layout, version: saved?.version ?? null, changed: !!saved?.changed };
  } catch {
    // Unreadable or refused: start afresh.
    return null;
  }
}

/** With nothing picked yet: how many records each choice has. */
function firstLayout(params: MetaParam[]): Layout {
  const first = params.find((p) => p.is_select || p.field_path === 'status_id' || Array.isArray(p.json_config?.options)) ?? params[0];
  return { rows: first ? [first.field_path] : [], cols: [], agg: 'count', value: '' };
}

/** How many cells each heading spans at this level, and 0 where the one before it reaches over: same parents, same value. */
function spans(keys: unknown[][], level: number): number[] {
  const same = (a: unknown[], b: unknown[]) => a.slice(0, level + 1).every((v, i) => v === b[i]);
  const out: number[] = keys.map(() => 0);
  let start = 0;
  keys.forEach((key, i) => {
    if (i > 0 && !same(keys[start], key)) start = i;
    out[start]++;
  });
  return out;
}

/**
 * A grid's records as a pivot table: the person picks which columns go down the rows and across the
 * top, and what a cell shows (a count, a total, or the value itself). The server groups every record
 * the grid's search and filters leave. The layout is kept per grid in this browser, and under a
 * name on the server when saved as a version (PivotVersions).
 */
export function PivotView({
  metaId,
  columns,
  statuses,
  query,
  reload,
  label,
  className,
  start,
  onLayout,
}: {
  metaId: number;
  columns: MetaParam[];
  statuses: Map<number, WfmStatus>;
  query: Pick<ListQuery, 'search' | 'filter' | 'scope'>;
  /** Changes when the records did. */
  reload: number;
  label: string;
  /** On the scrolling table. */
  className?: string;
  /** The layout of the person's view it opens in, instead of what this browser kept; that stays as it was. */
  start?: Layout | null;
  /** Hears the layout on screen. */
  onLayout?: (layout: Layout) => void;
}) {
  const params = useMemo(() => pivotParams(columns), [columns]);
  const [inView] = useState(!!start);
  const [view, setView] = useState<Shown & { kept: boolean }>(() => {
    const own = fit(start ?? null, params);
    if (own) return { layout: own, version: null, changed: true, kept: true };
    const kept = readKept(metaId, params);
    return { ...(kept ?? { layout: firstLayout(params), version: null, changed: false }), kept: !!kept };
  });
  const { layout } = view;
  useEffect(() => onLayout?.(layout), [layout]);
  const keep = (next: Shown) => {
    setView({ ...next, kept: true });
    if (inView) return;
    try {
      localStorage.setItem(layoutKey(metaId), JSON.stringify({ ...next.layout, version: next.version, changed: next.changed }));
    } catch {
      // Private windows may refuse; the layout lasts until the page reloads.
    }
  };
  const change = (next: Partial<Layout>) => keep({ ...view, layout: { ...layout, ...next }, changed: true });
  const pick = (v: PivotVersion | undefined) => keep(v ? { layout: fit(v.layout, params) ?? layout, version: v.id, changed: false } : { ...view, version: null });

  // null: on their way.
  const [versions, setVersions] = useState<PivotVersion[] | null>(null);
  const [canDefault, setCanDefault] = useState(false);
  const [versionsError, setVersionsError] = useState(false);
  useEffect(() => {
    let live = true;
    dataApi.pivotVersions(metaId).then(
      (r) => {
        if (!live) return;
        setVersions(r.versions);
        setCanDefault(r.can_default);
        // Someone may have changed the picked version since; a person with no layout yet starts with the default one.
        setView((now) => {
          const v = r.versions.find((x) => (now.kept ? x.id === now.version : x.is_default));
          if (!v) return { ...now, version: null };
          return now.changed ? now : { ...now, layout: fit(v.layout, params) ?? now.layout, version: v.id };
        });
      },
      () => {
        if (!live) return;
        setVersions([]);
        setVersionsError(true);
      },
    );
    return () => {
      live = false;
    };
  }, [metaId]);
  // With nothing kept, which layout to ask for shows once the versions are here.
  const ready = view.kept || versions !== null;

  // The answer with the layout it is for, so the table never draws one with the other's headings.
  const [shown, setShown] = useState<{ layout: Layout; result: PivotResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const asked = JSON.stringify([layout, query]);
  useEffect(() => {
    if (!ready) return;
    let live = true;
    setLoading(true);
    dataApi
      .pivot(metaId, layout, query)
      .then(
        (result) => {
          if (!live) return;
          setShown({ layout, result });
          setError(null);
        },
        (err) => live && setError(err instanceof ApiError ? err.message : t('Records could not be loaded.')),
      )
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
    // layout and query are compared by value.
  }, [metaId, asked, reload, ready]);

  const paramOf = (picked: string) => params.find((p) => p.field_path === picked.split(':')[0]);
  const pickedName = (picked: string) => {
    const p = paramOf(picked);
    const period = picked.split(':')[1];
    return `${p ? nameOf(p) : picked}${period ? ` (${periodLabel(period).toLowerCase()})` : ''}`;
  };
  const taken = [...layout.rows, ...layout.cols];
  const choices: ComboOption[] = params
    .flatMap((p) => {
      const periods = p.data_type === 'date' ? ['', ':month', ':quarter', ':year'] : p.data_type === 'datetime' ? [':day', ':month', ':quarter', ':year'] : [''];
      return periods.map((s) => p.field_path + s);
    })
    .filter((id) => !taken.includes(id))
    .map((id) => ({ id, label: pickedName(id) }));

  const values = valueParams(params, layout.agg);
  const pickAgg = (agg: PivotAgg) => {
    const fits = valueParams(params, agg);
    change({ agg, value: agg === 'count' ? '' : fits.some((p) => p.field_path === layout.value) ? layout.value : (fits[0]?.field_path ?? '') });
  };

  return (
    <>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 pb-3">
        <Fields label={t('Rows')} picked={layout.rows} max={MAX.rows} choices={choices} nameOf={pickedName} onChange={(rows) => change({ rows })} />
        <Button
          size="sm"
          color="tertiary"
          iconLeading={SwitchHorizontal01}
          aria-label={t('Swap rows and columns')}
          isDisabled={!taken.length || layout.rows.length > MAX.cols}
          onPress={() => change({ rows: layout.cols, cols: layout.rows })}
          className="mt-5"
        />
        <Fields label={t('Columns')} picked={layout.cols} max={MAX.cols} choices={choices} nameOf={pickedName} onChange={(cols) => change({ cols })} />
        <div role="group" aria-label={t('Value')}>
          <p className="mb-1 text-xs font-medium text-tertiary">{t('Value')}</p>
          <div className="flex flex-wrap gap-2">
            <div className="w-48">
              <ComboField
                size="sm"
                aria-label={t('What to show')}
                items={AGGS.filter((a) => a === 'count' || valueParams(params, a).length > 0).map((a) => ({ id: a, label: aggLabel(a) }))}
                value={layout.agg}
                onChange={(agg) => agg && pickAgg(agg as PivotAgg)}
              />
            </div>
            {layout.agg !== 'count' && (
              <div className="w-48">
                <ComboField
                  size="sm"
                  aria-label={t('Value column')}
                  items={values.map((p) => ({ id: p.field_path, label: nameOf(p) }))}
                  value={layout.value}
                  onChange={(value) => value && change({ value })}
                />
              </div>
            )}
          </div>
        </div>
        {versions && !versionsError && !inView && (
          <PivotVersions
            metaId={metaId}
            versions={versions}
            canDefault={canDefault}
            picked={versions.find((v) => v.id === view.version)}
            changed={view.changed}
            layout={layout}
            onPick={pick}
            onSaved={(saved) => {
              // Only one opens first, so making this one the default takes it from another.
              setVersions(
                [...versions.filter((v) => v.id !== saved.id).map((v) => (saved.is_default ? { ...v, is_default: false } : v)), saved].sort((a, b) => a.name.localeCompare(b.name)),
              );
              // Renaming or sharing leaves unsaved changes to the layout as they are.
              keep({ layout, version: saved.id, changed: JSON.stringify(fit(saved.layout, params)) !== JSON.stringify(layout) });
            }}
            onDeleted={(id) => {
              setVersions(versions.filter((v) => v.id !== id));
              keep({ ...view, version: null });
            }}
          />
        )}
      </div>
      {versionsError && <p className="pb-3 text-sm text-tertiary">{t('Saved versions could not be loaded.')}</p>}

      {error ? (
        <Alert>{error}</Alert>
      ) : !shown ? (
        <SkeletonTable rows={6} />
      ) : shown.result.missing_filters.length ? (
        <p className="py-10 text-center text-sm text-tertiary">{t('{fields} needed before records show.', { fields: shown.result.missing_filters.join(', ') })}</p>
      ) : (
        <>
          <div aria-busy={loading} className={cx('grid-scroll overflow-auto rounded-xl bg-primary shadow-md', className)}>
            <PivotTable {...shown} label={label} paramOf={paramOf} pickedName={pickedName} statuses={statuses} />
          </div>
          {shown.result.truncated && <p className="pt-2 text-sm text-tertiary">{t('Only the first {n} rows are shown. The totals cover every record.', { n: shown.result.rows.length })}</p>}
        </>
      )}
    </>
  );
}

/** One side's fields as removable chips, in order (outer first), with a box to add another. */
function Fields({ label, picked, max, choices, nameOf, onChange }: { label: string; picked: string[]; max: number; choices: ComboOption[]; nameOf: (id: string) => string; onChange: (picked: string[]) => void }) {
  const group = useRef<HTMLDivElement>(null);
  return (
    <div role="group" aria-label={label} ref={group}>
      <p className="mb-1 text-xs font-medium text-tertiary">{label}</p>
      <div className="flex flex-wrap items-center gap-2">
        {picked.map((id) => (
          <span key={id} className="inline-flex h-9 items-center gap-1 rounded-lg bg-secondary pr-1 pl-2.5 text-sm font-medium text-secondary ring-1 ring-primary ring-inset">
            {nameOf(id)}
            <AriaButton
              aria-label={t('Remove {name}', { name: nameOf(id) })}
              onPress={() => {
                onChange(picked.filter((p) => p !== id));
                // The button goes with its chip: keep the keyboard in this group.
                requestAnimationFrame(() => group.current?.querySelector<HTMLElement>('input, button')?.focus());
              }}
              className="flex size-6 items-center justify-center rounded-md text-fg-quaternary outline-focus-ring hover:bg-primary_hover hover:text-fg-quaternary_hover focus-visible:outline-2"
            >
              <XClose className="size-3.5" aria-hidden="true" />
            </AriaButton>
          </span>
        ))}
        {picked.length < max && choices.length > 0 && (
          <div className="w-44">
            {/* A new box after each pick, so it is empty again. */}
            <ComboField key={picked.join()} size="sm" aria-label={t('Add to {name}', { name: label })} placeholder={t('Add a column…')} items={choices} value="" onChange={(id) => id && onChange([...picked, id])} />
          </div>
        )}
      </div>
    </div>
  );
}

function PivotTable({
  layout,
  result,
  label,
  paramOf,
  pickedName,
  statuses,
}: {
  layout: Layout;
  result: PivotResult;
  label: string;
  paramOf: (picked: string) => MetaParam | undefined;
  pickedName: (picked: string) => string;
  statuses: Map<number, WfmStatus>;
}) {
  const { rows, cols, agg } = layout;
  const cells = useMemo(() => new Map(result.cells.map(([r, c, value, different]) => [`${r}:${c}`, { value, different }])), [result]);
  const rowSpans = useMemo(() => rows.map((_, level) => spans(result.rows.map((r) => r.key), level)), [rows, result]);
  const colSpans = useMemo(() => cols.map((_, level) => spans(result.cols.map((c) => c.key), level)), [cols, result]);

  const valueParam = paramOf(layout.value);
  const valueName = agg === 'count' ? aggLabel(agg) : agg === 'show' ? (valueParam ? nameOf(valueParam) : '') : `${aggLabel(agg)}: ${valueParam ? nameOf(valueParam) : ''}`;
  // Text and dates sit left as in the grid; numbers right.
  const numeric = agg !== 'show' || (!!valueParam && isNumber(valueParam));
  // A total of values shown as they are says nothing, unless it is all there is to show.
  const rowTotals = agg !== 'show' || !cols.length;
  const colTotals = agg !== 'show' || !rows.length;

  /** A value the way its column shows it: a lookup by its record's name, a status as its badge. */
  const plain = (param: MetaParam | undefined, value: unknown): ReactNode => {
    // A record without a status says so, as in the grid.
    if (param?.field_path === 'status_id' && statuses.size) return <StatusBadge status={statuses.get(Number(value))} />;
    if (value === null || value === undefined || value === '') return null;
    if (!param) return String(value);
    const name = result.labels[param.field_path]?.[String(value)];
    // A lookup's value without a record is the value itself.
    return param.is_select ? (name ?? String(value)) : <Cell param={param} value={value} />;
  };
  const heading = (picked: string, value: unknown) =>
    (picked.includes(':') ? (value as string | null) : plain(paramOf(picked), value)) ?? <span className="text-quaternary">{t('(empty)')}</span>;
  const cell = (value: unknown, different = 1): ReactNode => {
    if (agg === 'count' || agg === 'sum' || agg === 'avg') return value === null ? null : formatNumber(value);
    return (
      <>
        {plain(valueParam, value)}
        {different > 1 && (
          <span className="ml-1 text-xs text-tertiary" title={t('{n} different values', { n: different })}>
            +{different - 1}
          </span>
        )}
      </>
    );
  };

  if (result.rows.length + result.cols.length === 0 && taken(layout)) {
    return <p className="px-6 py-10 text-center text-sm font-semibold text-primary">{t('No matches')}</p>;
  }

  const side = numeric ? 'text-right' : 'text-left';
  const th = 'border-r border-b border-secondary px-3 py-2 font-medium whitespace-nowrap last:border-r-0';
  const td = cx('border-r border-b border-secondary px-3 py-2 whitespace-nowrap text-primary last:border-r-0', side);
  const total = 'bg-secondary font-semibold text-primary';
  const headRows = Math.max(1, cols.length);

  return (
    <table aria-label={label} className="w-max min-w-full border-separate border-spacing-0 text-sm tabular-nums">
      <thead className="sticky top-0 z-1 text-xs text-tertiary [&_th]:bg-tertiary">
        {Array.from({ length: headRows }, (_, level) => (
          <tr key={level}>
            {level === 0 &&
              (rows.length ? (
                rows.map((r) => (
                  <th key={r} scope="col" rowSpan={headRows} className={cx(th, 'text-left align-bottom')}>
                    {pickedName(r)}
                  </th>
                ))
              ) : (
                <td rowSpan={headRows} className={cx(th, 'bg-tertiary')} />
              ))}
            {cols.length > 0 &&
              result.cols.map((c, i) =>
                colSpans[level][i] ? (
                  <th key={i} scope={level < cols.length - 1 ? 'colgroup' : 'col'} colSpan={colSpans[level][i]} className={cx(th, level < cols.length - 1 ? 'text-left' : side)}>
                    {heading(cols[level], c.key[level])}
                  </th>
                ) : null,
              )}
            {level === 0 && rowTotals && (
              <th scope="col" rowSpan={headRows} className={cx(th, side, 'align-bottom')}>
                {cols.length ? t('Total') : valueName}
              </th>
            )}
          </tr>
        ))}
      </thead>
      <tbody>
        {result.rows.map((r, i) => (
          <tr key={i} className="hover:bg-primary_hover">
            {rows.map((picked, level) =>
              rowSpans[level][i] ? (
                <th key={picked} scope={level < rows.length - 1 ? 'rowgroup' : 'row'} rowSpan={rowSpans[level][i]} className={cx(th, 'bg-primary text-left align-top text-secondary')}>
                  {heading(picked, r.key[level])}
                </th>
              ) : null,
            )}
            {result.cols.map((_, c) => {
              const at = cells.get(`${i}:${c}`);
              return (
                <td key={c} className={td}>
                  {at && cell(at.value, at.different)}
                </td>
              );
            })}
            {rowTotals && <td className={cx(td, cols.length > 0 && total)}>{cell(r.value, r.different)}</td>}
          </tr>
        ))}
      </tbody>
      {colTotals && (
        <tfoot className="sticky bottom-0">
          <tr>
            <th scope="row" colSpan={Math.max(1, rows.length)} className={cx(th, total, 'text-left')}>
              {rows.length ? t('Total') : valueName}
            </th>
            {result.cols.map((c, i) => (
              <td key={i} className={cx(td, total)}>
                {cell(c.value, c.different)}
              </td>
            ))}
            {rowTotals && <td className={cx(td, total)}>{cell(result.total)}</td>}
          </tr>
        </tfoot>
      )}
    </table>
  );
}

const taken = (layout: Layout) => layout.rows.length + layout.cols.length > 0;
