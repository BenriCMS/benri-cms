import type { LayoutNode } from '../../../api/client';

// Older Benri starters put this custom, two-column section in a rich-text
// block. Quill cannot round-trip its layout. Preserve authored HTML verbatim
// and use the HTML editor instead. This is saved only with the page itself.
export function migrateBenriDeveloperSection(node: LayoutNode): LayoutNode {
  if (
    node.type === 'block' &&
    node.id === 'benri-developers' &&
    node.plugin === 'text-block' &&
    typeof node.data.content === 'string'
  ) {
    const { content, ...data } = node.data;
    return { ...node, plugin: 'raw-html', data: { ...data, html: content } };
  }
  if (node.children) {
    const children = node.children.map(migrateBenriDeveloperSection);
    if (children.some((child, index) => child !== node.children![index])) {
      return { ...node, children };
    }
  }
  return node;
}
