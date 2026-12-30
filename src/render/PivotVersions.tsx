import { useRef, useState } from 'react';
import { Copy01, DotsHorizontal, Edit01, Trash01 } from '@untitledui/icons';
import { ComboField } from '../components/ComboField';
import { ContextMenu, type MenuPoint } from '../components/ContextMenu';
import { ConfirmDialog } from '../components/Modal';
import { dataApi, type PivotLayout, type PivotVersion } from '../lib/dataApi';
import { Button } from '@/components/base/buttons/button';
import { SaveButton } from '@/components/SaveButton';
import { t } from '@/i18n';
import { KeepDialog } from './KeepDialog';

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
        <KeepDialog
          title={editing === 'new' ? t('Save as a version') : t('Name and sharing')}
          placeholder={t('e.g. Sales by month')}
          kept={editing === 'new' ? null : editing}
          canDefault={canDefault}
          save={(input) => (editing === 'new' ? dataApi.addPivotVersion(metaId, { ...input, layout }) : dataApi.savePivotVersion(metaId, editing.id, input))}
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
