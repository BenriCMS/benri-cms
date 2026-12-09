export interface TabItemData {
  label: string;
  content: string;
  media_type?: 'none' | 'image' | 'video';
  image_url?: string;
  image_alt?: string;
  video_url?: string;
  video_title?: string;
  media_position?: 'above' | 'below';
}

export interface TabsMoveResult<T> {
  items: T[];
  defaultTab: number;
}

export function clampDefaultTab(defaultTab: unknown, itemCount: number): number {
  if (itemCount <= 0) return 0;
  const parsed = Number(defaultTab);
  if (!Number.isInteger(parsed)) return 0;
  return Math.min(Math.max(parsed, 0), itemCount - 1);
}

export function moveTabItem<T>(
  items: T[],
  defaultTab: unknown,
  fromIndex: number,
  toIndex: number
): TabsMoveResult<T> {
  const currentDefault = clampDefaultTab(defaultTab, items.length);
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return { items, defaultTab: currentDefault };
  }

  const defaultItem = items[currentDefault];
  const nextItems = [...items];
  const [moved] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, moved);
  return {
    items: nextItems,
    defaultTab: Math.max(0, nextItems.indexOf(defaultItem)),
  };
}

export function removeTabItem<T>(
  items: T[],
  defaultTab: unknown,
  index: number
): TabsMoveResult<T> {
  const currentDefault = clampDefaultTab(defaultTab, items.length);
  if (index < 0 || index >= items.length) {
    return { items, defaultTab: currentDefault };
  }

  const defaultItem = items[currentDefault];
  const nextItems = items.filter((_item, itemIndex) => itemIndex !== index);
  const nextDefault = nextItems.indexOf(defaultItem);
  return {
    items: nextItems,
    defaultTab:
      nextDefault >= 0
        ? nextDefault
        : Math.min(index, Math.max(nextItems.length - 1, 0)),
  };
}
