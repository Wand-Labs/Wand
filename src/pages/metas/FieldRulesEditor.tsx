import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash01 } from '@untitledui/icons';
import { IconAction } from '../../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { isLayout, metaApi, type MetaParam } from '../../lib/metaApi';
import { useMetaDef, useMetaDefs } from '../../render/definitions';
import { RULE_OPS, RULE_TYPES, type FieldRule, type RuleCondition, type RuleType } from '../../render/fieldRules';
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
export type RuleField = Partial<Pick<MetaParam, 'field_path' | 'label_name' | 'param_name' | 'data_type' | 'json_config'>>;
type Choice = { value: string; label: string };

const choicesOf = (fields: RuleField[]): Choice[] => fields.map((f) => ({ value: f.field_path ?? '', label: f.label_name || f.param_name || f.field_path || '' }));
/** The choices, with a picked one that is no longer among them. */
const keeping = (choices: Choice[], value: string): Choice[] => (value && !choices.some((c) => c.value === value) ? [...choices, { value, label: value }] : choices);
const comparable = (f: RuleField) => !!f.field_path && !isLayout(f) && !['detail', 'subgrid', 'button', 'gl', 'singlefile', 'multifile', 'document', 'connector', 'signature'].includes(f.data_type ?? '');

/** A fixed value or another field's ({field}); of: the field it is for, whose own values it offers. */
function ValueInput({ value, fields, of, onChange }: { value: string; fields: Choice[]; of?: RuleField; onChange: (value: string) => void }) {
  const other = /^\{(\w+)\}$/.exec(value)?.[1] ?? '';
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

/**
 * Edits a field's criteria, json_config.rules (render/fieldRules, backend: App\Support\FieldRules),
 * inside its config JSON text. fields: the form's other fields; a line form's rules can also use
 * the fields of the form its lines are on.
 */
export function FieldRulesEditor({ json, param, metaId, fields, onChange }: { json: string; param: Pick<MetaParam, 'data_type' | 'is_select' | 'ref_meta_id'>; metaId: number | null; fields: RuleField[]; onChange: (json: string) => void }) {
  const [users, setUsers] = useState<number[]>([]);
  useEffect(() => {
    if (!metaId) return;
    let live = true;
    // Only admins may ask where a meta is used; others get this form's own fields.
    metaApi.usageOf(metaId).then(
      (uses) => live && setUsers([...new Set(uses.flatMap((u) => (u.meta?.type.code === 'form' ? [u.meta.id] : [])))]),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [metaId]);
  const { defs } = useMetaDefs(users);
  const lookup = param.is_select && !!param.ref_meta_id;
  const isDetail = param.data_type === 'detail';
  const { def: target } = useMetaDef(lookup || isDetail ? param.ref_meta_id : null);
  const above = useMemo(() => (defs ?? []).filter((d) => d.params.some((p) => p.data_type === 'detail' && p.ref_meta_id === metaId)).flatMap((d) => d.params), [defs, metaId]);

  let config: Record<string, unknown>;
  try {
    const parsed = json.trim() ? JSON.parse(json) : {};
    config = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return <p className="text-sm text-tertiary">{t('Fix the config JSON below first.')}</p>;
  }

  const own = fields.filter(comparable);
  const all: RuleField[] = [...own, ...above.filter((p) => comparable(p) && !own.some((f) => f.field_path === p.field_path)).map((p) => ({ ...p, label_name: `${p.label_name || p.param_name} (${t('form')})` }))];
  const choices = choicesOf(all);
  const targets = (target?.params ?? []).filter(comparable);

  const rules = Array.isArray(config.rules) ? (config.rules as FieldRule[]) : [];
  const save = (next: FieldRule[]) => {
    const { rules: _old, ...rest } = config;
    const out = next.length ? { ...rest, rules: next } : rest;
    onChange(Object.keys(out).length ? JSON.stringify(out, null, 2) : '');
  };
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
        const values = Object.entries(rule.values ?? {});
        const setValues = (next: [string, string][]) => setRule(i, { values: Object.fromEntries(next) });
        const unused = targets.filter((p) => !p.is_primary && !values.some(([f]) => f === p.field_path));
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
                <ValueInput value={rule.value ?? ''} fields={choices} of={targets.find((p) => p.field_path === rule.field)} onChange={(value) => setRule(i, { value })} />
              </div>
            )}
            {rule.type === 'set' && <ValueInput value={rule.value ?? ''} fields={choices} of={{ data_type: param.data_type, json_config: config }} onChange={(value) => setRule(i, { value })} />}
            {rule.type === 'add_line' && (
              <div className="space-y-2">
                {values.map(([field, value], j) => (
                  <div key={field} className="flex items-center gap-2">
                    <span className="w-28 shrink-0 truncate text-sm text-secondary">{choicesOf(targets).find((c) => c.value === field)?.label ?? field}</span>
                    <ValueInput value={value} fields={choices} of={targets.find((p) => p.field_path === field)} onChange={(v) => setValues(values.map((e, k) => (k === j ? [field, v] : e)))} />
                    <IconAction icon={Trash01} danger label={t('Remove this value')} onPress={() => setValues(values.filter((_, k) => k !== j))} />
                  </div>
                ))}
                {unused.length > 0 && (
                  <NativeSelect
                    size="sm"
                    aria-label={t('Fill in a field of the line')}
                    value=""
                    onChange={(e) => setValues([...values, [e.target.value, '']])}
                    options={[{ value: '', label: t('Fill in a field of the line…') }, ...choicesOf(unused)]}
                  />
                )}
              </div>
            )}

            <div className="space-y-2">
              {when.map((c, j) => {
                const noValue = c.op === 'empty' || c.op === 'not_empty';
                return (
                  <div key={j} className="flex flex-wrap items-center gap-2">
                    <span className="w-10 shrink-0 text-sm text-tertiary">{j === 0 ? t('When') : t('and')}</span>
                    <NativeSelect
                      size="sm"
                      className="@lg:w-36"
                      aria-label={t('Field')}
                      value={c.field}
                      onChange={(e) => setCondition(j, { field: e.target.value, value: '' })}
                      options={[{ value: '', label: t('Pick a field…') }, ...keeping(choices, c.field)]}
                    />
                    <NativeSelect size="sm" className="@lg:w-28" aria-label={t('Condition')} value={c.op} onChange={(e) => setCondition(j, { op: e.target.value as RuleCondition['op'] })} options={RULE_OPS.map((op) => ({ value: op, label: t(OP_NAMES[op]) }))} />
                    {!noValue && <ValueInput value={c.value ?? ''} fields={choices} of={all.find((f) => f.field_path === c.field)} onChange={(value) => setCondition(j, { value })} />}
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
