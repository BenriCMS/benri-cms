import type { LayoutNode } from '../../../api/client';

// Match the native Text Block renderer's effective wrapper before changing the
// plugin: Raw HTML reads only `html`, so retaining presentation fields is not enough.
function textBlockHtml(content: string, data: Record<string, any>): string {
  if (!content.trim()) return '';
  const escapeAttribute = (value: string) => value.replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const spacing = (value: string) => ({
    none: '0', xs: 'var(--theme-spacing-xs, 0.25rem)',
    sm: 'var(--theme-spacing-sm, 0.5rem)', md: 'var(--theme-spacing-md, 1rem)',
    lg: 'var(--theme-spacing-lg, 1.5rem)', xl: 'var(--theme-spacing-xl, 2.5rem)',
    '2xl': 'var(--theme-spacing-2xl, 4rem)', '3xl': 'var(--theme-spacing-3xl, 6rem)',
  }[value] || value);
  const align = ['left', 'center', 'right'].includes(data.align) ? data.align : 'left';
  const lineHeight = typeof data.line_height === 'number' && data.line_height > 0
    ? Math.max(1, Math.min(2, data.line_height)) : 1.5;
  const decorations = Array.isArray(data.text_decoration) ? data.text_decoration : [];
  const styles = [
    `text-align: ${align}`, `--text-block-line-height: ${lineHeight}`, `line-height: ${lineHeight}`,
    ...(data.color ? [`color: ${data.color}`] : []),
    ...(decorations.includes('underline') ? ['text-decoration: underline'] : []),
    ...(decorations.includes('bold') ? ['font-weight: 700'] : []),
    ...(decorations.includes('italic') ? ['font-style: italic'] : []),
  ];
  const top = spacing(data.spacing_top || 'lg');
  const bottom = spacing(data.spacing_bottom || 'lg');
  const sides = spacing(data.spacing_sides || 'none');
  const sectionStyle = `--text-block-pt: ${top}; --text-block-pb: ${bottom}; --text-block-px: ${sides}; padding: ${top} ${sides} ${bottom}`;
  return `<section class="text-block text-block--${align}" style="${escapeAttribute(sectionStyle)}"><div class="text-block-content" data-text-block-editable="content" style="${escapeAttribute(styles.join('; '))}">${content}</div></section>`;
}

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
    return { ...node, plugin: 'raw-html', data: { ...node.data, html: textBlockHtml(content, data) } };
  }
  if (node.children) {
    const children = node.children.map(migrateBenriDeveloperSection);
    if (children.some((child, index) => child !== node.children![index])) {
      return { ...node, children };
    }
  }
  return node;
}
