import { useEffect, useState } from 'react';
import { ComboField } from '../../components/ComboField';
import { chartApi, type Aggregate, type ChartColumn, type ChartConfig, type ChartType } from '../../lib/chartApi';
import { t } from '@/i18n';

const TYPES: [ChartType, string][] = [['column', 'Columns'], ['bar', 'Bars'], ['line', 'Line'], ['area', 'Area'], ['pie', 'Pie'], ['donut', 'Donut'], ['kpi', 'Figure'], ['table', 'Table']];
const AGGREGATES: [Aggregate, string][] = [['count', 'Count'], ['sum', 'Sum'], ['avg', 'Average'], ['min', 'Lowest'], ['max', 'Highest']];
const PERIODS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
const items = (list: string[][]) => list.map(([id, label]) => ({ id, label: t(label) }));

/** What a person changes on a grid's chart for themselves: its kind, grouping and value. The rest stays as the builder made it. */
export function ChartControls({ metaId, config, onChange }: { metaId: number; config: ChartConfig; onChange: (config: ChartConfig) => void }) {
  const [columns, setColumns] = useState<ChartColumn[]>([]);
  useEffect(() => {
    let live = true;
    chartApi.columns(metaId).then((c) => live && setColumns(c), () => undefined);
    return () => {
      live = false;
    };
  }, [metaId]);
  if (!columns.length) return null;

  const type = config.type ?? 'column';
  const [first = { agg: 'count' as Aggregate }, ...rest] = config.measures ?? [];
  const numbers = columns.filter((c) => c.kind === 'number');
  const named = (list: ChartColumn[]) => list.map((c) => ({ id: c.name, label: c.label ?? c.name }));
  // A new value has another name than the builder's.
  const measure = (next: { agg: Aggregate; column?: string | null }) => onChange({ ...config, measures: [next, ...rest] });

  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3 pb-3">
      <Part label={t('Chart type')}>
        <ComboField size="sm" aria-label={t('Chart type')} items={items(TYPES)} value={type} onChange={(v) => v && onChange({ ...config, type: v as ChartType, ...(v === 'kpi' && { split: null }) })} />
      </Part>
      {type !== 'kpi' && (
        <Part label={t('Group by')}>
          <ComboField
            size="sm"
            aria-label={t('Group by')}
            placeholder={t('Automatic')}
            items={named(columns)}
            value={config.x ?? ''}
            onChange={(x) => onChange({ ...config, x: x || null, x_lookup: null, bucket: columns.find((c) => c.name === x)?.kind === 'date' ? 'month' : null })}
          />
          {config.x && columns.find((c) => c.name === config.x)?.kind === 'date' && (
            <ComboField size="sm" aria-label={t('Dates by')} items={items(PERIODS)} value={config.bucket ?? ''} placeholder={t('Each date as it is')} onChange={(b) => onChange({ ...config, bucket: (b || null) as ChartConfig['bucket'] })} />
          )}
        </Part>
      )}
      <Part label={t('Value')}>
        <ComboField
          size="sm"
          aria-label={t('What to show')}
          items={items(AGGREGATES.filter(([a]) => a === 'count' || numbers.length > 0))}
          value={first.agg}
          onChange={(agg) => agg && measure({ agg: agg as Aggregate, column: agg === 'count' ? null : (numbers.find((c) => c.name === first.column) ?? numbers[0]).name })}
        />
        {first.agg !== 'count' && (
          <ComboField size="sm" aria-label={t('Value column')} items={named(numbers)} value={first.column ?? ''} onChange={(column) => column && measure({ agg: first.agg, column })} />
        )}
      </Part>
    </div>
  );
}

function Part({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <p className="mb-1 text-xs font-medium text-tertiary">{label}</p>
      <div className="flex flex-wrap gap-2 *:w-40">{children}</div>
    </div>
  );
}
