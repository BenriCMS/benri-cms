export function formatEnumLabel(value: unknown): string {
  const text =
    typeof value === 'string'
      ? value
      : value == null
        ? String(value)
        : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value);

  return text
    .replace(/_/g, ' ')
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}

export function resolveEnumValue(
  enumValues: unknown[] | undefined,
  selectedValue: string
): unknown {
  return (
    enumValues?.find((candidate) => String(candidate) === selectedValue) ??
    selectedValue
  );
}
