import type { ReactNode } from 'react';
import { Disclosure, DisclosurePanel, Heading } from 'react-aria-components';
import Button from './Button';

// Shared shadcn-style disclosure with React Aria keyboard and panel associations.
export default function AccordionSection({ title, children, defaultExpanded = false }: {
  title: string;
  children: ReactNode;
  defaultExpanded?: boolean;
}) {
  return <Disclosure defaultExpanded={defaultExpanded} className="border-0 border-b border-solid border-border py-2">
    {({ isExpanded }) => <>
      <Heading level={3} className="m-0">
        <Button slot="trigger" variant="ghost" className="w-full !justify-between !text-foreground">
          {title}<span aria-hidden="true">{isExpanded ? '−' : '+'}</span>
        </Button>
      </Heading>
      <DisclosurePanel className="pt-3">{children}</DisclosurePanel>
    </>}
  </Disclosure>;
}
