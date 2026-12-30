import { createContext } from 'react';
import type { MetaParam } from '../lib/metaApi';
import { criteriaPasses, type CriteriaVars } from './criteria';

/**
 * A field's criteria (a param's json_config.rules): what other fields' values do to it, while all
 * of a rule's conditions hold (without conditions, always). The server's App\Support\FieldRules
 * reads show, hide and require the same way on a save.
 */
export const RULE_TYPES = ['show', 'hide', 'enable', 'disable', 'require', 'filter', 'set', 'add_line'] as const;
export type RuleType = (typeof RULE_TYPES)[number];

export const RULE_OPS = ['=', '!=', '>', '<', '>=', '<=', 'empty', 'not_empty'] as const;

/**
 * field: a field, or a detail's: lines.kind is met by any line of that kind (all conditions on the
 * same detail by one line); lines alone, empty or not_empty, by whether anything is filled in.
 * value: text to compare with, or another field in braces: {country}.
 */
export interface RuleCondition {
  field: string;
  op: (typeof RULE_OPS)[number];
  value?: string;
}

export interface FieldRule {
  type: RuleType;
  when?: RuleCondition[];
  /** filter: the looked-up records' field that must have the value. */
  field?: string;
  /** filter, set: text with other fields in braces, or a looked-up record's: {item.price}. */
  value?: string;
  /** add_line: the new line's values by field, as value. */
  values?: Record<string, string>;
}

/** What a field's criteria can use here: the record's values (on a line: its own over those above it) and the user's. */
export const RuleVars = createContext<CriteriaVars>({});

export const rulesOf = (p: MetaParam): FieldRule[] => (Array.isArray(p.json_config?.rules) ? (p.json_config.rules as FieldRule[]) : []);

type Lines = Record<string | symbol, unknown>[];
const linesIn = (vars: CriteriaVars, field: string): Lines | null => (Array.isArray(vars[field]) ? (vars[field] as Lines) : null);
const hasValues = (line: Lines[number]) => !!line._id || Object.entries(line).some(([k, v]) => !k.startsWith('_') && v !== '' && v != null && v !== false);

/** Whether all of the rule's conditions hold; a field that isn't there counts as empty. */
export const holds = (rule: FieldRule, vars: CriteriaVars): boolean => meets(rule.when ?? [], vars);

function meets(conditions: RuleCondition[], vars: CriteriaVars): boolean {
  const details = new Set(conditions.flatMap((c) => (c.field.includes('.') ? [c.field.split('.')[0]] : [])));
  for (const detail of details) {
    const wanted = conditions.filter((c) => c.field.startsWith(`${detail}.`)).map((c) => ({ ...c, field: c.field.slice(detail.length + 1) }));
    if (!linesIn(vars, detail)?.some((line) => meets(wanted, { ...vars, ...line }))) return false;
  }
  return conditions.every((c) => {
    if (c.field.includes('.')) return true;
    const lines = linesIn(vars, c.field);
    if (lines) return lines.some(hasValues) === (c.op === 'not_empty');
    const names = [c.field];
    const value = String(c.value ?? '');
    const other = /^\{(\w+)\}$/.exec(value)?.[1];
    if (other) names.push(other);
    const op = c.op === '=' || c.op === 'empty' ? '==' : c.op === 'not_empty' ? '!=' : c.op;
    // An expression has no escapes: text with a ' goes in ".
    const quoted = value.includes("'") ? `"${value.replaceAll('"', '')}"` : `'${value}'`;
    const right = c.op === 'empty' || c.op === 'not_empty' ? "''" : (other ?? (value === 'true' || value === 'false' ? value : quoted));
    try {
      return criteriaPasses(`${c.field} ${op} ${right}`, { ...Object.fromEntries(names.map((n) => [n, null])), ...vars });
    } catch {
      return false;
    }
  });
}

/** The record a lookup has picked (definitions.lookupRowKey); null while the lookup is empty, or the record kept is not (yet) the one it points at. */
function picked(vars: CriteriaVars, lookup: string): Record<string, unknown> | null {
  const value = String(vars[lookup] ?? '');
  const raw = vars[`_lookup_${lookup}`];
  if (!value || typeof raw !== 'string' || !raw) return null;
  try {
    const row = JSON.parse(raw) as Record<string, unknown> | null;
    return row && Object.values(row).some((v) => String(v) === value) ? row : null;
  } catch {
    return null;
  }
}

/** Text with each {field}, and each {lookup.field} of a picked record, filled in. */
export const filled = (text: string | undefined, vars: CriteriaVars): string =>
  (text ?? '').replace(/\{(\w+)(?:\.(\w+))?\}/g, (_, name: string, field?: string) => String((field ? picked(vars, name)?.[field] : vars[name]) ?? ''));

/** Whether a picked record this text reads isn't here yet, though its lookup has a value. */
export const awaitsPick = (text: string | undefined, vars: CriteriaVars): boolean =>
  [...(text ?? '').matchAll(/\{(\w+)\.\w+\}/g)].some(([, lookup]) => vars[lookup] != null && vars[lookup] !== '' && !picked(vars, lookup));

/** Whether any of these fields' criteria read a picked record: a saved record then opens with those at hand. */
export const readsPicked = (params: MetaParam[]): boolean => params.some((p) => /\{\w+\.\w+\}/.test(JSON.stringify(rulesOf(p))));

const any = (p: MetaParam, type: RuleType, vars: CriteriaVars) => rulesOf(p).some((r) => r.type === type && holds(r, vars));
const has = (p: MetaParam, type: RuleType) => rulesOf(p).some((r) => r.type === type);

export const isHidden = (p: MetaParam, vars: CriteriaVars) => any(p, 'hide', vars) || (has(p, 'show') && !any(p, 'show', vars));
export const isLocked = (p: MetaParam, vars: CriteriaVars) => any(p, 'disable', vars) || (has(p, 'enable') && !any(p, 'enable', vars));
export const isNeeded = (p: MetaParam, vars: CriteriaVars) => any(p, 'require', vars);

/** What a lookup's records must have; a filter whose value is still empty is left out. */
export function filtersOf(p: MetaParam, vars: CriteriaVars): Record<string, string> {
  const active = rulesOf(p).filter((r) => r.type === 'filter' && r.field && holds(r, vars));
  return Object.fromEntries(active.map((r) => [r.field!, filled(r.value, vars)]).filter(([, v]) => v !== ''));
}
