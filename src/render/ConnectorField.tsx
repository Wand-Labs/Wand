import { useEffect, useRef, useState } from 'react';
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

/**
 * A connector param in a form: search its meta's records or tick several in the browse dialog;
 * each joins the tags below, whose cross disconnects it. Saved with the form.
 */
export function ConnectorField({
  param,
  value,
  onChange,
  isDisabled,
  ...field
}: {
  param: MetaParam;
  value: string;
  onChange: (value: string) => void;
  isDisabled?: boolean;
  label: string;
  labelTooltip?: string;
  isRequired?: boolean;
  isInvalid?: boolean;
  hint?: string;
}) {
  // Each pick starts the search over, empty and closed, with the cursor still in it.
  const [picks, setPicks] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (picks) box.current?.querySelector('input')?.focus();
  }, [picks]);

  if (!param.ref_meta_id) return <Alert>{t('Set what “{name}” refers to: the meta whose records it connects.', { name: field.label })}</Alert>;

  const records = connectedOf(value);
  const set = (next: Connected[]) => onChange(next.length ? JSON.stringify(next) : '');
  const connect = (rows: Record<string, unknown>[]) => {
    const added = rows.map((row) => ({ id: Number(row.id), label: lookupOption(row, param).label })).filter((x) => !records.some((r) => r.id === x.id));
    if (added.length) set([...records, ...added]);
  };

  return (
    <div ref={box} className="space-y-2">
      <LookupField
        key={picks}
        {...field}
        // The box is empty between picks: what is connected fills the field in.
        isRequired={field.isRequired && !records.length}
        param={param}
        value=""
        placeholder={t('Search to connect…')}
        isDisabled={isDisabled}
        onChange={(_, row) => {
          if (!row) return;
          connect([row]);
          setPicks((n) => n + 1);
        }}
        onPickMany={connect}
      />
      {records.length > 0 && (
        <TagGroup label={t('Connected to {name}', { name: field.label })} size="md">
          <TagList className="flex flex-wrap gap-1.5">
            {records.map((r) => (
              <Tag key={r.id} id={String(r.id)} onClose={isDisabled ? undefined : () => set(records.filter((x) => x.id !== r.id))}>
                {r.label}
              </Tag>
            ))}
          </TagList>
        </TagGroup>
      )}
    </div>
  );
}
