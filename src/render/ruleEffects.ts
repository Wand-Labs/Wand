import type { MetaParam } from '../lib/metaApi';
import type { CriteriaVars } from './criteria';
import { isOneToOne, type DetailNode } from './definitions';
import { blankLine, isViewOnly, SUBLINES, type Line } from './DetailLines';
import { filled, filtersOf, holds, rulesOf } from './fieldRules';
import { startValues, type Values } from './formValues';

/** A record as the form holds it: its values, and its lines by detail. */
interface Held {
  values: Values;
  lines: Record<string, Line[]>;
}

const blank = (v: unknown) => v === undefined || v === '' || v === false;
/** Text as the field's input holds it (a date's day, a yes/no's on or off). */
const asInput = (p: MetaParam, text: string) => startValues([p], { [p.field_path]: text === '' ? null : text })[p.field_path];

/**
 * What the fields' criteria change once other fields have: a "set" gives its value when its
 * conditions come to hold or the value itself changes, an "add_line" its line, and a lookup whose
 * filter got another value lets go of its pick. before null: a new record or line, whose empty
 * fields are filled. now comes back as it was when nothing changed.
 */
export function applyRules(params: MetaParam[], nodes: DetailNode[], before: Held | null, now: Held, above: CriteriaVars, aboveBefore = above): Held {
  const is = { ...above, ...now.values };
  const was = before && { ...aboveBefore, ...before.values };
  /** Whether a rule holds that didn't before, or now with another value. */
  const starts = (rule: Parameters<typeof holds>[0], value: (vars: CriteriaVars) => string) => holds(rule, is) && !(was && holds(rule, was) && value(was) === value(is));

  let values = now.values;
  for (const p of params) {
    const field = p.field_path;
    for (const rule of rulesOf(p)) {
      if (rule.type !== 'set' || !starts(rule, (v) => filled(rule.value, v)) || (!was && !blank(values[field]))) continue;
      const next = asInput(p, filled(rule.value, is));
      if (next !== (values[field] ?? '')) values = { ...values, [field]: next };
    }
    if (before && !blank(values[field]) && values[field] === before.values[field]) {
      const filters = filtersOf(p, is);
      const old = filtersOf(p, { ...above, ...before.values });
      if (Object.keys(filters).some((k) => filters[k] !== old[k])) values = { ...values, [field]: '' };
    }
  }

  let lines = now.lines;
  for (const node of nodes) {
    const field = node.detail.field_path;
    const own = now.lines[field] ?? [];
    const old = new Map((before?.lines[field] ?? []).map((l) => [l._key, l]));
    const params = node.def.params;
    let list = own.map((line): Line => {
      const prior = old.get(line._key);
      // A saved line that wasn't here before is as it was saved.
      if (!prior && line._id) return line;
      const subs = line[SUBLINES] ?? {};
      const next = applyRules(params, node.children, prior ? { values: prior, lines: prior[SUBLINES] ?? {} } : null, { values: line, lines: subs }, is, was ?? is);
      return next.values === line && next.lines === subs ? line : ({ ...next.values, [SUBLINES]: next.lines } as Line);
    });
    for (const rule of rulesOf(node.detail)) {
      if (rule.type !== 'add_line' || isOneToOne(node.detail) || isViewOnly(node.detail)) continue;
      const given = (vars: CriteriaVars) =>
        Object.fromEntries(params.filter((p) => rule.values?.[p.field_path] !== undefined).map((p) => [p.field_path, asInput(p, filled(rule.values![p.field_path], vars))]));
      if (!starts(rule, (v) => JSON.stringify(given(v)))) continue;
      const wanted = given(is);
      // Once is enough: the line may be there from the last time the conditions held.
      if (list.some((l) => Object.entries(wanted).every(([k, v]) => l[k] === v))) continue;
      const empty = blankLine(node);
      const free = list.findIndex((l) => !l._id && Object.keys(empty).every((k) => k === '_key' || l[k] === empty[k]));
      list = free < 0 ? [...list, { ...empty, ...wanted } as Line] : list.map((l, i) => (i === free ? ({ ...l, ...wanted } as Line) : l));
    }
    if (list.length !== own.length || list.some((l, i) => l !== own[i])) lines = { ...lines, [field]: list };
  }
  return values === now.values && lines === now.lines ? now : { values, lines };
}
