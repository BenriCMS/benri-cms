import type { CardEditorTarget } from '../LayoutCanvas';
import { normalizeOrderWithPluginLayouts } from './layoutElements';

export function getCardTexts(data: Record<string, any>): any[] {
  if (Array.isArray(data.texts) && data.texts.length > 0) return data.texts;
  return data.description ? [{ text: data.description }] : [];
}

export function updateCardText(
  data: Record<string, any>,
  index: number,
  text: string
): Record<string, any> {
  const texts = [...getCardTexts(data)];
  if (!Number.isInteger(index) || !texts[index]) return data;
  texts[index] = { ...texts[index], text };
  return { ...data, texts, description: '' };
}

export function mergeTemplateItems(
  templateItems: any[] | undefined,
  cardItems: any[] | undefined,
  options: { preserveText?: boolean } = { preserveText: true }
): any[] {
  return (templateItems || []).map((templateItem, index) => ({
    ...templateItem,
    text: options.preserveText
      ? (cardItems?.[index]?.text ?? templateItem.text ?? '')
      : (templateItem.text ?? ''),
  }));
}

export function applyGridCardTemplate(
  gridData: Record<string, any>,
  cardData: Record<string, any>,
  sharedFields: readonly string[]
): Record<string, any> {
  const next = { ...cardData };
  const hasGridField = (field: string) =>
    Object.prototype.hasOwnProperty.call(gridData, field);

  for (const field of sharedFields) {
    if (field === 'badges' || field === 'texts' || field === 'buttons')
      continue;
    if (hasGridField(field)) next[field] = gridData[field];
  }

  const dark = pickCardStyleFields(gridData, sharedFields)._dark_colors;
  const previousDark = cardData._dark_colors;
  if (previousDark || dark) {
    const inheritedDark = Object.fromEntries(Object.entries(previousDark || {}).filter(
      ([field]) => !sharedFields.includes(field) || !hasGridField(field)
    ));
    const sharedDark = { ...inheritedDark, ...dark };
    if (Object.keys(sharedDark).length) next._dark_colors = sharedDark;
    else delete next._dark_colors;
  }

  if (hasGridField('badges')) {
    next.badges = mergeTemplateItems(gridData.badges, cardData.badges);
  }
  if (hasGridField('texts')) {
    next.texts = mergeTemplateItems(gridData.texts, getCardTexts(cardData));
  }
  if (hasGridField('buttons')) {
    next.buttons = mergeTemplateItems(gridData.buttons, cardData.buttons, {
      preserveText: false,
    });
  }

  const contentDefaults: Record<string, any> = {
    title: 'Heading',
  };
  for (const [field, fallback] of Object.entries(contentDefaults)) {
    if (!hasGridField(field)) continue;
    if (gridData[field])
      next[field] = cardData[field] || gridData[field] || fallback;
    else next[field] = '';
  }

  if (hasGridField('image')) {
    if (gridData.image) {
      next.image = cardData.image || gridData.image;
      next.image_alt = cardData.image_alt || gridData.image_alt || '';
    } else {
      next.image = '';
      next.image_alt = '';
    }
  }
  if (hasGridField('link_overlay') && !gridData.link_overlay) {
    next.link_overlay = false;
  }

  return next;
}

export function getCardElementKey(target: CardEditorTarget): string {
  if (target.type === 'text') return `text:${target.index ?? 0}`;
  if (target.type === 'badge') return `badge:${target.index ?? 0}`;
  if (target.type === 'button') return `button:${target.index ?? 0}`;
  return target.type;
}

export function hasCardImageArea(data: Record<string, any>): boolean {
  const badges = Array.isArray(data.badges) ? data.badges : [];
  return Boolean(
    data.show_image ||
      data.image ||
      badges.some(
        (badge: any) =>
          badge?.area !== 'content' &&
          (badge?.text || badge?.icon || badge?.icon_left || badge?.icon_right)
      )
  );
}

export function getDefaultCardElementOrder(data: Record<string, any>): string[] {
  const texts = getCardTexts(data);
  const buttons = Array.isArray(data.buttons)
    ? data.buttons
    : data.button_text
      ? [{ text: data.button_text }]
      : [];
  const badges = Array.isArray(data.badges) ? data.badges : [];
  const hasImageArea = hasCardImageArea(data);
  const order: string[] = [];
  if (hasImageArea && data.image_position !== 'bottom') order.push('image');
  if (data.icon) order.push('icon');
  if (data.title) order.push('heading');
  texts.forEach((text: any, index: number) => {
    if (text?.text) order.push(`text:${index}`);
  });
  badges.forEach((badge: any, index: number) => {
    if (
      badge?.text ||
      badge?.icon ||
      badge?.icon_left ||
      badge?.icon_right
    ) {
      order.push(`badge:${index}`);
    }
  });
  buttons.forEach((button: any, index: number) => {
    if (button?.text) order.push(`button:${index}`);
  });
  if (hasImageArea && data.image_position === 'bottom') order.push('image');
  return order;
}

export function getNormalizedCardElementOrder(
  data: Record<string, any>
): string[] {
  const visible = getDefaultCardElementOrder(data);
  return normalizeOrderWithPluginLayouts(data, visible);
}

export function pickCardStyleFields(data: Record<string, any>, fields: readonly string[]): Record<string, any> {
  const next = Object.fromEntries(fields.filter(field => data[field] !== undefined).map(field => [field, data[field]]));
  const dark = Object.fromEntries(fields.filter(field => typeof data._dark_colors?.[field] === 'string').map(field => [field, data._dark_colors[field]]));
  if (Object.keys(dark).length) next._dark_colors = dark;
  return next;
}
