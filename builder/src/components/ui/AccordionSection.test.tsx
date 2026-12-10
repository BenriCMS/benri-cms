import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import AccordionSection from './AccordionSection';

describe('shared accordion section', () => {
  for (const expanded of [true, false]) {
    it(`associates the trigger with its ${expanded ? 'expanded' : 'collapsed'} panel`, () => {
      const html = renderToStaticMarkup(<AccordionSection title="Typography" defaultExpanded={expanded}>Fields</AccordionSection>);
      expect(html).toContain('data-slot="button"');
      expect(html).toContain(`aria-expanded="${expanded}"`);
      const controlledId = html.match(/aria-controls="([^"]+)"/)?.[1];
      expect(controlledId).toBeTruthy();
      expect(html).toContain(`id="${controlledId}"`);
    });
  }
});
