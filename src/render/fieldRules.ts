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

/** value: text to compare with, or another field in braces: {country}. */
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
  /** filter, set: text with other fields in braces. */
  value?: string;
  /** add_line: the new line's values by field, as value. */
  values?: Record<string, string>;
}

/** What a field's criteria can use here: the record's values (on a line: its own over those above it) and the user's. */
export const RuleVars = createContext<CriteriaVars>({});

export const rulesOf = (p: MetaParam): FieldRule[] => (Array.isArray(p.json_config?.rules) ? (p.json_config.rules as FieldRule[]) : []);

/** Whether all of the rule's conditions hold; a field that isn't there counts as empty. */
export function holds(rule: FieldRule, vars: CriteriaVars): boolean {
  return (rule.when ?? []).every((c) => {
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

/** Text with each {field} filled in. */
export const filled = (text: string | undefined, vars: CriteriaVars): string => (text ?? '').replace(/\{(\w+)\}/g, (_, name: string) => String(vars[name] ?? ''));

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
