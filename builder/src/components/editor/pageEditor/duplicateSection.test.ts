import { describe, expect, it } from 'vitest';
import type { LayoutNode } from '../../../api/client';
import { duplicateSection } from './duplicateSection';
const text = (id: string): LayoutNode => ({
  type: 'block',
  id,
  plugin: 'text-block',
  data: {
    content: '<p>Text <a href="/about">link</a></p>',
    align: 'center',
    background_color: '#12345680',
    extension: { keep: true },
  },
});
function page(): LayoutNode {
  return {
    type: 'container',
    id: 'page',
    flex: {
      display: 'flex',
      flexDirection: 'column',
      flexWrap: 'nowrap',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '8px',
    },
    style: {},
    children: [
      {
        type: 'container',
        id: 'section',
        flex: {
          display: 'flex',
          flexDirection: 'row',
          flexWrap: 'nowrap',
          justifyContent: 'flex-start',
          alignItems: 'stretch',
          gap: '16px',
          backgroundColor: '#aabbcc80',
        },
        style: { padding: '12px' },
        children: [
          text('text'),
          {
            type: 'block',
            id: 'grid',
            plugin: 'content-grid',
            data: { columns: 2 },
            children: [
              {
                type: 'block',
                id: 'card',
                plugin: 'card',
                data: { title: 'Card' },
              },
            ],
          },
        ],
      },
      text('after'),
    ],
  };
}
describe('section duplication', () => {
  it('inserts a deep independent copy after the source and regenerates all layout IDs', () => {
    const original = page();
    const before = structuredClone(original);
    let next = 0;
    const result = duplicateSection(original, 'section', () => String(++next))!;
    expect(result.root.children?.map((child) => child.id)).toEqual([
      'section',
      'container-1',
      'after',
    ]);
    expect(result.copy).toMatchObject({
      flex: { backgroundColor: '#aabbcc80' },
      style: { padding: '12px' },
    });
    expect(result.copy.children?.[0]).toMatchObject({
      id: 'block-2',
      data: {
        align: 'center',
        content: '<p>Text <a href="/about">link</a></p>',
      },
    });
    expect(result.copy.children?.[1].children?.[0].id).toBe('block-4');
    const reloaded = JSON.parse(JSON.stringify(result.root));
    expect(reloaded.children[1]).toEqual(result.copy);
    const copiedText = result.copy.children![0];
    if (copiedText.type === 'block') copiedText.data.extension.keep = false;
    expect(original).toEqual(before);
  });
  it('supports a component section without duplicating plugin-owned slots individually', () => {
    const root = page();
    expect(duplicateSection(root, 'grid')?.copy).toMatchObject({
      type: 'block',
      plugin: 'content-grid',
      children: [{ type: 'block', plugin: 'card' }],
    });
    expect(duplicateSection(root, 'card')).toBeNull();
    expect(duplicateSection(root, 'page')).toBeNull();
    expect(duplicateSection(root, 'missing')).toBeNull();
  });
  it('keeps IDs unique even when an ID supplier collides', () => {
    const result = duplicateSection(page(), 'section', () => 'same')!;
    const ids: string[] = [];
    const visit = (node: LayoutNode) => {
      ids.push(node.id);
      node.children?.forEach(visit);
    };
    visit(result.root);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

it('copies a section between pages and makes each paste independent', async () => {
  const { parseSection, serializeSection } = await import('./sectionClipboard');
  const { pasteSection } = await import('./duplicateSection');
  const source = page().children![0];
  const copied = parseSection(serializeSection(source))!;
  const target = page();
  target.id = 'destination';
  target.children = [text('existing')];
  const first = pasteSection(target, copied)!;
  const second = pasteSection(first.root, copied)!;
  expect(target.children).toHaveLength(1);
  expect(second.root.children).toHaveLength(3);
  expect(first.copy.id).not.toBe(second.copy.id);
  expect(first.copy.children![0].id).not.toBe(second.copy.children![0].id);
  expect(
    JSON.parse(JSON.stringify(second.root)).children[2].flex.backgroundColor
  ).toBe('#aabbcc80');
});

it('rejects unsupported clipboard data and shared site elements', async () => {
  const { parseSection, serializeSection } = await import('./sectionClipboard');
  expect(parseSection('plain text')).toBeNull();
  expect(
    parseSection('{"format":"benricms.section","version":2,"node":{}}')
  ).toBeNull();
  expect(
    parseSection(
      serializeSection({
        type: 'block',
        id: 'nav',
        plugin: 'nav-bar',
        data: {},
      })
    )
  ).toBeNull();
  expect(
    parseSection(
      JSON.stringify({
        format: 'benricms.section',
        version: 1,
        node: { type: 'container', id: 'bad', children: [] },
      })
    )
  ).toBeNull();
});


it.each([
  'gap', 'rowGap', 'columnGap', 'flex', 'flexBasis', 'width', 'minWidth',
  'maxWidth', 'height', 'minHeight', 'maxHeight', 'padding', 'margin',
  'backgroundColor', 'border', 'borderRadius',
])('rejects numeric clipboard flex.%s while retaining valid string values', async key => {
  const { parseSection, serializeSection } = await import('./sectionClipboard');
  const section = page();
  const withValue = (value: unknown) => JSON.stringify({ format: 'benricms.section', version: 1, node: { ...section, flex: { ...(section.type === 'container' ? section.flex : {}), [key]: value } } });
  expect(parseSection(withValue(5))).toBeNull();
  expect(parseSection(withValue('5px'))).not.toBeNull();
  expect(parseSection(serializeSection(section))).toEqual(section);
});

it.each(['flexGrow', 'flexShrink', 'order'])('validates numeric clipboard flex.%s', async key => {
  const { parseSection } = await import('./sectionClipboard');
  const section = page();
  const withValue = (value: unknown) => JSON.stringify({ format: 'benricms.section', version: 1, node: { ...section, flex: { ...(section.type === 'container' ? section.flex : {}), [key]: value } } });
  expect(parseSection(withValue('2'))).toBeNull();
  expect(parseSection(withValue(null))).toBeNull();
  expect(parseSection(withValue(2))).not.toBeNull();
});

it.each(['display', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems', 'alignContent', 'alignSelf'])('rejects unsupported clipboard flex.%s enums', async key => {
  const { parseSection } = await import('./sectionClipboard');
  const section = page();
  expect(parseSection(JSON.stringify({ format: 'benricms.section', version: 1, node: { ...section, flex: { ...(section.type === 'container' ? section.flex : {}), [key]: 'unsupported' } } }))).toBeNull();
});
