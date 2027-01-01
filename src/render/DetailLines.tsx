import { RichEditor } from '../components/RichEditor';
import { isRichText } from '../lib/richText';
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { pageApi, type GridWidgetView } from '../lib/pageApi';
import { GridWidgetRows, useWidgetValues } from './GridWidgetRows';
import '../styles/lines-flat.css';
import { DrawingInputsContext, useDrawingFrame, type DrawingInputs } from './DrawingView';
import { WidgetBlock } from './WidgetView';
import { Modal } from '../components/Modal';
import { Dropdown } from '@/components/base/dropdown/dropdown';
import { ChevronDown, ChevronRight, Edit01, Grid01, Plus, Trash01 } from '@untitledui/icons';
import type { DataRow } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import { ComboField } from '../components/ComboField';
import { LookupCriteriaScope, useLookupCriteria } from './lookupCriteria';
import { DatePicker } from '../components/DatePicker';
import { TimePicker } from '../components/TimePicker';
import { LineMapField } from './MapField';
import { limitsOf } from './dateLimits';
import { Alert, IconAction } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { PaginationCardMinimal } from '@/components/application/pagination/pagination';
import { DecimalInput } from '@/components/DecimalInput';
import { Toggle } from '@/components/base/toggle/toggle';
import { Checkbox } from '@/components/base/checkbox/checkbox';
import { Cell, formatNumber } from './Cell';
import { formulaOf } from './formula';
import type { CriteriaVars } from './criteria';
import { filled, isHidden, isLocked, isNeeded, rulesOf, RuleVars } from './fieldRules';
import { isConnector, TagPicker } from './ConnectorField';
import { filledFrom, isMultiselect, isOneToOne, lookupFields, optionsOf, pickedRow, primaryKey, rowLabel, title, visibleParams, type DetailNode } from './definitions';
import { startValues, toPayload, type Values } from './formValues';
import { LookupDialog, LookupField } from './LookupField';
import { cx } from '@/utils/cx';
import { t } from '@/i18n';
import { EmptyArt } from '../components/EmptyArt';
import { HelpTip } from '../components/HelpTip';
import { FORM_ROW, lineColumnWidth } from './fieldWidth';
import { ColumnResizer, lineWidthsKey, readColumnWidths, saveColumnWidths } from './columnWidths';

/** A line's fields; only a form's own record can have connections. */
const lineFields = (params: MetaParam[]) => visibleParams(params).filter((p) => !isConnector(p) && !p.is_managed);

/** Where a line keeps its own lines, by sub-detail field. A symbol, so it never mixes with field values. */
export const SUBLINES: unique symbol = Symbol('sublines');

/** One line being edited. _key keeps React rows stable; _id is the saved line's primary key. */
export type Line = Record<string, string | boolean> & { _key: string; _id?: string; [SUBLINES]?: Record<string, Line[]> };

/**
 * A line's amount from the detail's json_config.amount: one column as it is (e.g. quantity),
 * or two multiplied (quantity × unit price). Null when the detail has no amount.
 */
export function lineAmount(detail: MetaParam, line: Line): number | null {
  const amount = detail.json_config?.amount;
  if (!Array.isArray(amount) || amount.length < 1 || amount.length > 2) return null;
  const n = amount.reduce((product: number, column) => product * Number(line[String(column)]), 1);
  return Number.isFinite(n) ? n : 0;
}

let lineSeq = 0;

/** A new, empty line of this detail; its own details start with no lines, and a one-to-one with its one blank record. */
export function blankLine(node: DetailNode): Line {
  return {
    ...startValues(lineFields(node.def.params), null),
    _key: `new-${++lineSeq}`,
    [SUBLINES]: Object.fromEntries(node.children.map((c) => [c.detail.field_path, isOneToOne(c.detail) ? [blankLine(c)] : []])),
  };
}

/** The lines with these values added: into the lines still as they were added, then as new ones. */
export function putLines(node: DetailNode, lines: Line[], values: Values[]): Line[] {
  const empty = blankLine(node);
  const rest = [...values];
  const kept = lines.map((l) => (rest.length && !l._id && Object.keys(empty).every((k) => k === '_key' || l[k] === empty[k]) ? ({ ...l, ...rest.shift() } as Line) : l));
  return [...kept, ...rest.map((v) => ({ ...blankLine(node), ...v }) as Line)];
}

/** Values for lines not saved yet (e.g. a consolidate's merged lines): new lines, defaults under the values. */
export function newLines(node: DetailNode, rows: DataRow[]): Line[] {
  return rows.map((r) => {
    const blank = blankLine(node);
    return { ...blank, ...startValues(lineFields(node.def.params), null, r), _key: blank._key, [SUBLINES]: blank[SUBLINES] } as Line;
  });
}

/**
 * Saved lines (as the API sends them, each with its own lines under their fields) as editable
 * lines. A one-to-one arrives as one object or null, and is always one line: its record, or a
 * blank one to fill in.
 */
export function startLines(node: DetailNode, rows: unknown): Line[] {
  if (isOneToOne(node.detail)) return rows && typeof rows === 'object' && !Array.isArray(rows) ? toLines(node, [rows as DataRow]) : [blankLine(node)];
  return Array.isArray(rows) ? toLines(node, rows as DataRow[]) : [];
}

function toLines(node: DetailNode, rows: DataRow[]): Line[] {
  const key = primaryKey(node.def.params);
  return rows.map((r) => ({
    ...startValues(lineFields(node.def.params), r),
    _key: `${node.detail.field_path}-${r[key]}`,
    _id: String(r[key]),
    [SUBLINES]: Object.fromEntries(node.children.map((c) => [c.detail.field_path, startLines(c, r[c.detail.field_path])])),
  }));
}

/** What the API takes for a detail: its lines, or for a one-to-one its one record. */
export function detailPayload(node: DetailNode, lines: Line[], above: CriteriaVars): DataRow[] | DataRow | null {
  const out = linesPayload(node, lines, above);
  return isOneToOne(node.detail) ? (out[0] ?? null) : out;
}

/**
 * Lines as the API expects them: kept lines with their id, each with its own lines under
 * their fields, and the fields those lines add up into (total_field) filled with the sum.
 * Lines its criteria hide are left out, so the saved ones stay (above: what the criteria can use).
 */
export function linesPayload(node: DetailNode, lines: Line[], above: CriteriaVars): DataRow[] {
  const fields = lineFields(node.def.params);
  const key = primaryKey(node.def.params);
  return lines.map((l) => {
    const out: DataRow = { ...(l._id ? { [key]: Number(l._id) } : {}), ...toPayload(fields, l) };
    const vars = { ...above, ...l, ...l[SUBLINES] };
    for (const c of node.children) {
      if (isHidden(c.detail, vars)) continue;
      const sub = l[SUBLINES]?.[c.detail.field_path] ?? [];
      out[c.detail.field_path] = detailPayload(c, sub, vars);
      const total = c.detail.json_config?.total_field;
      if (typeof total === 'string' && Array.isArray(c.detail.json_config?.amount) && !isOneToOne(c.detail)) {
        out[total] = Math.round(sub.reduce((s, x) => s + (lineAmount(c.detail, x) ?? 0), 0) * 100) / 100;
      }
    }
    return out;
  });
}

/** Typed-in numbers (not lookups, whose ids are integers too) sit right-aligned. */
const numeric = (f: MetaParam) => (f.data_type === 'integer' || f.data_type === 'decimal') && !f.is_select && !Array.isArray(f.json_config?.options);
const choice = (f: MetaParam) => (f.is_select && !!f.ref_meta_id) || Array.isArray(f.json_config?.options);

/** Column widths, so names and prices aren't cut off. */
const lineTypeWidth = (f: MetaParam) => (choice(f) ? 'w-56' : f.data_type === 'datetime' ? 'w-60' : f.data_type === 'date' ? 'w-44' : f.data_type === 'time' ? 'w-36' : f.data_type === 'map' ? 'w-64' : f.data_type === 'decimal' ? 'w-36' : numeric(f) ? 'w-24' : 'w-40');

/**
 * A line column's width: its Width setting, else what its type needs. The same on the header
 * and the cells of a fixed-layout table, so the columns stay put whether there are lines or not.
 */
export const lineCellWidth = (f: MetaParam) => lineColumnWidth(f) || lineTypeWidth(f);

/**
 * The width a lines table shows (--view-width on its scroll box), measured again as it resizes:
 * the empty message keeps to it, pinned left, so it stays centred in view when the table is wider
 * than its box, as the datagrid's does (GridView useFrozenOffsets).
 */
function useViewWidth() {
  const observer = useRef<ResizeObserver | null>(null);
  // A callback ref: the box comes and goes (the table shows only when the lines aren't shown as widgets).
  return useCallback((box: HTMLDivElement | null) => {
    observer.current?.disconnect();
    observer.current = null;
    if (!box) return;
    const fit = () => box.style.setProperty('--view-width', `${box.clientWidth}px`);
    fit();
    observer.current = new ResizeObserver(fit);
    observer.current.observe(box);
  }, []);
}

const LINE_PAGE_SIZES = [10, 25, 50, 100];

/**
 * Lines shown a page at a time once there are more than the smallest page holds. All of them stay
 * in the form (totals, scripts, saving); only the page is drawn. The page size is kept per line
 * form in this browser. bad: the first line with an error, whose page opens.
 */
function useLinePages(lines: Line[], lineFormId: number, bad = -1) {
  const storageKey = `line_page_size_${lineFormId}`;
  const [size, setSize] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(storageKey));
      return LINE_PAGE_SIZES.includes(saved) ? saved : LINE_PAGE_SIZES[0];
    } catch {
      return LINE_PAGE_SIZES[0];
    }
  });
  const [wanted, setPage] = useState(1);
  const pages = Math.max(1, Math.ceil(lines.length / size));
  const page = Math.min(wanted, pages);
  const from = (page - 1) * size;
  /** Opens the page the line at this index is on. */
  const showLine = (index: number) => setPage(Math.floor(index / size) + 1);
  useEffect(() => {
    if (bad >= 0) showLine(bad);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when a save finds errors, not as each one is fixed
  }, [bad >= 0]);

  const bar = lines.length > LINE_PAGE_SIZES[0] && (
    <PaginationCardMinimal
      className="border-t-0 px-0 pt-2 pb-0 md:px-0"
      page={page}
      total={pages}
      pageSize={size}
      pageSizes={LINE_PAGE_SIZES}
      records={lines.length}
      onPageChange={(p) => setPage(Math.max(1, p))}
      onPageSizeChange={(n) => {
        setSize(n);
        setPage(Math.floor(from / n) + 1);
        try {
          localStorage.setItem(storageKey, String(n));
        } catch {
          // Storage can be blocked; the size still holds for this visit.
        }
      }}
    />
  );
  return { from, shown: lines.slice(from, from + size), showLine, bar };
}

/**
 * A detail as an editable table: one row per line, one column per visible param of the line
 * form. When the line form has details of its own, each row opens to show its lines in
 * tables below it, and a line field they add up into (their total_field) is worked out, not
 * typed. Errors arrive keyed like "lines.2.deliveries.0.quantity", as the API sends them;
 * prefix is the part above this table ("lines.2.").
 */
export function DetailLines({
  node,
  lines,
  errors,
  prefix = '',
  isDisabled,
  onChange,
}: SectionProps) {
  const { detail, def, children } = node;
  const above = useContext(RuleVars);
  // The column pointing back at the record above is filled in by the server; one its criteria hide on every line goes.
  const columns = lineFields(def.params).filter(
    (p) => p.field_path !== detail.json_config?.foreign_key && !(rulesOf(p).length && lines.length && lines.every((l) => isHidden(p, { ...above, ...l, ...l[SUBLINES] }))),
  );
  // A one-column amount (e.g. quantity) is already a column; only a product gets its own.
  const amount = detail.json_config?.amount;
  const hasAmount = Array.isArray(amount) && amount.length === 2;
  const hasTotal = Array.isArray(amount) && amount.length > 0;
  const total = lines.reduce((sum, l) => sum + (lineAmount(detail, l) ?? 0), 0);
  const name = detail.label_name || title(def.meta);
  const listError = errors[`${prefix}${detail.field_path}`]?.[0];
  const errorsAt = `${prefix}${detail.field_path}.`;
  const badLines = Object.keys(errors).flatMap((k) => (k.startsWith(errorsAt) ? [parseInt(k.slice(errorsAt.length), 10)] : [])).filter((i) => i < lines.length);
  const { from, shown, showLine, bar } = useLinePages(lines, def.meta.id, badLines.length ? Math.min(...badLines) : -1);
  const [open, setOpen] = useState<Set<string>>(() => new Set());
  const viewRef = useViewWidth();
  // Column widths this person dragged on these lines (by line form), in this browser; they win over the builder's.
  const widthsKey = lineWidthsKey(def.meta.id);
  const [dragged, setDragged] = useState(() => readColumnWidths(widthsKey));
  // Lines ticked (by _key): Remove above takes them away.
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const tickedAt = lines.flatMap((l, j) => (ticked.has(l._key) ? [j] : []));
  const tick = (key: string, on: boolean) =>
    setTicked((cur) => {
      const next = new Set(cur);
      if (on) next.add(key);
      else next.delete(key);
      return next;
    });

  // Widget views of the line form (Widget views on it, as a grid's): each line drawn as the widget.
  const [widgetViews, setWidgetViews] = useState<GridWidgetView[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    pageApi.widgetViews(def.meta.id).then((v) => live && setWidgetViews(v), () => live && setWidgetViews([]));
    return () => {
      live = false;
    };
  }, [def.meta.id]);
  // A line form has at most one: with it, the lines always show as it (no switch).
  const widgetView = widgetViews[0] ?? null;
  // Edit on a card (or opening it): the card in a modal, its input shapes typed into.
  const [editing, setEditing] = useState<string | null>(null);

  // Lookup columns: one Fill button (a menu to choose the column when there are several) picks several records at once, a line each.
  const lookups = columns.filter((c) => c.is_select && c.ref_meta_id && !formulaOf(c));
  /** The picked records go into the lines where that column is still empty, then new lines after. */
  const fillFrom = (f: MetaParam, rows: DataRow[]) => {
    const values = rows.map((r) => ({ [f.field_path]: String(r[lookupFields(f).value] ?? ''), ...filledFrom(f, r) }));
    let next = 0;
    const kept = lines.map((l) => (next < values.length && (l[f.field_path] ?? '') === '' ? ({ ...l, ...values[next++] } as Line) : l));
    const added = values.slice(next).map((v) => ({ ...blankLine(node), ...v }) as Line);
    onChange([...kept, ...added]);
    if (added.length) showLine(kept.length);
  };

  // json_config.fill_from: Fill picks another meta's records instead, each mapped onto a line.
  const source = fillSource(detail);
  const fillFromSource = (rows: DataRow[]) => {
    const targets = lineFields(def.params).filter((p) => source!.map[p.field_path]);
    const next = putLines(node, lines, rows.map((r) => startValues(targets, Object.fromEntries(targets.map((p) => [p.field_path, r[source!.map[p.field_path]]])))));
    onChange(next);
    if (next.length > lines.length) showLine(lines.length);
  };

  // Line fields their own lines add up into: total_field -> the sub-detail.
  const subTotals = new Map(
    children.flatMap((c) => {
      const field = c.detail.json_config?.total_field;
      return typeof field === 'string' && Array.isArray(c.detail.json_config?.amount) ? [[field, c] as const] : [];
    }),
  );
  const span = columns.length + (hasAmount ? 1 : 0) + (children.length ? 1 : 0) + 2;
  // Line numbers only when the detail asks for them (json_config.row_numbers, as on a datagrid).
  const rowNumbers = detail.json_config?.row_numbers === true;

  const update = (i: number, values: Partial<Line>) => onChange(lines.map((l, j) => (j === i ? ({ ...l, ...values } as Line) : l)));
  const updateSub = (i: number, field: string, next: Line[]) =>
    onChange(lines.map((l, j) => (j === i ? { ...l, [SUBLINES]: { ...(l[SUBLINES] ?? {}), [field]: next } } : l)));
  const toggle = (key: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <section aria-label={name} className={FORM_ROW}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-primary">
          {name}
          <HelpTip text={detail.description} />
        </h3>
        <div className="flex items-center gap-4">
          {tickedAt.length > 0 && !isDisabled && (
            <Button
              size="sm"
              color="link-destructive"
              iconLeading={Trash01}
              onPress={() => {
                onChange(lines.filter((l) => !ticked.has(l._key)));
                setTicked(new Set());
              }}
            >
              {t('Remove {n}', { n: tickedAt.length })}
            </Button>
          )}
          {!isDisabled && (source ? <SourceFillButton source={source} onFill={fillFromSource} /> : lookups.length > 0 && <FillButton params={lookups} onFill={fillFrom} />)}
          {!isDisabled && <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => {
              onChange([...lines, blankLine(node)]);
              showLine(lines.length);
            }}
          >
            {t('Add line')}
          </Button>}
        </div>
      </div>

      {widgetView ? (
        // Opening a line (double-click or Enter) goes back to the table to change it.
        <div className="rounded-xl bg-primary ring-1 ring-secondary">
          <GridWidgetRows
            view={widgetView}
            rows={shown as unknown as DataRow[]}
            params={def.params}
            rowKey="_key"
            selected={picked}
            // A click picks (ticks) that card only; with Ctrl/⌘ it's added to or taken from the ticked ones.
            onSelect={(row, add) => {
              const key = String(row._key);
              setPicked(key);
              if (add) tick(key, !ticked.has(key));
              else setTicked(new Set([key]));
            }}
            isPicked={(row) => ticked.has(String(row._key))}
            onOpen={(row) => setEditing(String(row._key))}
            // The fields are typed in on the card itself; Edit opens the same card larger.
            inputsFor={(_row, n) => lineInputs(widgetView, def.params, shown[n], { ...above, ...shown[n] }, isDisabled, (values) => update(from + n, values))}
            corners={(row, n) => ({
              left: <Checkbox aria-label={t('Tick line {line}', { line: from + n + 1 })} isSelected={ticked.has(String(row._key))} onChange={(on) => tick(String(row._key), on)} />,
              right: (
                <>
                  <IconAction
                    icon={Edit01}
                    label={t('Edit line {line}', { line: from + n + 1 })}
                    onPress={() => setEditing(String(row._key))}
                  />
                  {!isDisabled && <IconAction icon={Trash01} danger label={t('Remove line {line}', { line: from + n + 1 })} onPress={() => onChange(lines.filter((_, j) => j !== from + n))} />}
                </>
              ),
            })}
            onMenu={() => {}}
            label={name}
            empty={<p className="px-4 py-8 text-center text-sm text-tertiary">{t('No lines yet. Add the first one.')}</p>}
          />
        </div>
      ) : (
      <div ref={viewRef} className="overflow-x-auto rounded-xl bg-primary ring-1 ring-secondary">
        <table className="lines-flat w-full min-w-[44rem] table-fixed text-sm">
          <thead className="bg-secondary text-left text-xs font-medium text-tertiary">
            <tr>
              <th className={cx('py-2 pl-3 font-medium', rowNumbers ? 'w-14' : 'w-10')}>
                <span className="flex items-center gap-2">
                  {lines.length > 0 && (
                    <Checkbox
                      aria-label={t('Tick all lines')}
                      // The lines on this page only: Remove shouldn't take away lines nobody sees.
                      isSelected={shown.every((l) => ticked.has(l._key))}
                      isIndeterminate={shown.some((l) => ticked.has(l._key)) && !shown.every((l) => ticked.has(l._key))}
                      onChange={(on) => shown.forEach((l) => tick(l._key, on))}
                    />
                  )}
                  {rowNumbers && '#'}
                </span>
              </th>
              {columns.map((c) => (
                <th
                  key={c.field_path}
                  title={t('Drag to resize, double-click to reset')}
                  style={dragged[c.field_path] ? { width: dragged[c.field_path] } : undefined}
                  className={cx('relative px-2 py-2 font-medium', lineCellWidth(c), (numeric(c) || subTotals.has(c.field_path)) && 'text-right')}
                >
                  {c.label_name || c.param_name}
                  {c.is_required && !subTotals.has(c.field_path) && <span className="text-brand-tertiary"> *</span>}
                  <HelpTip text={c.description} />
                  <ColumnResizer
                    onResize={(w) => setDragged((d) => ({ ...d, [c.field_path]: w }))}
                    onDone={(w) => saveColumnWidths(widthsKey, { ...dragged, [c.field_path]: w })}
                    onReset={() => {
                      const { [c.field_path]: _, ...rest } = dragged;
                      setDragged(rest);
                      saveColumnWidths(widthsKey, rest);
                    }}
                  />
                </th>
              ))}
              {hasAmount && <th className="w-36 px-2 py-2 text-right font-medium">{t('Amount')}</th>}
              {children.length > 0 && <th className="w-48 px-2 py-2 font-medium">{children.map((c) => c.detail.label_name || title(c.def.meta)).join(', ')}</th>}
              <th className="w-10" aria-label={t('Remove')} />
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary">
            {shown.map((line, n) => {
              const i = from + n;
              const at = `${prefix}${detail.field_path}.${i}.`;
              const sub = line[SUBLINES] ?? {};
              const vars = { ...above, ...line, ...sub };
              const inside = children.filter((c) => !isHidden(c.detail, vars));
              const count = inside.reduce((n, c) => n + (isOneToOne(c.detail) ? 0 : (sub[c.detail.field_path]?.length ?? 0)), 0);
              // A row whose own lines have errors stays open, so they can be seen.
              const subErrors = inside.some((c) => Object.keys(errors).some((k) => k.startsWith(`${at}${c.detail.field_path}`)));
              const expanded = open.has(line._key) || subErrors;
              return (
                <RuleVars.Provider key={line._key} value={vars}>
                  <tr className={cx('align-top', ticked.has(line._key) && 'bg-brand-primary_alt')}>
                    <td className="py-3.5 pl-3 text-tertiary tabular-nums">
                      <span className="flex items-center gap-2">
                        <Checkbox aria-label={t('Tick line {line}', { line: i + 1 })} isSelected={ticked.has(line._key)} onChange={(on) => tick(line._key, on)} />
                        {rowNumbers && i + 1}
                      </span>
                    </td>
                    {columns.map((c) => {
                      const sum = subTotals.get(c.field_path);
                      return (
                        <td key={c.field_path} className={cx('line-cell p-0', lineCellWidth(c))}>
                          {sum ? (
                            <p className="px-3 py-2 text-right font-medium text-primary tabular-nums" title={t('Adds up its {lines}', { lines: sum.detail.label_name || t('lines') })}>
                              {formatNumber((sub[sum.detail.field_path] ?? []).reduce((s, l) => s + (lineAmount(sum.detail, l) ?? 0), 0))}
                            </p>
                          ) : isHidden(c, vars) ? null : (
                            <LineField
                              param={c}
                              isDisabled={isDisabled}
                              label={t('{field}, line {line}', { field: c.label_name || c.param_name, line: i + 1 })}
                              value={line[c.field_path]}
                              limits={limitsOf(c, line)}
                              error={errors[`${at}${c.field_path}`]?.[0]}
                              onChange={(v, fill) => update(i, { [c.field_path]: v, ...fill })}
                            />
                          )}
                        </td>
                      );
                    })}
                    {hasAmount && <td className="px-2 py-3.5 text-right font-medium text-primary tabular-nums">{formatNumber(lineAmount(detail, line))}</td>}
                    {children.length > 0 && (
                      <td className="px-1.5 py-1.5">
                        {inside.length > 0 && <Button
                          size="sm"
                          color={subErrors ? 'link-destructive' : 'link-gray'}
                          iconLeading={expanded ? ChevronDown : ChevronRight}
                          aria-expanded={expanded}
                          aria-label={expanded ? t('Hide the lines of line {line}', { line: i + 1 }) : t('Show the lines of line {line}', { line: i + 1 })}
                          isDisabled={subErrors}
                          onPress={() => toggle(line._key)}
                          className="py-2"
                        >
                          {count ? `${count} ${count === 1 ? 'line' : 'lines'}` : inside.every((c) => isOneToOne(c.detail)) ? t('Open') : t('Add')}
                        </Button>}
                      </td>
                    )}
                    <td className="py-2 pr-1.5">
                      {!isDisabled && <IconAction icon={Trash01} danger label={t('Remove line {line}', { line: i + 1 })} onPress={() => onChange(lines.filter((_, j) => j !== i))} />}
                    </td>
                  </tr>
                  {expanded && inside.length > 0 && (
                    <tr>
                      <td colSpan={span} className="bg-secondary_alt py-3 pr-3 pl-8">
                        <div className="space-y-4">
                          {inside.map((c) => (
                            <DetailSection
                              isDisabled={isDisabled}
                              key={c.detail.field_path}
                              node={c}
                              lines={sub[c.detail.field_path] ?? []}
                              errors={errors}
                              prefix={at}
                              onChange={(next) => updateSub(i, c.detail.field_path, next)}
                            />
                          ))}
                        </div>
                      </td>
                    </tr>
                  )}
                </RuleVars.Provider>
              );
            })}
            {!lines.length && (
              <tr>
                <td colSpan={span} className="p-0">
                  {/* Pinned to the part of the table in view, so it stays put when the columns scroll sideways. */}
                  <div className="sticky left-0 px-4 py-8 text-center text-sm text-tertiary" style={{ width: 'var(--view-width, auto)' }}>
                    <EmptyArt kind="rows" size="sm" className="mb-2" />
                    {t('No lines yet. Add the first one.')}
                  </div>
                </td>
              </tr>
            )}
          </tbody>
          {hasTotal && lines.length > 0 && (
            <tfoot className="border-t border-secondary bg-secondary">
              <tr>
                <td colSpan={columns.length + 1} className="py-2.5 pl-3 text-sm font-semibold text-primary">
                  {t('Total')}{!hasAmount && <span className="tabular-nums">: {formatNumber(total)}</span>}
                </td>
                {hasAmount && <td className="px-2 py-2.5 text-right text-sm font-semibold text-primary tabular-nums">{formatNumber(total)}</td>}
                <td colSpan={children.length ? 2 : 1} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      )}
      {bar}
      {listError && <p className="mt-1.5 text-sm text-error-primary">{listError}</p>}
      {widgetView && editing && lines.some((l) => l._key === editing) && (
        <LineCardModal
          view={widgetView}
          params={def.params}
          isDisabled={isDisabled}
          line={lines.find((l) => l._key === editing)!}
          index={lines.findIndex((l) => l._key === editing)}
          onChange={(values) => update(lines.findIndex((l) => l._key === editing), values)}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}

interface SectionProps {
  node: DetailNode;
  lines: Line[];
  errors: Record<string, string[]>;
  prefix?: string;
  /** Shown but not changeable: no line added, changed or removed. */
  isDisabled?: boolean;
  onChange: (lines: Line[]) => void;
}

/** A detail in a form: its lines as a table, or a one-to-one's record as a section of fields; its criteria may hide or lock it. */
export function DetailSection(given: SectionProps) {
  const vars = useContext(RuleVars);
  const props = { ...given, isDisabled: given.isDisabled || isLocked(given.node.detail, vars) };
  if (isHidden(props.node.detail, vars)) return null;
  if (isViewOnly(props.node.detail)) return <ViewOnlyLines node={props.node} lines={props.lines} />;
  return <LookupCriteriaScope detail={props.node.detail.field_path}>{isOneToOne(props.node.detail) ? <OneRecord {...props} /> : isMultiselect(props.node.detail) ? <MultiselectLines {...props} /> : <DetailLines {...props} />}</LookupCriteriaScope>;
}

/** A multiselect: the line form's lookup picks several records, a line each; the line's other fields keep their defaults and criteria. */
function MultiselectLines({ node, lines, errors, prefix = '', isDisabled, onChange }: SectionProps) {
  const { detail, def } = node;
  const name = detail.label_name || title(def.meta);
  const lookup = lineFields(def.params).find((p) => p.is_select && p.ref_meta_id && p.field_path !== detail.json_config?.foreign_key && !formulaOf(p));
  if (!lookup) return <Alert>{t('“{name}” picks records through a lookup field of its line form: add one to “{form}”.', { name, form: title(def.meta) })}</Alert>;

  const { label, value } = lookupFields(lookup);
  const field = lookup.field_path;
  const at = `${prefix}${detail.field_path}`;
  const error = Object.entries(errors).find(([k]) => k === at || k.startsWith(`${at}.`))?.[1][0];
  return (
    <TagPicker
      param={lookup}
      label={name}
      labelTooltip={detail.description ?? undefined}
      isRequired={detail.is_required}
      isInvalid={!!error}
      hint={error}
      isDisabled={isDisabled}
      placeholder={t('Search to add…')}
      tagsLabel={t('Picked in {name}', { name })}
      picked={lines.map((l) => {
        const row = pickedRow(l, lookup);
        return { id: l._key, label: row ? rowLabel(row, label) : `#${l[field] ?? ''}` };
      })}
      onAdd={(rows) => {
        const added = rows.filter((r) => !lines.some((l) => l[field] === String(r[value] ?? '')));
        if (added.length) onChange(putLines(node, lines, added.map((r) => ({ [field]: String(r[value] ?? ''), ...filledFrom(lookup, r) }))));
      }}
      onRemove={(key) => onChange(lines.filter((l) => l._key !== key))}
    />
  );
}

/** A detail with json_config.view_only: lines a form script puts there to show; never loaded or saved. */
export const isViewOnly = (detail: MetaParam) => detail.json_config?.view_only === true;

/** A view-only detail's lines as a plain table, formatted the way grids show values. */
function ViewOnlyLines({ node, lines }: { node: DetailNode; lines: Line[] }) {
  const { detail, def } = node;
  const columns = lineFields(def.params).filter((p) => p.field_path !== detail.json_config?.foreign_key);
  const name = detail.label_name || title(def.meta);
  const { shown, bar } = useLinePages(lines, def.meta.id);

  return (
    <section aria-label={name} className={FORM_ROW}>
      <h3 className="mb-2 text-sm font-semibold text-primary">
          {name}
          <HelpTip text={detail.description} />
        </h3>
      <div className="overflow-x-auto rounded-xl bg-primary ring-1 ring-secondary">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-xs font-medium text-tertiary">
            <tr>
              {columns.map((c) => (
                <th key={c.field_path} className={cx('px-3 py-2 font-medium', lineColumnWidth(c), numeric(c) && 'text-right')}>
                  {c.label_name || c.param_name}
                  <HelpTip text={c.description} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-secondary">
            {shown.map((l) => (
              <tr key={l._key}>
                {columns.map((c) => (
                  <td key={c.field_path} className={cx('px-3 py-2 text-secondary', numeric(c) && 'text-right tabular-nums')}>
                    <Cell param={c} value={l[c.field_path]} />
                  </td>
                ))}
              </tr>
            ))}
            {lines.length === 0 && (
              <tr>
                <td colSpan={columns.length || 1} className="px-3 py-4 text-center text-tertiary">
                  {t('Nothing here yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {bar}
    </section>
  );
}

/**
 * A one-to-one detail: the one record pointing back at this one, as labelled fields under a
 * heading, with its own details below them. It is always the single line lines[0]. Errors
 * arrive keyed like "terms.currency" (prefix is the part above, as for lines).
 */
function OneRecord({ node, lines, errors, prefix = '', isDisabled, onChange }: SectionProps) {
  const { detail, def, children } = node;
  const line = lines[0] ?? blankLine(node);
  const vars = { ...useContext(RuleVars), ...line, ...line[SUBLINES] };
  const fields = lineFields(def.params).filter((p) => p.field_path !== detail.json_config?.foreign_key && !isHidden(p, vars));
  const at = `${prefix}${detail.field_path}.`;
  const name = detail.label_name || title(def.meta);
  const sub = line[SUBLINES] ?? {};

  return (
    <section aria-label={name} className={cx('rounded-xl bg-secondary_alt p-4 ring-1 ring-secondary', FORM_ROW)}>
      <h3 className="text-sm font-semibold text-primary">
          {name}
          <HelpTip text={detail.description} />
        </h3>
      {def.meta.description && <p className="mt-0.5 text-sm text-tertiary">{def.meta.description}</p>}
      <RuleVars.Provider value={vars}>
      <div className="mt-3 grid gap-x-4 gap-y-3 sm:grid-cols-2">
        {fields.map((f) => (
          <div key={f.field_path} className={f.data_type === 'text' ? 'sm:col-span-2' : undefined}>
            <p className="mb-1.5 text-sm font-medium text-secondary">
              {f.label_name || f.param_name}
              {(f.is_required || isNeeded(f, vars)) && <span className="text-brand-tertiary"> *</span>}
            </p>
            <LineField
              param={f}
              isDisabled={isDisabled}
              label={`${f.label_name || f.param_name}, ${name}`}
              value={line[f.field_path]}
              limits={limitsOf(f, line)}
              error={errors[`${at}${f.field_path}`]?.[0]}
              onChange={(v, fill) => onChange([{ ...line, [f.field_path]: v, ...fill } as Line])}
            />
          </div>
        ))}
        {children.map((c) => (
          <DetailSection
            key={c.detail.field_path}
            node={c}
            lines={sub[c.detail.field_path] ?? []}
            errors={errors}
            prefix={at}
            onChange={(next) => onChange([{ ...line, [SUBLINES]: { ...sub, [c.detail.field_path]: next } }])}
            isDisabled={isDisabled}
          />
        ))}
      </div>
      </RuleVars.Provider>
    </section>
  );
}

/**
 * A line's card in a modal (Edit on the card): the widget as drawn, its input shapes used.
 * Each input is its field's own control (lookup, date, number, yes/no, list, text) and changes
 * the field its setting is mapped to; a calculated field just shows. It's the one card, no switch.
 */
/**
 * A line's drawn inputs: each mapped field as its own control (LineField), writing the line.
 * Used on the line cards themselves and in their Edit window.
 */
function lineInputs(view: GridWidgetView, params: MetaParam[], line: Line, vars: CriteriaVars, isDisabled: boolean | undefined, onChange: (values: Partial<Line>) => void): DrawingInputs {
  const byField = new Map(params.map((p) => [p.field_path, p]));
  return {
    value: (key) => {
      const field = view.map[key];
      const v = field ? line[field] : undefined;
      return v == null || typeof v === 'object' ? '' : String(v);
    },
    editable: (key) => {
      const p = byField.get(view.map[key] ?? '');
      return !!p && !isDisabled && !isLocked(p, vars) && !isHidden(p, vars) && !p.is_select && !formulaOf(p) && p.data_type !== 'boolean' && !optionsOf(p);
    },
    set: (key, value) => {
      const field = view.map[key];
      if (field) onChange({ [field]: value } as Partial<Line>);
    },
    // Every kind of field gets its own control, as in the lines table (LineField).
    control: (key) => {
      const p = byField.get(view.map[key] ?? '');
      if (!p || isHidden(p, vars)) return null;
      return (
        <RuleVars.Provider value={vars}>
        <LineField
          param={p}
          isDisabled={isDisabled}
          label={p.label_name || p.param_name}
          value={line[p.field_path] as string | boolean | undefined}
          limits={limitsOf(p, line)}
          onChange={(v, fill) => onChange({ [p.field_path]: v, ...fill } as Partial<Line>)}
        />
        </RuleVars.Provider>
      );
    },
  };
}

function LineCardModal({ view, params, line, index, isDisabled, onChange, onClose }: { view: GridWidgetView; params: MetaParam[]; line: Line; index: number; isDisabled?: boolean; onChange: (values: Partial<Line>) => void; onClose: () => void }) {
  const valuesOf = useWidgetValues(view, params);
  const inputs = lineInputs(view, params, line, { ...useContext(RuleVars), ...line, ...line[SUBLINES] }, isDisabled, onChange);
  // Wide enough for the card as drawn (a modal's body is about 48px narrower than the modal), so it isn't squeezed.
  const drawnWidth = useDrawingFrame(view.widget)?.width ?? 0;
  const size = drawnWidth > 720 ? 'xl' : drawnWidth > 624 ? 'lg' : 'md';
  return (
    <Modal title={t('Line {line}', { line: index + 1 })} onClose={onClose} size={size}>
      <DrawingInputsContext.Provider value={inputs}>
        <WidgetBlock widget={view.widget} config={valuesOf(line as unknown as DataRow)} />
      </DrawingInputsContext.Provider>
      <div className="modal-footer mt-6 flex justify-end border-t border-secondary">
        <Button size="sm" onPress={onClose}>
          {t('Done')}
        </Button>
      </div>
    </Modal>
  );
}

/**
 * Next to Add line: one Fill button. With one lookup column it browses that column's records at once;
 * with several it first asks which column to fill. The picked records are handed over.
 */
function FillButton({ params, onFill }: { params: MetaParam[]; onFill: (param: MetaParam, rows: DataRow[]) => void }) {
  const [browsing, setBrowsing] = useState<MetaParam | null>(null);
  const button = (onPress?: () => void) => (
    <Button size="sm" color="link-color" iconLeading={Grid01} onPress={onPress}>
      {t('Fill')}
    </Button>
  );
  return (
    <>
      {params.length === 1 ? (
        button(() => setBrowsing(params[0]))
      ) : (
        <Dropdown.Root>
          {button()}
          <Dropdown.Popover placement="bottom end" className="w-56">
            <Dropdown.Menu aria-label={t('Fill')} onAction={(key) => setBrowsing(params.find((p) => p.field_path === String(key)) ?? null)}>
              {params.map((p) => (
                <Dropdown.Item key={p.field_path} id={p.field_path} label={p.label_name || p.param_name} />
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown.Root>
      )}
      {browsing && (
        <FillDialog
          param={browsing}
          onPick={(rows) => {
            onFill(browsing, rows);
            setBrowsing(null);
          }}
          onClose={() => setBrowsing(null)}
        />
      )}
    </>
  );
}

/** A detail's json_config.fill_from: {meta_id, filters: {its field: value}, map: {line field: its field}}. */
interface FillSource {
  meta_id: number;
  filters?: Record<string, string>;
  map: Record<string, string>;
}

function fillSource(detail: MetaParam): FillSource | null {
  const source = detail.json_config?.fill_from as Partial<FillSource> | undefined;
  return source?.meta_id && source.map && Object.keys(source.map).length ? (source as FillSource) : null;
}

/** Fill over the records of the detail's source that meet its criteria (values as in fieldRules: {country}; an empty one is left out). */
function SourceFillButton({ source, onFill }: { source: FillSource; onFill: (rows: DataRow[]) => void }) {
  const [open, setOpen] = useState(false);
  const vars = useContext(RuleVars);
  const key = JSON.stringify(Object.fromEntries(Object.entries(source.filters ?? {}).map(([field, v]) => [field, filled(v, vars)]).filter(([, v]) => v !== '')));
  const scope = useMemo(() => (key === '{}' ? undefined : (JSON.parse(key) as Record<string, string>)), [key]);
  const pick = (rows: DataRow[]) => {
    onFill(rows);
    setOpen(false);
  };
  return (
    <>
      <Button size="sm" color="link-color" iconLeading={Grid01} onPress={() => setOpen(true)}>
        {t('Fill')}
      </Button>
      {open && <LookupDialog refId={source.meta_id} value="" valueField="id" scope={scope} onPick={(row) => pick([row])} onPickMany={pick} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A lookup column's records with the basket. */
function FillDialog({ param, onPick, onClose }: { param: MetaParam; onPick: (rows: DataRow[]) => void; onClose: () => void }) {
  // The column's filters and the criteria a script set on its lookup apply here too.
  const criteria = useLookupCriteria(param);
  return (
    <LookupDialog
      refId={param.ref_meta_id!}
      value=""
      valueField={lookupFields(param).value}
      scope={criteria}
      onPick={(row) => onPick([row])}
      onPickMany={onPick}
      onClose={onClose}
    />
  );
}

/** A line's field, asked for or locked as its criteria say. */
function LineField({ param, isDisabled, ...props }: Omit<Parameters<typeof LineControl>[0], 'isDisabled'> & { isDisabled?: boolean }) {
  const vars = useContext(RuleVars);
  const f = !param.is_required && isNeeded(param, vars) ? { ...param, is_required: true } : param;
  if (!isDisabled && !isLocked(param, vars)) return <LineControl param={f} {...props} />;
  return (
    <fieldset disabled className="contents">
      <LineControl param={f} {...props} onChange={() => {}} isDisabled />
    </fieldset>
  );
}

/** A compact control for one cell. Picking a lookup record also returns the values json_config.fill copies from it. */
function LineControl({
  param: f,
  label,
  value,
  error,
  limits,
  isDisabled,
  onChange,
}: {
  param: MetaParam;
  isDisabled?: boolean;
  label: string;
  value: string | boolean | undefined;
  /** A date or time field's earliest and latest (render/dateLimits). */
  limits?: { min?: string; max?: string };
  error?: string;
  onChange: (value: string | boolean, fill?: Record<string, string>) => void;
}) {
  const options = optionsOf(f);
  const common = { 'aria-label': label, size: 'sm' as const, isRequired: f.is_required, isInvalid: !!error, hint: error };

  // A calculated field: shown like a line's sum, worked out from the line (see formula.ts).
  const formula = formulaOf(f);
  if (formula) {
    return (
      <p aria-label={label} className={cx('px-3 py-2 font-medium text-primary', numeric(f) && 'text-right tabular-nums')} title={t('Worked out: {formula}', { formula })}>
        {numeric(f) && value !== '' && value !== undefined ? formatNumber(Number(value)) : typeof value === 'boolean' ? (value ? t('Yes') : t('No')) : String(value ?? '')}
      </p>
    );
  }

  if (f.data_type === 'boolean') {
    return <Toggle aria-label={label} size="sm" isSelected={value === true} onChange={onChange} className="py-2" />;
  }

  if (f.is_select && f.ref_meta_id) {
    return <LookupField {...common} canAdd isDisabled={isDisabled} param={f} value={String(value ?? '')} onChange={(v, row) => onChange(v, filledFrom(f, row))} />;
  }

  if (options) {
    return <ComboField {...common} isDisabled={isDisabled} items={options} value={String(value ?? '')} onChange={onChange} />;
  }

  if (f.data_type === 'date' || f.data_type === 'datetime') {
    return <DatePicker {...common} withTime={f.data_type === 'datetime'} value={String(value ?? '')} {...limits} onChange={onChange} />;
  }

  if (f.data_type === 'time') {
    return <TimePicker {...common} value={String(value ?? '')} {...limits} onChange={onChange} />;
  }

  if (f.data_type === 'map') {
    return <LineMapField isDisabled={isDisabled} label={label} value={String(value ?? '')} error={error} isRequired={f.is_required} onChange={onChange} />;
  }

  if (isRichText(f)) {
    return <RichEditor {...common} compact isDisabled={isDisabled} value={String(value ?? '')} onChange={onChange} />;
  }

  if (f.data_type === 'decimal' && numeric(f)) {
    // Written 213,265,215.00 (components/DecimalInput); the value stays a plain number.
    return (
      <>
        <DecimalInput aria-label={label} size="sm" value={String(value ?? '')} onChange={onChange} isInvalid={!!error} inputClassName="text-right tabular-nums" />
        {error && <p className="mt-1 text-xs text-error-primary">{error}</p>}
      </>
    );
  }

  return (
    <>
      <Input
        aria-label={label}
        size="sm"
        type={numeric(f) ? 'number' : 'text'}
        value={String(value ?? '')}
        onChange={onChange}
        isInvalid={!!error}
        inputClassName={numeric(f) ? 'text-right tabular-nums' : undefined}
      />
      {error && <p className="mt-1 text-xs text-error-primary">{error}</p>}
    </>
  );
}
