import type { ReactNode } from 'react';
import { Tab, TabList, TabPanel, Tabs } from '@/components/application/tabs/tabs';
import { useBreakpoint } from '@/hooks/use-breakpoint';
import { tabStyleOf } from './tabStyle';

/** Screens under tabs, drawn as json_config.tab_style says: underline (default), pill, or sidebar (underline on phones, where a side list leaves no room). */
export function TabSet({ label, tabStyle, items }: { label: string; tabStyle: unknown; items: { id: string; label: string; content: ReactNode }[] }) {
  const style = tabStyleOf(tabStyle);
  const wide = useBreakpoint('md');
  const list = items.map((item) => <Tab key={item.id} id={item.id} label={item.label} />);
  const panels = items.map((item) => (
    <TabPanel key={item.id} id={item.id}>
      {item.content}
    </TabPanel>
  ));

  if (style === 'sidebar' && wide) {
    return (
      <Tabs orientation="vertical" className="flex-row items-start gap-6">
        <TabList type="button-gray" orientation="vertical" size="sm" aria-label={label} className="sticky top-4 w-48 shrink-0">
          {list}
        </TabList>
        <div className="min-w-0 flex-1">{panels}</div>
      </Tabs>
    );
  }

  return (
    <Tabs>
      <TabList type={style === 'pill' ? 'pill' : 'underline'} size="sm" aria-label={label} className="mb-6">
        {list}
      </TabList>
      {panels}
    </Tabs>
  );
}
