import { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash01, XClose } from '@untitledui/icons';
import type { Meta, MetaOption, MetaParam } from '../../lib/metaApi';
import { structureApi, type StructurePlan } from '../../lib/structureApi';
import { ConfirmDialog } from '../../components/Modal';
import { Alert, IconAction } from '../../components/ui';
import { Button } from '@/components/base/buttons/button';
import { Input } from '@/components/base/input/input';
import { NativeSelect } from '@/components/base/select/select-native';
import { Toggle } from '@/components/base/toggle/toggle';
import { SaveButton } from '@/components/SaveButton';
import { t } from '@/i18n';
import { optionsOf, useGridWorkflow, useMetaDef } from '../../render/definitions';
import { FilterField } from '../../render/GridFilters';
import { statusColumn } from '../../render/GridView';
import { MODEL_VIEWS, modelTabsOf, modelViewsOf, viewsFor, type ModelTab, type ModelViewId } from '../../render/ModelView';
import { OPENABLE } from '../studio/tree';
import { ChartDesigner } from './ChartDesigner';
import { DocumentDesigner } from './DocumentDesigner';
import { MetaLookupField, metaChoices } from './MetaLookupField';
import { CalendarSettingsPanel, MapSettingsPanel, Panel, POSITION_LABELS, saveConfig, saveView, TabsSettingsPanel, useSaving, viewConfigOf } from './MetaSettings';
import { SettingRow } from './SettingRow';

/** A tab being edited; key tells rows apart while they move. */
type Draft = ModelTab & { key: number };

/** Field types a tab can keep to one exact value. */
const VALUE_TYPES = ['string', 'integer', 'decimal', 'boolean', 'date'];
/** Types that list records, which a tab's values can narrow. */
const LISTS = ['datagrid', 'model', 'calendar', 'gantt', 'map', 'statement'];

/** The tabs a model opens with (json_config.tabs): each its own records kept to some values, or another meta. */
export function ModelTabsPanel({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const [tabs, setTabs] = useState<Draft[]>(() => modelTabsOf(meta).map((tab, key) => ({ ...tab, fixed: { ...tab.fixed }, key })));
  const strip = () => tabs.map(({ key: _, ...tab }) => tab);
  const state = JSON.stringify(strip());
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const dirty = state !== saved;
  const patch = (key: number, values: Partial<ModelTab>) => setTabs((all) => all.map((tab) => (tab.key === key ? { ...tab, ...values } : tab)));
  const move = (at: number, by: number) =>
    setTabs((all) => {
      const next = [...all];
      [next[at], next[at + by]] = [next[at + by], next[at]];
      return next;
    });
  const add = () => setTabs((all) => [...all, { key: Math.max(-1, ...all.map((tab) => tab.key)) + 1, label: '', meta_id: null, view: null, fixed: {} }]);
  const unnamed = tabs.some((tab) => !tab.label?.trim());

  return (
    <div className="space-y-6">
      <Panel
        title={t('Tabs')}
        description={t('Tabs this model opens with. Each shows its own records, all or only those with some values, or another model or meta. Without tabs, it opens on all its records.')}
        actions={
          <SaveButton
            size="sm"
            isDisabled={!dirty || unnamed}
            isLoading={busy}
            showTextWhileLoading
            onPress={() =>
              run(async () => {
                await saveConfig(meta.id, { tabs: tabs.length ? strip() : null });
                setSaved(state);
              })
            }
          >
            {dirty ? t('Save') : t('Saved')}
          </SaveButton>
        }
      >
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        <ul className="space-y-4">
          {tabs.map((tab, i) => (
            <li key={tab.key} aria-label={tab.label || t('New tab')} className="space-y-4 rounded-lg p-4 ring-1 ring-secondary">
              <div className="flex items-start gap-3">
                <div className="grid min-w-0 flex-1 items-end gap-4 sm:grid-cols-2">
                  <Input label={t('Label')} size="sm" isRequired value={tab.label ?? ''} onChange={(label) => patch(tab.key, { label })} />
                  <MetaLookupField
                    aria-label={t('Shows')}
                    placeholder={t('This model’s records')}
                    size="sm"
                    value={tab.meta_id ? String(tab.meta_id) : ''}
                    items={metaChoices(options.filter((o) => o.id !== meta.id && !!o.type && OPENABLE.includes(o.type)))}
                    onChange={(id) => patch(tab.key, { meta_id: id ? Number(id) : null, view: null, fixed: {} })}
                  />
                </div>
                <div className="flex shrink-0">
                  {i > 0 && <IconAction icon={ArrowUp} label={t('Move up')} onPress={() => move(i, -1)} />}
                  {i < tabs.length - 1 && <IconAction icon={ArrowDown} label={t('Move down')} onPress={() => move(i, 1)} />}
                  <IconAction icon={Trash01} danger label={t('Remove tab')} onPress={() => setTabs((all) => all.filter((x) => x.key !== tab.key))} />
                </div>
              </div>
              {!tab.meta_id && (
                <NativeSelect
                  label={t('Shown as')}
                  size="sm"
                  className="sm:max-w-xs"
                  value={tab.view ?? ''}
                  onChange={(e) => patch(tab.key, { view: e.target.value || null })}
                  options={[{ value: '', label: t('Every view that is on') }, { value: 'table', label: t('Table') }, ...MODEL_VIEWS.map((v) => ({ value: v.id as string, label: t(v.label) }))]}
                />
              )}
              <TabValuesEditor metaId={tab.meta_id ?? meta.id} values={tab.fixed} onChange={(fixed) => patch(tab.key, { fixed })} />
            </li>
          ))}
        </ul>
        <Button size="sm" color="secondary" iconLeading={Plus} onPress={add} className={tabs.length ? 'mt-4' : undefined}>
          {t('Add tab')}
        </Button>
      </Panel>
      {tabs.length > 0 && <TabsSettingsPanel meta={meta} />}
    </div>
  );
}

/** The values a tab keeps its records to: a row per field, its value picked the way a filter's is. */
function TabValuesEditor({ metaId, values, onChange }: { metaId: number; values: Record<string, string>; onChange: (values: Record<string, string>) => void }) {
  const { def } = useMetaDef(metaId);
  if (!def || !LISTS.includes(def.meta.type?.code ?? '')) return null;
  return <ValueRows meta={def.meta} params={def.params} values={values} onChange={onChange} />;
}

function ValueRows({ meta, params, values, onChange }: { meta: Meta; params: MetaParam[]; values: Record<string, string>; onChange: (values: Record<string, string>) => void }) {
  const workflow = useGridWorkflow(meta);
  const fields = [
    ...(workflow ? [{ ...statusColumn, label_name: t('Status') }] : []),
    ...params.filter((p) => VALUE_TYPES.includes(p.data_type) && !(workflow && p.field_path === 'status_id')),
  ];
  const nameOf = (p: MetaParam) => p.label_name || p.field_path;
  const left = fields.filter((p) => !(p.field_path in values));

  return (
    <div className="space-y-3">
      {Object.entries(values).map(([field, value]) => {
        const p = fields.find((f) => f.field_path === field);
        const set = (v: string) => onChange({ ...values, [field]: v });
        const status = workflow && field === 'status_id';
        const picks = !!p && (status || !!(p.is_select && p.ref_meta_id) || !!optionsOf(p) || p.data_type === 'boolean' || p.data_type === 'date');
        return (
          <div key={field} className="flex items-end gap-2">
            <div className="min-w-0 flex-1 sm:max-w-xs">
              {picks ? (
                <FilterField param={{ ...p, is_mandatory_criteria: false }} statuses={status ? workflow.statuses : undefined} value={value} onChange={set} />
              ) : (
                <Input label={p ? nameOf(p) : t('{field} (not found)', { field })} size="sm" value={value} onChange={set} hint={t('The exact value, or {user_id} for the person looking.')} />
              )}
            </div>
            <IconAction icon={XClose} label={t('Remove {name}', { name: p ? nameOf(p) : field })} onPress={() => onChange(Object.fromEntries(Object.entries(values).filter(([f]) => f !== field)))} />
          </div>
        );
      })}
      {left.length > 0 && (
        <NativeSelect
          aria-label={t('Only records where')}
          size="sm"
          className="sm:max-w-xs"
          value=""
          onChange={(e) => e.target.value && onChange({ ...values, [e.target.value]: '' })}
          options={[{ value: '', label: Object.keys(values).length ? t('And where…') : t('Only records where…') }, ...left.map((p) => ({ value: p.field_path, label: nameOf(p) }))]}
        />
      )}
    </div>
  );
}

const VIEW_HINTS: Record<ModelViewId, string> = {
  calendar: 'Its records on a calendar by a date field.',
  gantt: 'Its records as bars from a start to an end date.',
  map: 'Its records as pins, by a map field.',
  chart: 'Its records counted or added up as columns, a line, a pie… It follows the grid’s search and filters.',
};

/** Which screens a model's (or datagrid's: only a chart) records show as besides the table (json_config.views), and each one's fields. */
export function ModelViewsPanel({ meta, options }: { meta: Meta; options: MetaOption[] }) {
  const [on, setOn] = useState<string[]>(() => modelViewsOf(meta).map((v) => v.id));
  const [first, setFirst] = useState(typeof meta.json_config?.open_view === 'string' ? meta.json_config.open_view : '');
  const state = JSON.stringify([on, first]);
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const dirty = state !== saved;
  const opensOn = on.includes(first) ? first : '';

  return (
    <div className="space-y-6">
      <Panel
        title={t('Views')}
        description={t('Other ways to see its records, beside the table. People switch between them at the top of the screen.')}
        actions={
          <SaveButton
            size="sm"
            isDisabled={!dirty}
            isLoading={busy}
            showTextWhileLoading
            onPress={() =>
              run(async () => {
                await saveConfig(meta.id, { views: on.length ? on : null, open_view: opensOn || null });
                setSaved(state);
              })
            }
          >
            {dirty ? t('Save') : t('Saved')}
          </SaveButton>
        }
      >
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        <div className="divide-y divide-secondary">
          {viewsFor(meta).map((v) => (
            <SettingRow key={v.id} title={t(v.label)} hint={t(VIEW_HINTS[v.id])}>
              <Toggle aria-label={t(v.label)} isSelected={on.includes(v.id)} onChange={(yes) => setOn((all) => (yes ? [...all, v.id] : all.filter((x) => x !== v.id)))} />
            </SettingRow>
          ))}
          <SettingRow title={t('Opens on')} hint={t('The first time; after that each person gets the view they used last.')}>
            <NativeSelect
              aria-label={t('Opens on')}
              value={opensOn}
              onChange={(e) => setFirst(e.target.value)}
              options={[{ value: '', label: t('Table') }, ...MODEL_VIEWS.filter((v) => on.includes(v.id)).map((v) => ({ value: v.id as string, label: t(v.label) }))]}
            />
          </SettingRow>
        </div>
      </Panel>
      {on.includes('calendar') && <CalendarSettingsPanel meta={meta} />}
      {on.includes('gantt') && <TimelineSettingsPanel meta={meta} />}
      {on.includes('map') && <MapSettingsPanel meta={meta} />}
      {on.includes('chart') && <ChartDesigner meta={meta} options={options} />}
    </div>
  );
}

const TIMELINE_FIELDS = ['start', 'end', 'title', 'group', 'detail', 'color', 'progress'] as const;

/** What a model's fields are on its timeline (json_config.view_gantt); left empty, the first dates and text field. */
function TimelineSettingsPanel({ meta }: { meta: Meta }) {
  const { def } = useMetaDef(meta.id);
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(TIMELINE_FIELDS.map((f) => [`${f}_field`, String(viewConfigOf(meta, 'gantt')[`${f}_field`] ?? '')])),
  );
  const state = JSON.stringify(values);
  const [saved, setSaved] = useState(state);
  const { busy, error, run } = useSaving();
  const dirty = state !== saved;
  const fields = (def?.params ?? []).filter((p) => p.data_type !== 'detail' && p.data_type !== 'subgrid');

  return (
    <Panel
      title={t('Timeline')}
      description={t('What each field is on the timeline.')}
      actions={
        <SaveButton
          size="sm"
          isDisabled={!dirty}
          isLoading={busy}
          showTextWhileLoading
          onPress={() =>
            run(async () => {
              await saveView(meta, 'gantt', Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v || null])));
              setSaved(state);
            })
          }
        >
          {dirty ? t('Save') : t('Saved')}
        </SaveButton>
      }
    >
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <div className="divide-y divide-secondary">
        {TIMELINE_FIELDS.map((f) => {
          const label = t(POSITION_LABELS[f] ?? f);
          const list = f === 'start' || f === 'end' ? fields.filter((p) => p.data_type === 'date' || p.data_type === 'datetime') : f === 'progress' ? fields.filter((p) => ['integer', 'decimal'].includes(p.data_type)) : fields;
          const value = values[`${f}_field`];
          return (
            <SettingRow key={f} title={label}>
              <NativeSelect
                aria-label={label}
                value={value}
                onChange={(e) => setValues((v) => ({ ...v, [`${f}_field`]: e.target.value }))}
                options={[
                  { value: '', label: f === 'start' || f === 'end' || f === 'title' ? t('Automatic') : t('None') },
                  ...list.map((p) => ({ value: p.field_path, label: p.label_name || p.field_path })),
                  ...(value && def && !list.some((p) => p.field_path === value) ? [{ value, label: t('{field} (not found)', { field: value }) }] : []),
                ]}
              />
            </SettingRow>
          );
        })}
      </div>
    </Panel>
  );
}

/** Whether a model's records print (json_config.prints), and the document they print as (json_config.report). */
export function ModelReportPanel({ meta }: { meta: Meta }) {
  const [on, setOn] = useState(meta.json_config?.prints === true);
  const { busy, error, run } = useSaving();

  return (
    <div className="space-y-6">
      <Panel title={t('Report')} description={t('The document one record prints as, with the rows of its workspace sections.')}>
        {error && (
          <div className="mb-4">
            <Alert>{error}</Alert>
          </div>
        )}
        <SettingRow title={t('Print records')} hint={t('Adds Print to a record’s menu and to its workspace.')}>
          <Toggle
            label={t('Show Print')}
            isSelected={on}
            isDisabled={busy}
            onChange={(yes) =>
              run(async () => {
                await saveConfig(meta.id, { prints: yes || null });
                setOn(yes);
              })
            }
          />
        </SettingRow>
      </Panel>
      {on && <DocumentDesigner meta={meta} />}
    </div>
  );
}

/** Whether each company sees only its own records of a model (backend: ModelColumns::forCompany). Saved as it is switched. */
export function CompanyFilterPanel({ meta }: { meta: Meta }) {
  const [now, setNow] = useState<Pick<StructurePlan, 'by_company' | 'can_share'> | null>(null);
  const [asking, setAsking] = useState(false);
  const { busy, error, run } = useSaving();
  useEffect(() => {
    let live = true;
    structureApi.plan(meta.id).then((p) => live && setNow(p), () => undefined);
    return () => {
      live = false;
    };
  }, [meta.id]);
  if (!now) return null;

  const save = (on: boolean) =>
    run(async () => {
      setNow(await structureApi.byCompany(meta.id, on));
    }).finally(() => setAsking(false));
  const hint =
    now.by_company === null
      ? t('Its table doesn’t keep each record’s company yet. Apply it under Table first.')
      : now.by_company && !now.can_share
        ? t('Every list, lookup, chart and form of this model shows only the records of the person’s own company. Only the owner of the platform can switch it off.')
        : t('Every list, lookup, chart and form of this model shows only the records of the person’s own company.');

  return (
    <Panel title={t('Company')} description={t('Which records each company sees.')}>
      {error && (
        <div className="mb-4">
          <Alert>{error}</Alert>
        </div>
      )}
      <Toggle
        label={t('Filter by company')}
        hint={hint}
        isSelected={!!now.by_company}
        isDisabled={busy || now.by_company === null || (now.by_company && !now.can_share)}
        onChange={(on) => (on ? void save(true) : setAsking(true))}
      />
      {asking && (
        <ConfirmDialog
          title={t('Show every company all records?')}
          message={t('People of every company who can open this model will see and, where allowed, change each other’s records. Each record keeps its company, so you can switch the filter on again.')}
          confirmLabel={t('Show all records')}
          busy={busy}
          onConfirm={() => void save(false)}
          onCancel={() => setAsking(false)}
        />
      )}
    </Panel>
  );
}
