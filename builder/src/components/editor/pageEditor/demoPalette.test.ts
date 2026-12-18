// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import type { PageLayout, Plugin } from '../../../api/client';
import { applyDemoPalette } from './demoPalette';
const colors = { primary: '#123456', secondary: '#654321', text: '#abcdef', text_muted: '#999999', background: '#eeeeee', surface: '#dddddd', border: '#cccccc' };
const plugins = [{ id: 'hero', schema: { properties: { title_color: { default: '#111111' }, text_color: { enum: ['light', 'dark'], default: 'light' } } } }] as unknown as Plugin[];
const request = () => ({ layout: { root: { type: 'container', id: 'root', flex: { background: 'linear-gradient(90deg, red, blue)', border: '1px solid red' }, children: [
  { id: 'hero', type: 'block', plugin: 'hero', data: { title: 'BenriCMS', text_color: 'light', description: '<p style="color:red;background-image:url(red.png)">Polski / English</p>', cta_style: 'outline', cta_color: '#777777' } },
  { id: 'raw', type: 'block', plugin: 'raw-html', data: { html: '<style>red</style><p style="color:red">Keep me</p>', color: 'red' } },
] } } as unknown as PageLayout, site_elements: { navigation: { text_color: '#111111' }, footer: { background_color: '#222222' } } });
it('mirrors semantic palette rules for explicit/shared/default colors, enum modes, rich text and containers without mutating input', () => {
  const source = request(); const original = structuredClone(source);
  const result = applyDemoPalette(source, colors, plugins);
  const root = result.layout.root as any;
  expect(root.children[0].data).toMatchObject({ title_color: '#abcdef', text_color: 'light', cta_color: '#eeeeee' });
  expect(root.children[0].data.description).toContain('color: #abcdef');
  expect(root.children[0].data.description).toContain('background-image:url(red.png)');
  expect(root.children[0].data.description).toContain('Polski / English');
  expect(root.flex).toMatchObject({ background: 'linear-gradient(135deg, #123456 0%, #654321 100%)', border: '1px solid #cccccc' });
  expect(result.site_elements).toMatchObject({ navigation: { text_color: '#abcdef' }, footer: { background_color: '#eeeeee' } });
  expect(root.children[1]).toEqual((source.layout.root as any).children[1]);
  expect(source).toEqual(original);
});
it('preserves later explicit element overrides while continuing to apply palette to unchanged values', () => {
  const baseline = request(); const current = request();
  (current.layout.root as any).children[0].data.title_color = '#fedcba';
  current.site_elements.navigation.text_color = '#888888';
  const result = applyDemoPalette(current, colors, plugins, baseline);
  expect((result.layout.root as any).children[0].data).toMatchObject({ title_color: '#fedcba', cta_color: '#eeeeee' });
  expect(result.site_elements.navigation.text_color).toBe('#888888');
});
