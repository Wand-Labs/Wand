import { useEffect, useRef, useState } from 'react';
import type { DataRow } from '../lib/dataApi';
import type { MetaParam } from '../lib/metaApi';
import { Alert } from '../components/ui';
import { Tag, TagGroup, TagList } from '@/components/base/tags/tags';
import { t } from '@/i18n';
import { lookupOption } from './definitions';
import { LookupField } from './LookupField';

/** A record a connector field connects, as the API gives it (App\Support\Connections). */
export interface Connected {
  id: number;
  label: string;
}

export const isConnector = (p: { data_type: string }) => p.data_type === 'connector';

/** A connector field's records: the API's list, or that list as the JSON a form holds. */
export function connectedOf(value: unknown): Connected[] {
  if (typeof value === 'string') {
    try {
      value = value ? JSON.parse(value) : [];
    } catch {
      return [];
    }
  }
  return Array.isArray(value) ? value.filter((x): x is Connected => !!x && typeof x === 'object' && 'id' in x) : [];
}

interface PickerProps {
  /** The lookup its records come from. */
  param: MetaParam;
  isDisabled?: boolean;
  label: string;
  labelTooltip?: string;
  isRequired?: boolean;
  isInvalid?: boolean;
  hint?: string;
}

/**
 * Several records in one field: search them or tick several in the browse dialog; each joins the
 * tags below, whose cross takes it out. picked: by an id of the caller's.
 */
export function TagPicker({ picked, onAdd, onRemove, placeholder, tagsLabel, isDisabled, ...field }: PickerProps & { picked: { id: string; label: string }[]; onAdd: (rows: DataRow[]) => void; onRemove: (id: string) => void; placeholder: string; tagsLabel: string }) {
  // Each pick starts the search over, empty and closed, with the cursor still in it.
  const [picks, setPicks] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picks) box.current?.querySelector('input')?.focus();
  }, [picks]);

  return (
    <div ref={box} className="space-y-2">
      <LookupField
        key={picks}
        {...field}
        canAdd
        // The box is empty between picks: what is picked fills the field in.
        isRequired={field.isRequired && !picked.length}
        value=""
        placeholder={placeholder}
        isDisabled={isDisabled}
        onChange={(_, row) => {
          if (!row) return;
          onAdd([row]);
          setPicks((n) => n + 1);
        }}
        onPickMany={onAdd}
      />
      {picked.length > 0 && (
        <TagGroup label={tagsLabel} size="md">
          <TagList className="flex flex-wrap gap-1.5">
            {picked.map((r) => (
              <Tag key={r.id} id={r.id} onClose={isDisabled ? undefined : () => onRemove(r.id)}>
                {r.label}
              </Tag>
            ))}
          </TagList>
        </TagGroup>
      )}
    </div>
  );
}

/** A connector param in a form: its tags are the records it connects, saved with the form. */
export function ConnectorField({ value, onChange, ...field }: PickerProps & { value: string; onChange: (value: string) => void }) {
  const { param } = field;
  if (!param.ref_meta_id) return <Alert>{t('Set what “{name}” refers to: the meta whose records it connects.', { name: field.label })}</Alert>;

  const records = connectedOf(value);
  const set = (next: Connected[]) => onChange(next.length ? JSON.stringify(next) : '');
  return (
    <TagPicker
      {...field}
      picked={records.map((r) => ({ id: String(r.id), label: r.label }))}
      placeholder={t('Search to connect…')}
      tagsLabel={t('Connected to {name}', { name: field.label })}
      onAdd={(rows) => {
        const added = rows.map((row) => ({ id: Number(row.id), label: lookupOption(row, param).label })).filter((x) => !records.some((r) => r.id === x.id));
        if (added.length) set([...records, ...added]);
      }}
      onRemove={(id) => set(records.filter((r) => String(r.id) !== id))}
    />
  );
}
