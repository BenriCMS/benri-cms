export const ELEMENT_PREVIEW_MAX_LENGTH = 30;

const TEXT_FIELD_PRIORITY = [
  'text',
  'title',
  'heading',
  'headline',
  'label',
  'content',
  'description',
  'subtitle',
  'tagline',
  'caption',
] as const;

function firstTextValue(
  data: Record<string, any>,
  fields: readonly string[]
): string | undefined {
  for (const field of fields) {
    const value = data[field];
    if (
      (typeof value === 'string' || typeof value === 'number') &&
      String(value).trim()
    ) {
      return String(value);
    }
  }
  return undefined;
}

function firstArrayItemText(
  value: unknown,
  fields: readonly string[] = TEXT_FIELD_PRIORITY
): string | undefined {
  if (!Array.isArray(value)) return undefined;
  for (const item of value) {
    if (!item || typeof item !== 'object') continue;
    const text = firstTextValue(item as Record<string, any>, fields);
    if (text) return text;
  }
  return undefined;
}

export function getVisualBlockText(
  pluginId: string,
  data: Record<string, any>
): string | undefined {
  const fieldPriorityByPlugin: Record<string, readonly string[]> = {
    'blog-list': ['title'],
    'blog-post': ['title'],
    button: ['text'],
    card: ['title', 'description'],
    'cookie-consent': ['title', 'message', 'accept_text'],
    counter: [],
    'cta-section': ['headline', 'description', 'eyebrow', 'badge_text'],
    'feature-grid': ['section_title', 'section_description', 'section_subtitle'],
    footer: ['logo_text', 'tagline', 'copyright_text'],
    hero: ['title', 'subtitle', 'description', 'eyebrow'],
    'image-block': ['caption'],
    'nav-bar': ['logo_text'],
    'raw-html': ['html'],
    'text-block': ['content'],
    'video-embed': ['text_above', 'text_below'],
  };

  const directText = firstTextValue(
    data,
    fieldPriorityByPlugin[pluginId] ?? TEXT_FIELD_PRIORITY
  );
  if (directText) return directText;

  if (pluginId === 'card') {
    return firstArrayItemText(data.texts, ['text']);
  }
  if (pluginId === 'counter') {
    const item = Array.isArray(data.items) ? data.items[0] : undefined;
    if (item && typeof item === 'object') {
      return [item.number, item.description]
        .filter((value) => String(value ?? '').trim())
        .join(' - ');
    }
  }
  if (pluginId === 'feature-grid') {
    return firstArrayItemText(data.features, ['title', 'description']);
  }
  if (pluginId === 'faq') {
    return firstArrayItemText(data.items, ['question']);
  }
  if (pluginId === 'tabs') {
    return firstArrayItemText(data.items, ['label']);
  }
  if (pluginId === 'data-table') {
    return firstTextValue(data, ['title']) ??
      firstArrayItemText(data.plans, ['name']);
  }
  if (pluginId === 'nav-bar') {
    return firstArrayItemText(data.menu_items, ['label']);
  }
  if (pluginId === 'footer') {
    return firstArrayItemText(data.link_columns, ['title']);
  }

  return undefined;
}

export function formatElementTextPreview(
  value: unknown,
  maxLength = ELEMENT_PREVIEW_MAX_LENGTH
): string | undefined {
  if (typeof value !== 'string' && typeof value !== 'number') return undefined;

  const normalized = String(value)
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
  if (!normalized) return undefined;

  const Segmenter = (Intl as typeof Intl & {
    Segmenter?: new (
      locales?: string | string[],
      options?: { granularity: 'grapheme' }
    ) => { segment: (input: string) => Iterable<{ segment: string }> };
  }).Segmenter;
  const characters = Segmenter
    ? Array.from(
        new Segmenter(undefined, { granularity: 'grapheme' }).segment(
          normalized
        ),
        ({ segment }) => segment
      )
    : Array.from(normalized);
  return characters.length > maxLength
    ? `${characters.slice(0, maxLength).join('')}…`
    : normalized;
}
