import type { PageLayout, SiteElements } from '../../../api/client';

export function navigationWithAppearanceFallback(
  navigation: Record<string, any>,
  fallback: PageLayout['appearance']
): Record<string, any> {
  return !navigation.appearance && fallback ? { ...navigation, appearance: fallback } : navigation;
}

// Keep absent legacy keys absent on a content-only save. In particular, shared
// defaults used for preview must never become new page-owned overrides.
export function updateLegacySiteElements(
  original: SiteElements,
  navigation: Record<string, any>,
  footer: Record<string, any>,
  navigationEdited: boolean,
  footerEdited: boolean
): SiteElements {
  return {
    ...original,
    ...(navigationEdited ? { navigation } : {}),
    ...(footerEdited ? { footer } : {}),
  };
}

export function navigationFromCanvas(
  navigation: Record<string, any>,
  persisted: Record<string, any>
): Record<string, any> {
  const result = { ...navigation };
  if (!persisted.appearance) delete result.appearance;
  return result;
}
