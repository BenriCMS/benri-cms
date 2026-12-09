import {
  getPluginLayoutElements,
  normalizeOrderWithPluginLayouts,
} from './layoutElements';

export function getDefaultFooterElementOrder(data: Record<string, any>): string[] {
  const visible: string[] = [];
  if (data.logo_text?.trim() || data.tagline?.trim() || data.logo_image_url?.trim())
    visible.push('brand');
  if (Array.isArray(data.link_columns) && data.link_columns.length)
    visible.push('links');
  if (data.social_enabled && data.social_links?.length) visible.push('social');
  if (data.newsletter_enabled) visible.push('newsletter');
  if (data.divider_enabled) visible.push('separator');
  if (data.copyright_text?.trim() || data.legal_links?.length)
    visible.push('legal');

  return visible;
}

export function getFooterElementOrder(data: Record<string, any>): string[] {
  const visible = getDefaultFooterElementOrder(data);
  const normalizedData = {
    ...data,
    element_order: Array.isArray(data.element_order)
      ? data.element_order.map((key: unknown) =>
          key === 'branding' || key === 'logo' ? 'brand' : key
        )
      : [],
  };
  const saved = normalizeOrderWithPluginLayouts(normalizedData, visible);
  const normalized: string[] = [];
  saved.forEach((savedKey) => {
    if (savedKey.startsWith('layout:')) {
      if (!normalized.includes(savedKey)) normalized.push(savedKey);
      return;
    }
    if (visible.includes(savedKey) && !normalized.includes(savedKey))
      normalized.push(savedKey);
  });

  // The renderer places a newly enabled separator immediately before Legal.
  if (
    visible.includes('separator') &&
    !(Array.isArray(data.element_order) && data.element_order.includes('separator')) &&
    !getPluginLayoutElements(data).some((layout) =>
      layout.children.includes('separator')
    )
  ) {
    const separatorIndex = normalized.indexOf('separator');
    if (separatorIndex >= 0) normalized.splice(separatorIndex, 1);
    const legalIndex = normalized.indexOf('legal');
    normalized.splice(legalIndex >= 0 ? legalIndex : normalized.length, 0, 'separator');
  }
  return normalized;
}
