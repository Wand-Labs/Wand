import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle, ClipboardCheck } from '@untitledui/icons';
import { ApiError } from '../../lib/api';
import { accessApi, type Role } from '../../lib/accessApi';
import { metaApi, type TestedMeta, type TestIssue } from '../../lib/metaApi';
import { useAuth } from '../../auth/AuthContext';
import { Modal } from '../../components/Modal';
import { Alert } from '../../components/ui';
import { Badge } from '@/components/base/badges/badges';
import { Button } from '@/components/base/buttons/button';
import { NativeSelect } from '@/components/base/select/select-native';
import { t } from '@/i18n';

const LEVELS = {
  error: { color: 'error', label: 'Problem' },
  warning: { color: 'warning', label: 'Check' },
  access: { color: 'blue', label: 'No access' },
} as const;

/** Tests an app (backend: AppTester) as it was last saved. */
export function TestAppButton({ appId }: { appId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" color="secondary" iconLeading={ClipboardCheck} onPress={() => setOpen(true)}>
        {t('Test app')}
      </Button>
      {open && <TestAppModal appId={appId} onClose={() => setOpen(false)} />}
    </>
  );
}

function TestAppModal({ appId, onClose }: { appId: number; onClose: () => void }) {
  const { isAdmin } = useAuth();
  const [roles, setRoles] = useState<Role[]>([]);
  const [role, setRole] = useState('');
  const [metas, setMetas] = useState<TestedMeta[]>([]);
  const [tested, setTested] = useState<{ meta: TestedMeta; issues: TestIssue[] }[]>([]);
  const [state, setState] = useState<'idle' | 'running' | 'done'>('idle');
  const [error, setError] = useState<string | null>(null);
  const closed = useRef(false);

  useEffect(() => {
    closed.current = false;
    if (isAdmin) accessApi.roles().then(setRoles, () => undefined);
    return () => {
      closed.current = true;
    };
  }, [isAdmin]);

  async function run() {
    setState('running');
    setError(null);
    setTested([]);
    setMetas([]);
    try {
      const list = await metaApi.appMetas(appId);
      setMetas(list);
      // One at a time: two tests saving into the same table would wait for each other.
      for (const meta of list) {
        if (closed.current) return;
        const issues = await metaApi.testMeta(appId, meta.id, role ? Number(role) : null).then(
          (r) => r.issues,
          (e): TestIssue[] => [{ level: 'error', message: e instanceof ApiError ? e.message : t('It could not be tested.') }],
        );
        setTested((before) => [...before, { meta, issues }]);
      }
      setState('done');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t('The app could not be tested.'));
      setState('idle');
    }
  }

  const found = tested.filter((x) => x.issues.length);
  const now = metas[tested.length];
  return (
    <Modal title={t('Test app')} description={t('Opens everything the app uses and saves, changes and deletes sample records. All of it is undone.')} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end gap-3">
          {isAdmin && (
            <NativeSelect
              label={t('Test as')}
              value={role}
              disabled={state === 'running'}
              onChange={(e) => setRole(e.target.value)}
              options={[{ value: '', label: t('Me') }, ...roles.filter((r) => r.code !== 'admin').map((r) => ({ value: String(r.id), label: r.name }))]}
            />
          )}
          <Button size="md" isLoading={state === 'running'} showTextWhileLoading onPress={run}>
            {state === 'done' ? t('Test again') : t('Start test')}
          </Button>
        </div>
        {error && <Alert>{error}</Alert>}
        {state !== 'idle' && (
          <p role="status" className="text-sm text-tertiary">
            {state === 'running'
              ? now
                ? t('Testing {name} ({n} of {total})…', { name: now.name, n: tested.length + 1, total: metas.length })
                : t('Testing…')
              : t('{total} tested, {n} with something to look at.', { total: tested.length, n: found.length })}
          </p>
        )}
        {state === 'done' && !found.length && (
          <p className="flex items-center gap-2 text-sm font-medium text-success-primary">
            <CheckCircle className="size-5" aria-hidden="true" />
            {t('Everything works.')}
          </p>
        )}
        {found.length > 0 && (
          <ul className="space-y-4">
            {found.map(({ meta, issues }) => (
              <li key={meta.id}>
                {/* A new tab, so the list stays, and the studio's unsaved changes with it. */}
                <Link to={`/metas/${meta.id}`} target="_blank" className="text-sm font-semibold text-brand-secondary hover:underline">
                  {meta.name}
                </Link>
                <span className="ml-2 text-sm text-quaternary">{meta.type}</span>
                <ul className="mt-1.5 space-y-1.5">
                  {issues.map((issue, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-secondary">
                      <Badge type="pill-color" color={LEVELS[issue.level].color} size="sm" className="shrink-0">
                        {t(LEVELS[issue.level].label)}
                      </Badge>
                      <span className="min-w-0 break-words">{issue.message}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <p className="text-xs text-tertiary">{t('Not tested: form scripts, files and outside services. "Check" may be right as it is, such as a form refusing sample values.')}</p>
      </div>
    </Modal>
  );
}
