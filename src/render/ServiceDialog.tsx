import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Modal } from '../components/Modal';
import { ComboField } from '../components/ComboField';
import { SkeletonList } from '../components/Skeletons';
import { Alert } from '../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { ApiError } from '../lib/api';
import { dataApi, type ServiceResult } from '../lib/dataApi';
import type { MetaAction } from '../lib/metaApi';
import { t } from '@/i18n';

/**
 * A service button at work (backend: App\Support\ServiceActions): it runs at once on the picked
 * record, asks for what it needs first (a text, one of a list, a file), then says how it went.
 */
export function ServiceDialog({
  action,
  gridId,
  recordId,
  rowName,
  onClose,
}: {
  action: MetaAction;
  gridId: number;
  recordId: string | null;
  rowName: string;
  /** ran: it did something (or tried to), so the grid is loaded again. */
  onClose: (ran: boolean) => void;
}) {
  const [result, setResult] = useState<ServiceResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [ran, setRan] = useState(false);
  const [answer, setAnswer] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [searching, setSearching] = useState(false);
  const searchTimer = useRef<number | undefined>(undefined);
  // Only the latest search's answer is shown.
  const searchRound = useRef(0);
  const started = useRef(false);

  async function send(input: { answer?: string; file?: File }) {
    setBusy(true);
    setError(null);
    try {
      const next = await dataApi.runService(gridId, action.id, { id: recordId, ...input });
      setResult(next);
      if (!next.ask) setRan(true);
    } catch (err) {
      // A failed call is kept on the record (its last error).
      setRan(true);
      setError(err instanceof ApiError ? err.message : t('It could not be done.'));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    // Once per opening, also when React runs effects twice in development.
    if (!started.current) {
      started.current = true;
      void send({});
    }
    return () => window.clearTimeout(searchTimer.current);
  }, []);

  function search(text: string) {
    window.clearTimeout(searchTimer.current);
    // Picking a choice writes its name in the box; that isn't a search.
    if (result?.ask?.options?.some((o) => o.label === text)) return;
    const round = ++searchRound.current;
    searchTimer.current = window.setTimeout(async () => {
      setSearching(true);
      try {
        const next = await dataApi.runService(gridId, action.id, { id: recordId, search: text.trim() });
        if (round === searchRound.current && next.ask) setResult(next);
      } catch (err) {
        if (round === searchRound.current) setError(err instanceof ApiError ? err.message : t('It could not be done.'));
      } finally {
        if (round === searchRound.current) setSearching(false);
      }
    }, 300);
  }

  const ask = result?.ask;
  const missing = !!ask?.required && (ask.type === 'file' ? !file : !answer.trim());

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!missing) void send(ask?.type === 'file' ? { file: file ?? undefined } : { answer: answer.trim() });
  }

  return (
    <Modal title={rowName && action.needs_row ? `${action.label} · ${rowName}` : action.label} onClose={() => onClose(ran)} size="sm">
      <form onSubmit={onSubmit} className="space-y-5">
        {error && <Alert>{error}</Alert>}
        {ask ? (
          ask.type === 'pick' ? (
            <ComboField label={ask.label} hint={ask.hint ?? undefined} isRequired={ask.required} items={ask.options ?? []} value={answer} onChange={setAnswer} onSearch={search} isLoading={searching} />
          ) : ask.type === 'file' ? (
            <label className="block space-y-1.5 text-sm">
              <span className="block font-medium text-secondary">{ask.label}</span>
              <input
                type="file"
                accept=".xlsx,.csv,.txt"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="block w-full rounded-lg bg-primary text-sm text-secondary ring-1 ring-primary ring-inset outline-focus-ring file:mr-3 file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-sm file:font-semibold file:text-secondary focus-visible:outline-2"
              />
              {ask.hint && <span className="block text-tertiary">{ask.hint}</span>}
            </label>
          ) : (
            <Input label={ask.label} hint={ask.hint ?? undefined} isRequired={ask.required} value={answer} onChange={setAnswer} autoFocus />
          )
        ) : result?.message && !error ? (
          <p role="status" className="text-sm text-secondary">
            {result.message}
          </p>
        ) : (
          busy && <SkeletonList rows={1} />
        )}
        <div className="flex justify-end gap-3">
          <Button type="button" color="secondary" onPress={() => onClose(ran)}>
            {ask && !ran ? t('Cancel') : t('Close')}
          </Button>
          {ask ? (
            <Button type="submit" isLoading={busy} isDisabled={missing}>
              {action.label}
            </Button>
          ) : (
            error && (
              <Button type="button" isLoading={busy} onPress={() => void send({})}>
                {t('Try again')}
              </Button>
            )
          )}
        </div>
      </form>
    </Modal>
  );
}
