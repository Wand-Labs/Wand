import { useMemo, useState, type FC } from 'react';
import { createPortal } from 'react-dom';
import { useAuth } from '../auth/AuthContext';
import type { Meta } from '../lib/metaApi';
import { fillTokens } from '../lib/sessionApi';
import { SlidingButtonGroup } from '@/components/base/button-group/sliding-button-group';
import { t } from '@/i18n';
import { CalendarView } from './CalendarView';
import { pivotParams } from './PivotView';
import { visibleParams, type MetaDef } from './definitions';
import { GanttView } from './GanttView';
import type { Filters } from './GridFilters';
import { GridView } from './GridView';
import { readGridView, saveGridView } from './GridWidgetRows';
import { MapView } from './MapView';
import { MetaView } from './MetaView';
import { usePageTools } from './pageTools';
import { TabSet } from './TabSet';
import { TabValues } from './tabValues';

/** The screens a model's records can show as besides its table; each keeps its fields in json_config.view_{id}. */
export type ModelViewId = 'calendar' | 'gantt' | 'map' | 'chart';
export const MODEL_VIEWS: { id: ModelViewId; label: string }[] = [
  { id: 'calendar', label: 'Calendar' },
  { id: 'gantt', label: 'Timeline' },
  { id: 'map', label: 'Map' },
  { id: 'chart', label: 'Chart' },
];
/** The chart is none of these: it takes the rows' place in the grid, whose search and filters it follows. */
const SCREENS: Record<Exclude<ModelViewId, 'chart'>, FC<{ def: MetaDef; scope?: Filters; initialFilters?: Filters }>> = { calendar: CalendarView, gantt: GanttView, map: MapView };

/** The views a meta can have switched on: a datagrid the chart, as calendars, timelines and maps are metas of their own. */
export const viewsFor = (meta: Meta) => (meta.type?.code === 'model' ? MODEL_VIEWS : MODEL_VIEWS.filter((v) => v.id === 'chart'));
/** The views switched on for a model or datagrid (json_config.views). */
export const modelViewsOf = (meta: Meta) => viewsFor(meta).filter((v) => Array.isArray(meta.json_config?.views) && (meta.json_config.views as unknown[]).includes(v.id));

/** A model's tab (json_config.tabs): another meta (meta_id), or its own records, as one view or all; fixed: the values it is kept to. */
export interface ModelTab {
  label: string | null;
  meta_id: number | null;
  view: string | null;
  fixed: Record<string, string>;
}
export const modelTabsOf = (meta: Meta) => (Array.isArray(meta.json_config?.tabs) ? (meta.json_config.tabs as ModelTab[]) : []);

interface Props {
  def: MetaDef;
  scope?: Filters;
  initialFilters?: Filters;
  label?: string;
  fill?: boolean;
}

/**
 * A model's or datagrid's records as its table, or as the calendar, timeline, map or chart switched on for it, with a
 * switch between them; each person keeps the one they picked last, first json_config.open_view.
 * only: just this view, without the switch (a tab made for it).
 */
export function ModelView({ def, scope, initialFilters, label, fill, only }: Props & { only?: string | null }) {
  const { meta } = def;
  const config = meta.json_config ?? {};
  const views = only ? [] : modelViewsOf(meta);
  const [picked, setPicked] = useState(() => readGridView(meta.id, typeof config.open_view === 'string' ? config.open_view : undefined));
  const view = only ? MODEL_VIEWS.find((v) => v.id === only) : views.find((v) => v.id === picked);
  // The view reads its settings where a calendar, gantt or map meta has them.
  const viewDef = useMemo(() => (view ? { ...def, meta: { ...meta, json_config: { ...config, ...(config[`view_${view.id}`] as object | undefined) } } } : def), [def, view?.id]);
  const pageTools = usePageTools();
  const above = fill && pageTools ? pageTools : null;

  if (!view || view.id === 'chart') return <GridView def={def} scope={scope} initialFilters={initialFilters} label={label} fill={fill} views={views} onView={setPicked} chart={!!view} />;

  const Screen = SCREENS[view.id];
  const pivots = pivotParams(visibleParams(def.params)).length > 0;
  const viewSwitch = !only && (
    <SlidingButtonGroup
      aria-label={t('View')}
      value={view.id}
      options={[{ id: 'table', label: t('Table') }, ...(pivots ? [{ id: 'pivot', label: t('Pivot') }] : []), ...views.map((v) => ({ id: v.id as string, label: t(v.label) }))]}
      onChange={(next) => {
        saveGridView(meta.id, next);
        setPicked(next);
      }}
    />
  );
  return (
    <>
      {viewSwitch && (above ? createPortal(viewSwitch, above) : <div className="mb-3 flex justify-end">{viewSwitch}</div>)}
      <Screen key={view.id} def={viewDef} scope={scope} initialFilters={initialFilters} />
    </>
  );
}

/** A model opened as a screen: its tabs when it has some, else its records. */
export function ModelScreen({ def, scope, initialFilters, fill, depth }: Props & { depth: number }) {
  const { can } = useAuth();
  const tabs = modelTabsOf(def.meta).filter((tab) => !tab.meta_id || can(tab.meta_id, 'view'));
  if (!tabs.length) return <ModelView def={def} scope={scope} initialFilters={initialFilters} fill={fill} />;

  return (
    <TabSet
      label={def.meta.name}
      tabStyle={def.meta.json_config?.tab_style}
      items={tabs.map((tab, i) => ({
        id: String(i),
        label: tab.label || def.meta.name,
        content: <TabBody def={def} tab={tab} scope={scope} initialFilters={initialFilters} fill={fill} depth={depth} />,
      }))}
    />
  );
}

function TabBody({ def, tab, scope: outer, initialFilters, fill, depth }: Props & { tab: ModelTab; depth: number }) {
  const { user } = useAuth();
  const outerKey = JSON.stringify(outer ?? {});
  // Kept by value: a new object each render would load the records again.
  const context = useMemo(() => {
    const values = Object.fromEntries(Object.entries(tab.fixed ?? {}).map(([field, v]) => [field, fillTokens(v, user)]));
    // What the model itself is kept to is about its own fields, not another meta's.
    return { values, scope: tab.meta_id ? values : { ...outer, ...values } };
  }, [tab, outerKey, user]);
  const scope = Object.keys(context.scope).length ? context.scope : undefined;

  return (
    <TabValues.Provider value={context}>
      {tab.meta_id ? (
        <MetaView metaId={tab.meta_id} depth={depth + 1} preset={scope && { fixed: scope }} fill={fill} />
      ) : (
        <ModelView def={def} scope={scope} initialFilters={initialFilters} fill={fill} only={tab.view} />
      )}
    </TabValues.Provider>
  );
}
