import { useRef, useState, type FormEvent } from 'react';
import { Copy01, DotsHorizontal, Edit01, Trash01 } from '@untitledui/icons';
import { ComboField } from '../components/ComboField';
import { ContextMenu, type MenuPoint } from '../components/ContextMenu';
import { ConfirmDialog, Modal } from '../components/Modal';
import { Alert } from '../components/ui';
import { ApiError } from '../lib/api';
import { dataApi, type PivotLayout, type PivotVersion } from '../lib/dataApi';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { Toggle } from '@/components/base/toggle/toggle';
import { SaveButton } from '@/components/SaveButton';
import { t } from '@/i18n';

/** The versions of a pivot (backend: MetaPivot): picking one, saving the layout as one, sharing, renaming and deleting. */
export function PivotVersions({
  metaId,
  versions,
  canDefault,
  picked,
  changed,
  layout,
  onPick,
  onSaved,
  onDeleted,
}: {
  metaId: number;
  versions: PivotVersion[];
  /** This person may choose the version everyone starts with. */
  canDefault: boolean;
  picked: PivotVersion | undefined;
  /** The layout is no longer the picked version's. */
  changed: boolean;
  layout: PivotLayout;
  onPick: (version: PivotVersion | undefined) => void;
  onSaved: (version: PivotVersion) => void;
  onDeleted: (id: number) => void;
}) {
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [editing, setEditing] = useState<PivotVersion | 'new' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const more = useRef<HTMLSpanElement>(null);
  const saves = !!picked?.can_edit && changed;

  // A write that fails opens the error dialog by itself (lib/api).
  async function work(run: () => Promise<void>) {
    setBusy(true);
    try {
      await run();
    } catch {
      // Told already.
    } finally {
      setBusy(false);
      setDeleting(false);
    }
  }

  return (
    <div role="group" aria-label={t('Version')}>
      <p className="mb-1 text-xs font-medium text-tertiary">{t('Version')}</p>
      <div className="flex flex-wrap items-center gap-2">
        {versions.length > 0 && (
          <div className="w-52">
            {/* A new box when the versions change: it would search a just saved one by the old one's name, and lose it. */}
            <ComboField
              key={versions.map((v) => `${v.id}:${v.name}`).join()}
              size="sm"
              aria-label={t('Pivot version')}
              placeholder={t('Choose a version…')}
              items={versions.map((v) => ({ id: String(v.id), label: v.by ? `${v.name} (${v.by})` : v.name }))}
              value={picked ? String(picked.id) : ''}
              onChange={(id) => onPick(versions.find((v) => String(v.id) === id))}
            />
          </div>
        )}
        {saves ? (
          <SaveButton size="sm" color="secondary" isLoading={busy} onPress={() => work(async () => onSaved(await dataApi.savePivotVersion(metaId, picked.id, { layout })))}>
            {t('Save changes')}
          </SaveButton>
        ) : (
          (!picked || changed) && (
            <Button size="sm" color="secondary" onPress={() => setEditing('new')}>
              {t('Save as a version…')}
            </Button>
          )
        )}
        {picked?.can_edit && (
          <span ref={more} className="inline-flex">
            <Button
              size="sm"
              color="tertiary"
              iconLeading={DotsHorizontal}
              aria-label={t('More actions for {name}', { name: picked.name })}
              aria-haspopup="menu"
              aria-expanded={!!menu}
              onPress={() => {
                const r = more.current!.getBoundingClientRect();
                setMenu(menu ? null : { x: r.left, y: r.bottom + 4 });
              }}
            />
          </span>
        )}
      </div>

      {menu && picked && (
        <ContextMenu
          at={menu}
          anchor={more}
          title={picked.name}
          onClose={() => setMenu(null)}
          entries={[
            { key: 'new', label: t('Save as a version…'), icon: Copy01, onSelect: () => setEditing('new') },
            { key: 'edit', label: t('Name and sharing…'), icon: Edit01, onSelect: () => setEditing(picked) },
            { key: 'delete', label: t('Delete'), icon: Trash01, danger: true, onSelect: () => setDeleting(true) },
          ]}
        />
      )}
      {editing && (
        <VersionDialog
          metaId={metaId}
          version={editing === 'new' ? null : editing}
          layout={layout}
          canDefault={canDefault}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            setEditing(null);
            onSaved(saved);
          }}
        />
      )}
      {deleting && picked && (
        <ConfirmDialog
          title={t('Delete this version?')}
          message={
            picked.is_shared
              ? t('"{name}" will be removed for everyone. This can\'t be undone.', { name: picked.name })
              : t('"{name}" will be removed. This can\'t be undone.', { name: picked.name })
          }
          confirmLabel={t('Delete')}
          busy={busy}
          onConfirm={() =>
            work(async () => {
              await dataApi.deletePivotVersion(metaId, picked.id);
              onDeleted(picked.id);
            })
          }
          onCancel={() => setDeleting(false)}
        />
      )}
    </div>
  );
}

function VersionDialog({
  metaId,
  version,
  layout,
  canDefault,
  onClose,
  onSaved,
}: {
  metaId: number;
  /** null: the layout is saved as a new one. */
  version: PivotVersion | null;
  layout: PivotLayout;
  canDefault: boolean;
  onClose: () => void;
  onSaved: (version: PivotVersion) => void;
}) {
  const [name, setName] = useState(version?.name ?? '');
  const [shared, setShared] = useState(version?.is_shared ?? false);
  const [first, setFirst] = useState(version?.is_default ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const input = { name: name.trim(), is_shared: shared, ...(canDefault && { is_default: shared && first }) };
    try {
      onSaved(version ? await dataApi.savePivotVersion(metaId, version.id, input) : await dataApi.addPivotVersion(metaId, { ...input, layout }));
    } catch (err) {
      setError(err instanceof ApiError ? err : null);
      setBusy(false);
    }
  }

  return (
    <Modal title={version ? t('Name and sharing') : t('Save as a version')} onClose={onClose} size="sm">
      <form onSubmit={onSubmit} className="space-y-5">
        {error && !error.errors?.name && <Alert>{error.message}</Alert>}
        <Input label={t('Name')} isRequired autoFocus maxLength={100} value={name} onChange={setName} placeholder={t('e.g. Sales by month')} isInvalid={!!error?.errors?.name} hint={error?.errors?.name?.[0]} />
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
