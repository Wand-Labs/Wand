import { useEffect, useState } from 'react';
import { ApiError } from '../lib/api';
import { dataApi } from '../lib/dataApi';
import type { MetaAction, MetaParam } from '../lib/metaApi';
import { Modal } from '../components/Modal';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { SaveButton } from '@/components/SaveButton';
import { SkeletonList } from '@/components/Skeletons';
import { t } from '@/i18n';
import { connectedOf, ConnectorField } from './ConnectorField';

/** A connector button at work: the records its row is connected to, to add to or take from (backend: App\Support\Connections). */
export function ConnectDialog({ action, recordId, rowName, onClose }: { action: MetaAction; recordId: string; rowName: string; onClose: (saved: boolean) => void }) {
  const [value, setValue] = useState<string | null>(null);
  const [displayAs, setDisplayAs] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    dataApi.connections(action.grid_meta_id, action.id, recordId).then(
      (r) => {
        if (!live) return;
        setDisplayAs(r.display_as);
        setValue(r.records.length ? JSON.stringify(r.records) : '');
      },
      (err) => live && setError(err instanceof ApiError ? err.message : t('These records could not be loaded.')),
    );
    return () => {
      live = false;
    };
  }, [action, recordId]);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await dataApi.connect(action.grid_meta_id, action.id, recordId, connectedOf(value).map((r) => r.id));
      onClose(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t('It could not be done.'));
      setBusy(false);
    }
  }

  return (
    <Modal title={rowName ? `${action.label} · ${rowName}` : action.label} onClose={() => onClose(false)} size="md">
      <div className="space-y-5">
        {error && <Alert>{error}</Alert>}
        {value !== null ? (
          <ConnectorField
            param={{ data_type: 'connector', ref_meta_id: action.form_meta_id, field_path: '', display_as: displayAs, json_config: null } as MetaParam}
            label={action.form?.name ?? t('Records')}
            value={value}
            onChange={setValue}
          />
        ) : (
          !error && <SkeletonList rows={1} />
        )}
        <div className="flex justify-end gap-3">
          <Button color="secondary" onPress={() => onClose(false)}>
            {t('Cancel')}
          </Button>
          <SaveButton isLoading={busy} isDisabled={value === null} onPress={save}>
            {t('Save')}
          </SaveButton>
        </div>
      </div>
    </Modal>
  );
}
