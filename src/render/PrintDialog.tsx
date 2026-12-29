import { Modal } from '../components/Modal';
import { Alert } from '../components/ui';
import type { Meta } from '../lib/metaApi';
import { SkeletonPage } from '@/components/Skeletons';
import { t } from '@/i18n';
import { useMetaDef } from './definitions';
import { ReportView } from './ReportView';

/** Whether a record's menu offers Print: a model whose report settings are on (json_config.prints). */
export const printsRecords = (meta: Meta) => meta.type?.code === 'model' && meta.json_config?.prints === true;

/** One record as the document its model prints. */
export function PrintDialog({ metaId, recordId, name, onClose }: { metaId: number; recordId: string; name: string; onClose: () => void }) {
  const { def, error } = useMetaDef(metaId);
  return (
    <Modal title={name ? t('Print {name}', { name }) : t('Print')} onClose={onClose} size="xl">
      {error ? <Alert>{error}</Alert> : def ? <ReportView def={def} recordId={recordId} /> : <SkeletonPage className="h-96" />}
    </Modal>
  );
}
