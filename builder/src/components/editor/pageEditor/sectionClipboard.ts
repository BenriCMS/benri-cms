import type { LayoutNode } from '../../../api/client';

export const SECTION_CLIPBOARD_KEY = 'benricms.section-clipboard.v1';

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
        if (
          !['row', 'row-reverse', 'column', 'column-reverse'].includes(
            node.flex.flexDirection
          ) ||
          !['display', 'flexWrap', 'justifyContent', 'alignItems'].every(
            (key) => typeof node.flex[key] === 'string'
          )
        )
          return false;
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
