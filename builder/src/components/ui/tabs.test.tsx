import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Tabs, TabsList, TabsTrigger, TabsContent } from './tabs';

const render = (selected: string) => renderToStaticMarkup(
  <Tabs selectedKey={selected}>
    <TabsList aria-label="Editor sections">
      <TabsTrigger id="general">General</TabsTrigger>
      <TabsTrigger id="elements">Elements</TabsTrigger>
      <TabsTrigger id="disabled" isDisabled>Disabled</TabsTrigger>
    </TabsList>
    <TabsContent id="general">General controls</TabsContent>
    <TabsContent id="elements">Element list</TabsContent>
  </Tabs>
);

describe('shared shadcn React Aria tabs', () => {
  for (const [selected, content, hidden] of [
    ['general', 'General controls', 'Element list'],
    ['elements', 'Element list', 'General controls'],
  ]) {
    it(`associates the ${selected} trigger with its active panel`, () => {
      const html = render(selected);
      expect(html).toContain('role="tablist"');
      expect(html).toContain('aria-label="Editor sections"');
      expect(html).toMatch(new RegExp(`data-key="${selected}"[^>]*aria-selected="true"`));
      const panel = html.match(/<[^>]*role="tabpanel"[^>]*>/)![0];
      const labelledBy = panel.match(/aria-labelledby="([^"]+)"/)![1];
      expect(html).toContain(`id="${labelledBy}"`);
      expect(html).toContain(content);
      expect(html).not.toContain(hidden);
      expect(html).toMatch(/data-key="disabled"[^>]*aria-disabled="true"/);
    });
  }
});
