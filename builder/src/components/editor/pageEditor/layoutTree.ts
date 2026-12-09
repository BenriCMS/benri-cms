import type { LayoutNode } from '../../../api/client';

export const SLIDER_DATA_VERSION = 1;

const LEGACY_SLIDER_HEIGHTS: Record<string, number> = {
  compact: 288,
  medium: 450,
  large: 608,
  viewport: 720,
};

export function migrateSliderData(
  data: Record<string, any>
): Record<string, any> {
  if (data._slider_data_version === SLIDER_DATA_VERSION) return data;

  const migrated = { ...data };
  const legacyPadding =
    typeof data.padding === 'number'
      ? `${Math.max(0, Math.min(64, data.padding))}px`
      : undefined;

  for (const field of [
    'padding_horizontal',
    'padding_top',
    'padding_bottom',
  ]) {
    if (migrated[field] == null || migrated[field] === '') {
      migrated[field] = legacyPadding ?? 'sm';
    }
  }

  if (typeof migrated.height === 'string') {
    migrated.height = LEGACY_SLIDER_HEIGHTS[migrated.height] ?? 450;
  }
  if (typeof migrated.height === 'number') {
    migrated.height = Math.max(160, Math.min(800, migrated.height));
  }
  if (typeof migrated.slides_visible === 'number') {
    migrated.slides_visible = Math.max(1, Math.min(6, migrated.slides_visible));
  }
  if (typeof migrated.border_radius === 'number') {
    migrated.border_radius = Math.max(0, Math.min(64, migrated.border_radius));
  }
  if (migrated.preset === 'showcase') migrated.preset = 'classic';

  delete migrated.padding;
  delete migrated.slides;
  migrated._slider_data_version = SLIDER_DATA_VERSION;
  return migrated;
}

export function migrateSliderNodes(root: LayoutNode): LayoutNode {
  const children = root.children?.map(migrateSliderNodes);
  if (root.type === 'block' && root.plugin === 'slider') {
    return { ...root, data: migrateSliderData(root.data ?? {}), children };
  }
  return children ? { ...root, children } as LayoutNode : root;
}

export function findLayoutNode(
  root: LayoutNode,
  nodeId: string
): LayoutNode | null {
  if (root.id === nodeId) return root;
  for (const child of root.children ?? []) {
    const found = findLayoutNode(child, nodeId);
    if (found) return found;
  }
  return null;
}

export function moveLayoutNode(
  root: LayoutNode,
  nodeId: string,
  targetParentId: string,
  targetIndex: number
): LayoutNode {
  if (nodeId === root.id) return root;
  const nodeToMove = findLayoutNode(root, nodeId);
  const targetParent = findLayoutNode(root, targetParentId);
  if (!nodeToMove || !targetParent || findLayoutNode(nodeToMove, targetParentId)) {
    return root;
  }

  let removed = false;
  const remove = (node: LayoutNode): LayoutNode => {
    if (!node.children?.length) return node;
    const children = node.children
      .filter((child) => {
        if (child.id !== nodeId) return true;
        removed = true;
        return false;
      })
      .map(remove);
    return children === node.children ? node : { ...node, children };
  };
  const withoutNode = remove(root);
  if (!removed) return root;

  let inserted = false;
  const insert = (node: LayoutNode): LayoutNode => {
    if (node.id === targetParentId) {
      const children = [...(node.children ?? [])];
      children.splice(Math.max(0, Math.min(targetIndex, children.length)), 0, nodeToMove);
      inserted = true;
      return { ...node, children } as LayoutNode;
    }
    if (!node.children?.length) return node;
    return { ...node, children: node.children.map(insert) } as LayoutNode;
  };
  const result = insert(withoutNode);
  return inserted ? result : root;
}

export function getSliderChildBreadcrumb(
  root: LayoutNode,
  nodeId: string
): { sliderId: string; labels: ['Slider', 'Slide'] } | null {
  const visit = (node: LayoutNode): { sliderId: string; labels: ['Slider', 'Slide'] } | null => {
    if (
      node.type === 'block' &&
      node.plugin === 'slider' &&
      node.children?.some((child) => child.id === nodeId)
    ) {
      return { sliderId: node.id, labels: ['Slider', 'Slide'] };
    }
    for (const child of node.children ?? []) {
      const result = visit(child);
      if (result) return result;
    }
    return null;
  };
  return visit(root);
}
