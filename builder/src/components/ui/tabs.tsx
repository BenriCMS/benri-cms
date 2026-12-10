// Adapted from shadcn/ui's React Aria Tabs (MIT).
// https://ui.shadcn.com/r/styles/aria-vega/tabs.json
// See licenses/upstream/shadcn-ui-MIT.txt. Classes target this project's Tailwind 3 tokens.
import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import {
  Tabs as TabsPrimitive, TabList as TabListPrimitive,
  Tab as TabPrimitive, TabPanel as TabPanelPrimitive, composeRenderProps,
} from 'react-aria-components';
import { cn } from '../../lib/utils';

function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive>) {
  return <TabsPrimitive data-slot="tabs" className={composeRenderProps(className, value => cn(
    'group/tabs flex gap-2 data-[orientation=horizontal]:flex-col', value,
  ))} {...props} />;
}

const tabsListVariants = cva(
  'group/tabs-list inline-flex w-fit items-center justify-center rounded-lg p-[3px] text-muted-foreground group-data-[orientation=horizontal]/tabs:h-9 group-data-[orientation=vertical]/tabs:flex-col',
  { variants: { variant: { default: 'bg-muted', line: 'gap-1 rounded-none bg-transparent' } }, defaultVariants: { variant: 'default' } },
);

function TabsList({ className, variant = 'default', ...props }:
  React.ComponentProps<typeof TabListPrimitive> & VariantProps<typeof tabsListVariants>) {
  return <TabListPrimitive data-slot="tabs-list" data-variant={variant}
    className={composeRenderProps(className, value => cn(tabsListVariants({ variant }), value))} {...props} />;
}

function TabsTrigger({ className, ...props }: React.ComponentProps<typeof TabPrimitive>) {
  return <TabPrimitive data-slot="tabs-trigger" className={composeRenderProps(className, value => cn(
    'relative inline-flex flex-1 cursor-default items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-3 py-1 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-ring data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[selected]:bg-background data-[selected]:text-primary data-[selected]:shadow-sm group-data-[variant=line]/tabs-list:data-[selected]:bg-transparent group-data-[variant=line]/tabs-list:data-[selected]:shadow-none',
    value,
  ))} {...props} />;
}

function TabsContent({ className, ...props }: React.ComponentProps<typeof TabPanelPrimitive>) {
  return <TabPanelPrimitive data-slot="tabs-content" className={composeRenderProps(className, value => cn(
    'min-w-0 flex-1 outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-ring', value,
  ))} {...props} />;
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
