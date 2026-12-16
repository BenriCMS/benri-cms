import type { LayoutNode } from '../../../api/client';

export const SECTION_CLIPBOARD_KEY = 'benricms.section-clipboard.v1';
export const SECTION_CLIPBOARD_LOCAL_ONLY_KEY = `${SECTION_CLIPBOARD_KEY}.local-only`;

export function serializeSection(node: LayoutNode): string {
  return JSON.stringify({ format: 'benricms.section', version: 1, node });
}

/** Clipboard contents are external input, even when they resemble a section. */
export function parseSection(raw: string): LayoutNode | null {
  if (raw.length > 2_000_000) return null;
  try {
    const value = JSON.parse(raw);
    if (value?.format !== 'benricms.section' || value.version !== 1)
      return null;
    let count = 0;
    const valid = (node: any, depth = 0): boolean => {
      if (
        ++count > 1000 ||
        depth > 64 ||
        !node ||
        typeof node !== 'object' ||
        Array.isArray(node) ||
        typeof node.id !== 'string'
      )
        return false;
      if (node.type === 'container') {
        if (
          !node.flex ||
          typeof node.flex !== 'object' ||
          Array.isArray(node.flex) ||
          !Array.isArray(node.children)
        )
          return false;
        const enums: Record<string, readonly string[]> = {
          display: ['flex', 'inline-flex'],
          flexDirection: ['row', 'row-reverse', 'column', 'column-reverse'],
          flexWrap: ['nowrap', 'wrap', 'wrap-reverse'],
          justifyContent: ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'stretch'],
          alignItems: ['flex-start', 'flex-end', 'center', 'baseline', 'stretch'],
          alignContent: ['flex-start', 'flex-end', 'center', 'space-between', 'space-around', 'space-evenly', 'stretch'],
          alignSelf: ['auto', 'flex-start', 'flex-end', 'center', 'baseline', 'stretch'],
        };
        if (!['display', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems'].every(
          key => typeof node.flex[key] === 'string'
        )) return false;
        if (Object.entries(enums).some(([key, values]) =>
          node.flex[key] !== undefined && !values.includes(node.flex[key])
        )) return false;
        if (['gap', 'rowGap', 'columnGap', 'flex', 'flexBasis', 'width', 'minWidth', 'maxWidth', 'height', 'minHeight', 'maxHeight', 'padding', 'margin', 'backgroundColor', 'border', 'borderRadius'].some(
          key => node.flex[key] !== undefined && typeof node.flex[key] !== 'string'
        )) return false;
        if (['flexGrow', 'flexShrink', 'order'].some(
          key => node.flex[key] !== undefined && (typeof node.flex[key] !== 'number' || !Number.isFinite(node.flex[key]))
        )) return false;
      } else if (node.type === 'block') {
        if (
          typeof node.plugin !== 'string' ||
          ['nav-bar', 'footer'].includes(node.plugin) ||
          !node.data ||
          typeof node.data !== 'object' ||
          Array.isArray(node.data)
        )
          return false;
      } else return false;
      if (
        node.style !== undefined &&
        (!node.style ||
          typeof node.style !== 'object' ||
          Array.isArray(node.style) ||
          !Object.values(node.style).every(
            (value) => typeof value === 'string'
          ))
      )
        return false;
      return (
        node.children === undefined ||
        (Array.isArray(node.children) &&
          node.children.every((child: unknown) => valid(child, depth + 1)))
      );
    };
    return valid(value.node) ? value.node : null;
  } catch {
    return null;
  }
}
