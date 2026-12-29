import { useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { Alert } from '../components/ui';
import { ApiError } from '../lib/api';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { Toggle } from '@/components/base/toggle/toggle';
import { SaveButton } from '@/components/SaveButton';
import { t } from '@/i18n';

interface Kept {
  name: string;
  is_shared: boolean;
  is_default?: boolean;
}

/** The name of something a person keeps on a grid (a view, a pivot version), and whether others may use it. */
export function KeepDialog<T>({
  title,
  placeholder,
  kept,
  canDefault = false,
  save,
  onClose,
  onSaved,
}: {
  title: string;
  placeholder: string;
  /** null: a new one. */
  kept: Kept | null;
  /** Offers to make it the one everyone starts with. */
  canDefault?: boolean;
  save: (input: Kept) => Promise<T>;
  onClose: () => void;
  onSaved: (saved: T) => void;
}) {
  const [name, setName] = useState(kept?.name ?? '');
  const [shared, setShared] = useState(kept?.is_shared ?? false);
  const [first, setFirst] = useState(kept?.is_default ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await save({ name: name.trim(), is_shared: shared, ...(canDefault && { is_default: shared && first }) }));
    } catch (err) {
      setError(err instanceof ApiError ? err : null);
      setBusy(false);
    }
  }

  return (
    <Modal title={title} onClose={onClose} size="sm">
      <form onSubmit={onSubmit} className="space-y-5">
        {error && !error.errors?.name && <Alert>{error.message}</Alert>}
        <Input label={t('Name')} isRequired autoFocus maxLength={100} value={name} onChange={setName} placeholder={placeholder} isInvalid={!!error?.errors?.name} hint={error?.errors?.name?.[0]} />
        <Toggle label={t('Share with everyone')} hint={t('Everyone who can open these records can use it. Only you and designers can change it.')} isSelected={shared} onChange={setShared} />
        {canDefault && <Toggle label={t('Open with this version')} hint={t('For people who haven’t picked a layout of their own yet. It must be shared.')} isSelected={shared && first} isDisabled={!shared} onChange={setFirst} />}
        <div className="flex justify-end gap-3">
          <Button color="secondary" onPress={onClose}>
            {t('Cancel')}
          </Button>
          <SaveButton type="submit" isLoading={busy} isDisabled={!name.trim()}>
            {t('Save')}
          </SaveButton>
        </div>
      </form>
    </Modal>
  );
}
