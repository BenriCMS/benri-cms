import type { LayoutNode } from '../../../api/client';

export interface SectionNavigationTarget {
  id: string;
  label: string;
  url: string;
}

/** Keep the saved node ID intact: it also identifies selections and history. */
export function sectionFragment(id: string): string {
  return `#${encodeURIComponent(id)}`;
}

function sectionLabel(node: LayoutNode): string {
  if (node.type === 'block') {
    for (const key of ['title', 'heading', 'label']) {
      const value = node.data?.[key];
      if (typeof value === 'string' && value.trim()) {
        return value.replace(/<[^>]*>/g, '').trim().slice(0, 100) || node.id;
      }
    }
  }
  return node.id;
}

/** Full paths keep a shared navigation's section links useful on other pages. */
export function collectSectionTargets(
  root: LayoutNode | undefined,
  pagePath: string
): SectionNavigationTarget[] {
  if (!root || !pagePath.startsWith('/') || pagePath.startsWith('//')) return [];
  const targets: SectionNavigationTarget[] = [];
  const seen = new Set<string>();
  const visit = (node: LayoutNode) => {
    if (node.type === 'block' && ['nav-bar', 'footer'].includes(node.plugin)) return;
    if (node.id && !seen.has(node.id)) {
      seen.add(node.id);
      targets.push({
        id: node.id,
        label: sectionLabel(node),
        url: `${pagePath}${sectionFragment(node.id)}`,
      });
    }
    node.children?.forEach(visit);
  };
  visit(root);
  return targets;
}
