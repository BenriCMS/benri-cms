import type { Theme } from '../api/client';

type ThemeLabelInput = Pick<Theme, 'id' | 'name' | 'description'>;
type Translate = (message: string) => string;

const BUILT_IN_THEME_LABELS: Record<
  string,
  { name: string; description: string }
> = {
  default: {
    name: 'Light',
    description: 'A default theme. Copy it, alter it, make it your own.',
  },
  'dark-theme': {
    name: 'Dark',
    description: 'A dark variant of the default theme',
  },
};

/** Localize bundled catalog metadata, preserving custom and edited theme text. */
export function themePreviewLabels(theme: ThemeLabelInput, text: Translate) {
  const original = Object.prototype.hasOwnProperty.call(
    BUILT_IN_THEME_LABELS,
    theme.id
  )
    ? BUILT_IN_THEME_LABELS[theme.id]
    : undefined;
  return {
    name:
      original && theme.name === original.name ? text(original.name) : theme.name,
    description:
      original && theme.description === original.description
        ? text(original.description)
        : theme.description,
  };
}
