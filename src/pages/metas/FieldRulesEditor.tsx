import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Plus, Trash01 } from '@untitledui/icons';
import { IconAction } from '../../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { isLayout, metaApi, type MetaParam } from '../../lib/metaApi';
import { useMetaDef, useMetaDefs } from '../../render/definitions';
import { RULE_OPS, RULE_TYPES, type FieldRule, type RuleCondition, type RuleType } from '../../render/fieldRules';
import { MetaLookupField, type MetaChoice } from './MetaLookupField';
import { t } from '@/i18n';

const TYPE_NAMES: Record<RuleType, string> = {
  show: 'Show it only when',
  hide: 'Hide it when',
  enable: 'Let it be changed only when',
  disable: 'Lock it when',
  require: 'Require it when',
  filter: 'Filter its choices',
  set: 'Set its value',
  add_line: 'Add a line',
};
const OP_NAMES: Record<RuleCondition['op'], string> = { '=': 'is', '!=': 'is not', '>': '>', '<': '<', '>=': '≥', '<=': '≤', empty: 'is empty', not_empty: 'is not empty' };

/** A field others can be compared with: enough of a param to name it and offer its values. */
export type RuleField = Partial<Pick<MetaParam, 'field_path' | 'label_name' | 'param_name' | 'data_type' | 'json_config' | 'is_select' | 'ref_meta_id'>>;
type Choice = { value: string; label: string };

const choicesOf = (fields: RuleField[]): Choice[] => fields.map((f) => ({ value: f.field_path ?? '', label: f.label_name || f.param_name || f.field_path || '' }));
/** The choices, with a picked one that is no longer among them. */
const keeping = (choices: Choice[], value: string): Choice[] => (value && !choices.some((c) => c.value === value) ? [...choices, { value, label: value }] : choices);
const comparable = (f: RuleField) => !!f.field_path && !isLayout(f) && !['detail', 'subgrid', 'button', 'gl', 'singlefile', 'multifile', 'document', 'connector', 'signature'].includes(f.data_type ?? '');

/** A fixed value, another field's ({field}) or a picked record's ({lookup.field}); of: the field it is for, whose own values it offers. */
function ValueInput({ value, fields, of, onChange }: { value: string; fields: Choice[]; of?: RuleField; onChange: (value: string) => void }) {
  const other = /^\{(\w+(?:\.\w+)?)\}$/.exec(value)?.[1] ?? '';
  const options = of?.data_type === 'boolean' ? [{ value: 'true', label: t('Yes') }, { value: 'false', label: t('No') }] : Array.isArray(of?.json_config?.options) ? of.json_config.options.map((o) => ({ value: String(o), label: String(o) })) : null;
  return (
    <div className="grid min-w-48 flex-1 gap-2 @lg:grid-cols-2">
      <NativeSelect
        size="sm"
        aria-label={t('Where the value comes from')}
        value={other}
        onChange={(e) => onChange(e.target.value ? `{${e.target.value}}` : '')}
        options={[{ value: '', label: t('A fixed value') }, ...keeping(fields, other).map((f) => ({ ...f, label: t('Value of {field}', { field: f.label }) }))]}
      />
      {!other &&
        (options ? (
          <NativeSelect size="sm" aria-label={t('Value')} value={value} onChange={(e) => onChange(e.target.value)} options={[{ value: '', label: t('Pick a value…') }, ...keeping(options, value)]} />
        ) : (
          <Input size="sm" aria-label={t('Value')} value={value} onChange={onChange} />
        ))}
    </div>
  );
}

/** The config JSON as an object; null while it can't be read. */
function readConfig(json: string): Record<string, unknown> | null {
  try {
    const parsed = json.trim() ? JSON.parse(json) : {};
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return null;
  }
}

/** The config JSON with one setting changed, or without it (undefined). */
function writeConfig(config: Record<string, unknown>, key: string, value: unknown): string {
  const { [key]: _old, ...rest } = config;
  const out = value === undefined ? rest : { ...rest, [key]: value };
  return Object.keys(out).length ? JSON.stringify(out, null, 2) : '';
}

const refOf = (f: RuleField) => (typeof f.ref_meta_id === 'number' && f.ref_meta_id > 0 ? f.ref_meta_id : null);
const nameOf = (f: RuleField) => f.label_name || f.param_name || f.field_path || '';

/**
 * What a field's settings can name: all, the form's other fields and, for a line form, those of the
 * forms its lines are on; values, those with the fields of the records their lookups pick;
 * conditions, those with the columns of the form's own lines.
 */
function useRuleFields(metaId: number | null, fields: RuleField[]) {
  const [users, setUsers] = useState<number[]>([]);
  useEffect(() => {
    if (!metaId) return;
    let live = true;
    // Only admins may ask where a meta is used; others get this form's own fields.
    metaApi.usageOf(metaId).then(
      (uses) => live && setUsers([...new Set(uses.flatMap((u) => (['form', 'model'].includes(u.meta?.type.code ?? '') ? [u.meta!.id] : [])))]),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [metaId]);
  const { defs } = useMetaDefs(users);
  const above = useMemo(() => (defs ?? []).filter((d) => d.params.some((p) => p.data_type === 'detail' && p.ref_meta_id === metaId)).flatMap((d) => d.params), [defs, metaId]);

  const own = fields.filter(comparable);
  const all: RuleField[] = [...own, ...above.filter((p) => comparable(p) && !own.some((f) => f.field_path === p.field_path)).map((p) => ({ ...p, label_name: `${p.label_name || p.param_name} (${t('form')})` }))];
  const lookups = all.filter((f) => f.is_select && refOf(f));
  const details = fields.filter((f) => f.data_type === 'detail' && f.field_path && refOf(f));
  const { defs: linked } = useMetaDefs([...new Set([...lookups, ...details].map((f) => refOf(f)!))]);
  /** The columns of the meta a field refers to, as fields named through it: shop.country. */
  const through = (f: RuleField): RuleField[] =>
    (linked?.find((d) => d.meta.id === refOf(f))?.params ?? []).filter(comparable).map((p) => ({ ...p, field_path: `${f.field_path}.${p.field_path}`, label_name: `${nameOf(f)} → ${nameOf(p)}` }));

  return {
    values: choicesOf([...all, ...lookups.flatMap(through)]),
    choices: choicesOf(all),
    conditions: [...all, ...details.flatMap((f) => [{ ...f, label_name: t('{name} (any line)', { name: nameOf(f) }) }, ...through(f)])],
  };
}

/** Values by field, a row each: the field's name and what it gets, with a list to add another field. */
function ValuesEditor({ values, targets, label, start, input, onChange }: { values: Record<string, string>; targets: RuleField[]; label: string; start?: (field: string) => string; input: (field: string, value: string, set: (value: string) => void) => ReactNode; onChange: (values: Record<string, string>) => void }) {
  const unused = targets.filter((p) => !(p.field_path! in values));
  return (
    <div className="space-y-2">
      {Object.entries(values).map(([field, value]) => (
        <div key={field} className="flex items-center gap-2">
          <span className="w-28 shrink-0 truncate text-sm text-secondary">{choicesOf(targets).find((c) => c.value === field)?.label ?? field}</span>
          {input(field, value, (v) => onChange({ ...values, [field]: v }))}
          <IconAction icon={Trash01} danger label={t('Remove this value')} onPress={() => onChange(Object.fromEntries(Object.entries(values).filter(([f]) => f !== field)))} />
        </div>
      ))}
      {unused.length > 0 && (
        <NativeSelect size="sm" aria-label={label} value="" onChange={(e) => onChange({ ...values, [e.target.value]: start?.(e.target.value) ?? '' })} options={[{ value: '', label: `${label}…` }, ...choicesOf(unused)]} />
      )}
    </div>
  );
}

/**
 * Edits what a detail's Fill picks from, json_config.fill_from (render/DetailLines FillSource): a
 * meta, the criteria its records must meet, and which of their fields goes into which line field.
 */
export function LineFillEditor({ json, lineFormId, metaId, fields, metas, onChange }: { json: string; lineFormId: number | null; metaId: number | null; fields: RuleField[]; metas: MetaChoice[]; onChange: (json: string) => void }) {
  const { values } = useRuleFields(metaId, fields);
  const config = readConfig(json);
  const fill = (config?.fill_from ?? {}) as { meta_id?: number; filters?: Record<string, string>; map?: Record<string, string> };
  const { def: line } = useMetaDef(lineFormId);
  const { def: source } = useMetaDef(fill.meta_id ?? null);
  if (!config) return <p className="text-sm text-tertiary">{t('Fix the config JSON below first.')}</p>;

  if (config.one === true) return <p className="text-sm text-tertiary">{t('It is one record, not lines: nothing to fill.')}</p>;

  const columns = (source?.params ?? []).filter((p) => !!p.field_path && comparable(p));
  const patch = (next: Partial<typeof fill>) => onChange(writeConfig(config, 'fill_from', { ...fill, ...next }));
  return (
    <div className="@container space-y-4">
      <p className="text-sm text-tertiary">{t('The Fill button over the lines picks records of this meta and adds a line for each. Without one it picks for the lines’ lookup columns.')}</p>
      <MetaLookupField label={t('Fill from')} isOptional size="sm" items={metas} value={fill.meta_id ? String(fill.meta_id) : ''} onChange={(id) => onChange(writeConfig(config, 'fill_from', id ? { meta_id: Number(id), filters: {}, map: {} } : undefined))} />
      {source && (
        <>
          <div role="group" aria-label={t('Only its records where')} className="space-y-2">
            <h4 className="text-sm font-medium text-secondary">{t('Only its records where')}</h4>
            <ValuesEditor
              values={fill.filters ?? {}}
              targets={columns}
              label={t('Add a filter')}
              input={(field, value, set) => <ValueInput value={value} fields={values} of={columns.find((p) => p.field_path === field)} onChange={set} />}
              onChange={(filters) => patch({ filters })}
            />
          </div>
          <div role="group" aria-label={t('What goes where')} className="space-y-2">
            <h4 className="text-sm font-medium text-secondary">{t('What goes where')}</h4>
            <ValuesEditor
              values={fill.map ?? {}}
              targets={(line?.params ?? []).filter((p) => comparable(p) && !p.is_primary)}
              label={t('Fill in a field of the line')}
              // The record's field of the same name, when it has one.
              start={(field) => (columns.some((p) => p.field_path === field) ? field : '')}
              input={(field, value, set) => (
                <NativeSelect size="sm" className="grow" aria-label={t('{field} gets', { field })} value={value} onChange={(e) => set(e.target.value)} options={[{ value: '', label: t('Pick a field…') }, ...keeping([...(columns.some((p) => p.field_path === 'id') ? [] : [{ value: 'id', label: 'id' }]), ...choicesOf(columns)], value)]} />
              )}
              onChange={(map) => patch({ map })}
            />
          </div>
        </>
      )}
    </div>
  );
}

/**
 * Edits a field's criteria, json_config.rules (render/fieldRules, backend: App\Support\FieldRules),
 * inside its config JSON text. fields: the form's other fields; a line form's rules can also use
 * the fields of the form its lines are on.
 */
export function FieldRulesEditor({ json, param, metaId, fields, onChange }: { json: string; param: Pick<MetaParam, 'data_type' | 'is_select' | 'ref_meta_id'>; metaId: number | null; fields: RuleField[]; onChange: (json: string) => void }) {
  const { values: valueChoices, choices, conditions } = useRuleFields(metaId, fields);
  const lookup = param.is_select && !!param.ref_meta_id;
  const isDetail = param.data_type === 'detail';
  const { def: target } = useMetaDef(lookup || isDetail ? param.ref_meta_id : null);
  const targets = (target?.params ?? []).filter(comparable);
  const config = readConfig(json);
  if (!config) return <p className="text-sm text-tertiary">{t('Fix the config JSON below first.')}</p>;

  const rules = Array.isArray(config.rules) ? (config.rules as FieldRule[]) : [];
  const save = (next: FieldRule[]) => onChange(writeConfig(config, 'rules', next.length ? next : undefined));
  const setRule = (i: number, patch: Partial<FieldRule>) => save(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const NO_VALUE = ['singlefile', 'multifile', 'document', 'connector', 'button', 'signature', 'gl', 'json'];
  const types = RULE_TYPES.filter((k) =>
    k === 'filter' ? lookup : k === 'add_line' ? isDetail && config.one !== true : k === 'set' ? !isDetail && !NO_VALUE.includes(param.data_type) : k === 'require' ? !isDetail && !['button', 'gl', 'signature'].includes(param.data_type) : true,
  );

  return (
    <div className="@container space-y-3">
      <p className="text-sm text-tertiary">{t('What the values of other fields do to this one, as people fill in the form.')}</p>
      {rules.map((rule, i) => {
        const when = rule.when ?? [];
        const setWhen = (next: RuleCondition[]) => setRule(i, { when: next });
        const setCondition = (j: number, patch: Partial<RuleCondition>) => setWhen(when.map((c, k) => (k === j ? { ...c, ...patch } : c)));
        return (
          <div key={i} role="group" aria-label={t('Criteria {n}', { n: i + 1 })} className="space-y-3 rounded-xl p-3 ring-1 ring-secondary ring-inset">
            <div className="flex items-center gap-2">
              <NativeSelect
                size="sm"
                className="grow"
                aria-label={t('What it does')}
                value={rule.type}
                onChange={(e) => save(rules.map((r, j) => (j === i ? { type: e.target.value as RuleType, when: r.when } : r)))}
                options={(types.includes(rule.type) ? types : [...types, rule.type]).map((k) => ({ value: k, label: t(TYPE_NAMES[k]) }))}
              />
              <IconAction icon={Trash01} danger label={t('Remove criteria {n}', { n: i + 1 })} onPress={() => save(rules.filter((_, j) => j !== i))} />
            </div>

            {rule.type === 'filter' && (
              <div className="flex flex-wrap items-end gap-2">
                <NativeSelect
                  size="sm"
                  className="@lg:w-44"
                  label={t('Its records where')}
                  value={rule.field ?? ''}
                  onChange={(e) => setRule(i, { field: e.target.value })}
                  options={[{ value: '', label: t('Pick a field…') }, ...keeping(choicesOf(targets), rule.field ?? '')]}
                />
                <ValueInput value={rule.value ?? ''} fields={valueChoices} of={targets.find((p) => p.field_path === rule.field)} onChange={(value) => setRule(i, { value })} />
              </div>
            )}
            {rule.type === 'set' && <ValueInput value={rule.value ?? ''} fields={valueChoices} of={{ data_type: param.data_type, json_config: config }} onChange={(value) => setRule(i, { value })} />}
            {rule.type === 'set' && <p className="text-sm text-tertiary">{t('Filled in as that value changes; people can still change it by hand.')}</p>}
            {rule.type === 'add_line' && (
              <ValuesEditor
                values={rule.values ?? {}}
                targets={targets.filter((p) => !p.is_primary)}
                label={t('Fill in a field of the line')}
                input={(field, value, set) => <ValueInput value={value} fields={valueChoices} of={targets.find((p) => p.field_path === field)} onChange={set} />}
                onChange={(values) => setRule(i, { values })}
              />
            )}

            <div className="space-y-2">
              {when.map((c, j) => {
                const of = conditions.find((f) => f.field_path === c.field);
                const noValue = c.op === 'empty' || c.op === 'not_empty';
                return (
                  <div key={j} className="flex flex-wrap items-center gap-2">
                    <span className="w-10 shrink-0 text-sm text-tertiary">{j === 0 ? t('When') : t('and')}</span>
                    <NativeSelect
                      size="sm"
                      className="@lg:w-36"
                      aria-label={t('Field')}
                      value={c.field}
                      onChange={(e) => setCondition(j, { field: e.target.value, value: '', op: conditions.find((f) => f.field_path === e.target.value)?.data_type === 'detail' ? 'not_empty' : of?.data_type === 'detail' ? '=' : c.op })}
                      options={[{ value: '', label: t('Pick a field…') }, ...keeping(choicesOf(conditions), c.field)]}
                    />
                    <NativeSelect size="sm" className="@lg:w-28" aria-label={t('Condition')} value={c.op} onChange={(e) => setCondition(j, { op: e.target.value as RuleCondition['op'] })} options={RULE_OPS.filter((op) => of?.data_type !== 'detail' || op === 'empty' || op === 'not_empty').map((op) => ({ value: op, label: t(OP_NAMES[op]) }))} />
                    {!noValue && <ValueInput value={c.value ?? ''} fields={choices} of={of} onChange={(value) => setCondition(j, { value })} />}
                    <IconAction icon={Trash01} danger label={t('Remove this condition')} onPress={() => setWhen(when.filter((_, k) => k !== j))} />
                  </div>
                );
              })}
              {when.length === 0 && <p className="text-sm text-tertiary">{t('No conditions: always.')}</p>}
              <Button size="sm" color="link-color" iconLeading={Plus} onPress={() => setWhen([...when, { field: '', op: '=', value: '' }])}>
                {t('Add a condition')}
              </Button>
            </div>
          </div>
        );
      })}
      <Button size="sm" color="secondary" iconLeading={Plus} onPress={() => save([...rules, lookup ? { type: 'filter', when: [] } : { type: 'show', when: [{ field: '', op: '=', value: '' }] }])}>
        {t('Add criteria')}
      </Button>
    </div>
  );
}
