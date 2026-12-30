import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from '@untitledui/icons';
import { Alert } from '../../components/ui';
import { Button } from '@/components/base/buttons/button';
import { metaApi, type Meta, type MetaInput, type MetaOption } from '../../lib/metaApi';
import { ApiError } from '../../lib/api';
import { clearRenderCache } from '../../render/definitions';
import { MetaLookupField, metaChoices } from './MetaLookupField';
import { t } from '@/i18n';

/** The workflow a model's records move through (its ref_meta_id): picked, or made here for its table. */
export function ModelWorkflowPanel({ meta, options, onSaved }: { meta: Meta; options: MetaOption[]; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(pick: () => Promise<number | null>) {
    setBusy(true);
    setError(null);
    try {
      await metaApi.update(meta.id, { ref_meta_id: await pick() } as MetaInput);
      clearRenderCache();
      onSaved();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('The settings could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  const make = () =>
    save(async () => {
      const type = (await metaApi.types()).find((x) => x.code === 'workflow');
      const made = await metaApi.create({ code: `${meta.code}_workflow`, name: t('{name} workflow', { name: meta.name }), type_id: type?.id, table_name: meta.table_name, is_active: true } as MetaInput);
      return made.id;
    });

  return (
    <section aria-label={t('Workflow')} className="space-y-4 rounded-xl bg-primary px-4 py-5 shadow-md sm:px-5 dark:shadow-[0_4px_16px_-4px_rgb(255_255_255/0.07)]">
      <div>
        <h2 className="text-lg font-semibold text-primary">{t('Workflow')}</h2>
        <p className="mt-0.5 max-w-prose text-sm text-tertiary">{t('The statuses its records move through. After choosing one, use Apply to database under Table: it adds the status column.')}</p>
      </div>
      {error && <Alert>{error}</Alert>}
      <MetaLookupField
        aria-label={t('Workflow')}
        placeholder={t('Choose a workflow…')}
        value={meta.ref_meta_id ? String(meta.ref_meta_id) : ''}
        onChange={(v) => save(async () => (v ? Number(v) : null))}
        items={metaChoices(options.filter((o) => o.type === 'workflow'))}
      />
      {meta.ref_meta_id ? (
        <Link className="text-sm font-semibold text-brand-secondary underline" to={`/metas/${meta.ref_meta_id}`}>
          {t('Set its statuses and moves')}
        </Link>
      ) : (
        <Button size="sm" color="secondary" iconLeading={Plus} isLoading={busy} showTextWhileLoading onPress={make}>
          {t('New workflow')}
        </Button>
      )}
    </section>
  );
}
