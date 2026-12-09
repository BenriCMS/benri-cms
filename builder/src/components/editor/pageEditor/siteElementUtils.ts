export function getEffectiveLogoType(
  data: Record<string, any>
): 'image' | 'text' | 'both' | 'none' {
  if (data.logo_type === 'none') {
    return 'none';
  }

  const hasImage = Boolean(data.logo_image_url?.trim());
  const hasBrandName = Boolean(data.logo_text?.trim());

  if (hasImage && hasBrandName) return 'both';
  if (hasImage) return 'image';
  if (hasBrandName) return 'text';
  return 'none';
}

export function normalizeNavbarMenuPlacement(value: unknown) {
  if (value === 'left' || value === 'center' || value === 'right') {
    return value;
  }
  if (value === 'space_between') {
    return 'right';
  }
  return 'center';
}
