import { useRef, useState } from 'react';
import { Check, ChevronDown, Edit01, FlipBackward, Plus, Save01, Trash01, User01, Users01 } from '@untitledui/icons';
import { ContextMenu, type MenuPoint } from '../components/ContextMenu';
import { ConfirmDialog } from '../components/Modal';
import { savedViewApi, sameView, type SavedView, type SavedViewConfig } from '../lib/savedViewApi';
import { Button } from '@/components/base/buttons/button';
import { t } from '@/i18n';
import { KeepDialog } from './KeepDialog';

/** A grid's "My views" button: opening a view someone kept, and keeping how the grid looks now as one. */
export function OwnViews({
  metaId,
  views,
  picked,
  current,
  onPick,
  onViews,
}: {
  metaId: number;
  views: SavedView[];
  picked: SavedView | undefined;
  /** How the grid looks now. */
  current: SavedViewConfig;
  /** null: back to the grid as it is without a view. keep: the grid already looks like it. */
  onPick: (view: SavedView | null, keep?: boolean) => void;
  onViews: (views: SavedView[]) => void;
}) {
  const [menu, setMenu] = useState<MenuPoint | null>(null);
  const [editing, setEditing] = useState<SavedView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SavedView | null>(null);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLSpanElement>(null);
  const changed = !!picked && !sameView(picked.config, current);
  const put = (saved: SavedView) => onViews([...views.filter((v) => v.id !== saved.id), saved].sort((a, b) => a.name.localeCompare(b.name)));

  // A write that fails opens the error dialog by itself (lib/api).
  async function work(run: () => Promise<void>) {
    setBusy(true);
    try {
      await run();
    } catch {
      // Told already.
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  return (
    <>
      <span ref={button} className="relative inline-flex min-w-0">
        <Button
          size="sm"
          color="secondary"
          iconTrailing={ChevronDown}
          isLoading={busy}
          showTextWhileLoading
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onPress={() => {
            const r = button.current!.getBoundingClientRect();
            setMenu(menu ? null : { x: r.left, y: r.bottom + 4 });
          }}
        >
          <span className="block max-w-40 truncate">{picked?.name ?? t('My views')}</span>
        </Button>
        {changed && <span title={t('Changed since it was saved')} className="pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full bg-brand-solid ring-2 ring-bg-primary" />}
      </span>

      {menu && (
        <ContextMenu
          at={menu}
          anchor={button}
          title={t('My views')}
          onClose={() => setMenu(null)}
          entries={[
            ...views.map((v) => ({
              key: `v${v.id}`,
              label: v.name,
              icon: v.id === picked?.id ? Check : v.is_shared ? Users01 : User01,
              hint: v.by ?? undefined,
              onSelect: () => onPick(v),
            })),
            { key: 's1', separator: true as const },
            ...(changed && picked.can_edit
              ? [{ key: 'save', label: t('Save changes to {name}', { name: picked.name }), icon: Save01, onSelect: () => void work(async () => put(await savedViewApi.save(metaId, picked.id, { config: current }))) }]
              : []),
            { key: 'new', label: t('Add a view…'), icon: Plus, onSelect: () => setEditing('new') },
            ...(picked ? [{ key: 'none', label: t('Back to the usual view'), icon: FlipBackward, onSelect: () => onPick(null) }] : []),
            { key: 's2', separator: true as const },
            ...(picked?.can_edit
              ? [
                  { key: 'edit', label: t('Name and sharing…'), icon: Edit01, onSelect: () => setEditing(picked) },
                  { key: 'delete', label: t('Delete'), icon: Trash01, danger: true, onSelect: () => setDeleting(picked) },
                ]
              : []),
          ]}
        />
      )}
      {editing && (
        <KeepDialog
          title={editing === 'new' ? t('Add a view') : t('Name and sharing')}
          placeholder={t('e.g. My open orders')}
          kept={editing === 'new' ? null : editing}
          save={(input) => (editing === 'new' ? savedViewApi.add(metaId, { ...input, config: current }) : savedViewApi.save(metaId, editing.id, input))}
          onClose={() => setEditing(null)}
          onSaved={(saved) => {
            put(saved);
            if (editing === 'new') onPick(saved, true);
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={t('Delete this view?')}
          message={
            deleting.is_shared
              ? t('"{name}" will be removed for everyone. This can\'t be undone.', { name: deleting.name })
              : t('"{name}" will be removed. This can\'t be undone.', { name: deleting.name })
          }
          confirmLabel={t('Delete')}
          busy={busy}
          onConfirm={() =>
            work(async () => {
              await savedViewApi.remove(metaId, deleting.id);
              onViews(views.filter((v) => v.id !== deleting.id));
              onPick(null);
            })
          }
          onCancel={() => setDeleting(null)}
        />
      )}
    </>
  );
}
