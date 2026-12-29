import { t } from '@/i18n';
import { ComboField } from '../../components/ComboField';
import type { MetaParam } from '../../lib/metaApi';
import { isLookupValue, useMetaDefs } from '../../render/definitions';

/** Fields that hold no single value a grid cell can show. */
const NOT_SHOWN = ['detail', 'subgrid', 'button', 'signature', 'singlefile', 'multifile', 'document'];

const nameOf = (p: Partial<MetaParam>) => p.label_name || p.param_name || p.field_path;

/** What a column takes over from the field it shows, so it is drawn the same; it can't be filtered by. */
const drawnLike = (p: MetaParam) => ({
  data_type: p.data_type,
  render_type: p.render_type,
  is_select: p.is_select,
  ref_meta_id: p.ref_meta_id,
  display_field: p.display_field,
  value_field: p.value_field,
  is_criteria: false,
  is_mandatory_criteria: false,
});

export type LookupValuePatch = { column_path: string | null } & Partial<ReturnType<typeof drawnLike>>;

/**
 * Makes a grid column show a value of the record another column looks up: "Supplier → Phone",
 * kept as column_path "supplier_id.phone" (backend: MetaParam::lookupValue).
 */
export function LookupValueSelect({ fields, value, size, onChange }: { fields: Partial<MetaParam>[]; value: string; size?: 'sm'; onChange: (patch: LookupValuePatch) => void }) {
  const lookups = fields.filter((f) => f.field_path && f.is_select && f.ref_meta_id && !isLookupValue(f));
  const { defs, error } = useMetaDefs(lookups.map((f) => f.ref_meta_id!));
  // The values are read from the looked-up meta's table, so one without a table has none to offer.
  const choices = lookups.flatMap((f, i) =>
    defs?.[i]?.meta.table_name
      ? defs[i].params.filter((p) => /^\w+$/.test(p.field_path) && !NOT_SHOWN.includes(p.data_type)).map((p) => ({ id: `${f.field_path}.${p.field_path}`, label: `${nameOf(f)} → ${nameOf(p)}`, group: nameOf(f), shown: p }))
      : [],
  );
  const kept = value && !choices.some((c) => c.id === value) ? [{ id: value, label: value }] : [];

  return (
    <ComboField
      // Made anew once the names are in: the box keeps the text it started with.
      key={String(!!defs)}
      label={t('Value from a lookup')}
      labelTooltip={t('Shows another value of the record a lookup column points at, e.g. the phone of the picked supplier. It is only shown: it cannot be sorted, filtered or totalled.')}
      isOptional
      placeholder={t("None: the column's own value")}
      size={size}
      value={value}
      onChange={(id) => {
        if (id === value) return;
        const picked = choices.find((c) => c.id === id);
        onChange({ column_path: id || null, ...(picked && drawnLike(picked.shown)) });
      }}
      hint={error ?? (lookups.length ? undefined : t('Add a lookup column to this grid first.'))}
      isLoading={!defs && !error}
      items={[...kept, ...choices]}
    />
  );
}
