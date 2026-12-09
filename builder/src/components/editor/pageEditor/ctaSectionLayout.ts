const CTA_MEDIA_KEYS = new Set(['image', 'video']);

export function getCtaSplitPositionFromOrder(
  order: string[],
  activeMediaKey: 'image' | 'video'
): 'left' | 'right' {
  const mediaIndex = order.indexOf(activeMediaKey);
  if (mediaIndex < 0) return 'right';

  const firstContentIndex = order.findIndex(
    (key) => !CTA_MEDIA_KEYS.has(key) && !key.startsWith('layout:')
  );

  return firstContentIndex < 0 || mediaIndex < firstContentIndex
    ? 'left'
    : 'right';
}
