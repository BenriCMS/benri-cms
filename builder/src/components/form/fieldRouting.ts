export function shouldUseSpacingControl(
  fieldName: string,
  fieldType: string | undefined,
  uiFieldType: string | undefined
): boolean {
  if (uiFieldType === 'spacing') return true;
  if (fieldType === 'number' || uiFieldType === 'range') return false;
  return (
    fieldName.includes('padding') ||
    fieldName.includes('margin') ||
    fieldName.includes('gap')
  );
}
