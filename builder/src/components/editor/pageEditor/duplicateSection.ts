import type { LayoutNode } from '../../../api/client';
import { findLayoutNode } from './layoutTree';

/** Duplicate a section in a free layout, retaining component-local element IDs. */
export function duplicateSection(
  root: LayoutNode,
  nodeId: string,
  makeId: () => string = () => crypto.randomUUID()
): { root: LayoutNode; copy: LayoutNode } | null {
  if (root.id === nodeId) return null;
  const source = findLayoutNode(root, nodeId);
  if (
    !source ||
    (source.type === 'block' && ['nav-bar', 'footer'].includes(source.plugin))
  )
    return null;
  let parent: LayoutNode | undefined;
  const visit = (node: LayoutNode) => {
    if (node.children?.some((child) => child.id === nodeId)) parent = node;
    node.children?.forEach(visit);
  };
  visit(root);
  if (!parent || parent.type !== 'container') return null;
  return pasteSection(root, source, nodeId, makeId);
}

/** A paste is independent of its source page and of every previous paste. */
export function pasteSection(
  root: LayoutNode,
  source: LayoutNode,
  afterId?: string,
  makeId: () => string = () => crypto.randomUUID()
): { root: LayoutNode; copy: LayoutNode } | null {
  if (
    root.type !== 'container' ||
    (source.type === 'block' && ['nav-bar', 'footer'].includes(source.plugin))
  )
    return null;
  let parentId = root.id;
  const used = new Set<string>();
  const visit = (node: LayoutNode) => {
    used.add(node.id);
    if (
      node.type === 'container' &&
      node.children.some((child) => child.id === afterId)
    )
      parentId = node.id;
    node.children?.forEach(visit);
  };
  visit(root);
  const copy = structuredClone(source);
  const freshen = (node: LayoutNode) => {
    const base = `${node.type}-${makeId()}`;
    let id = base;
    let suffix = 1;
    while (used.has(id)) id = `${base}-${suffix++}`;
    used.add(id);
    node.id = id;
    node.children?.forEach(freshen);
  };
  freshen(copy);
  const insert = (node: LayoutNode): LayoutNode => {
    if (node.id === parentId) {
      const children = [...(node.children ?? [])];
      const afterIndex = children.findIndex((child) => child.id === afterId);
      children.splice(
        afterIndex === -1 ? children.length : afterIndex + 1,
        0,
        copy
      );
      return { ...node, children } as LayoutNode;
    }
    if (!node.children?.length) return node;
    return { ...node, children: node.children.map(insert) } as LayoutNode;
  };
  return { root: insert(root), copy };
}
