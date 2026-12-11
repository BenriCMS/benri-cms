export interface FaqItemData {
  question: string;
  answer: string;
}

export function moveFaqItem<T>(items: T[], fromIndex: number, toIndex: number): T[] {
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= items.length ||
    toIndex >= items.length
  ) {
    return items;
  }

  const nextItems = [...items];
  const [moved] = nextItems.splice(fromIndex, 1);
  nextItems.splice(toIndex, 0, moved);
  return nextItems;
}

// Keep saved fields intact when editing an item and honor single-open behavior.
export function updateFaqItem(
  data: Record<string, any>, index: number, changes: Record<string, any>
): Record<string, any> {
  const items = Array.isArray(data.items) ? data.items : [];
  if (!items[index]) return data;
  return {...data, items:items.map((item, itemIndex) => {
    if (itemIndex === index) return {...item, ...changes};
    return changes.initially_open === true && !data.allow_multiple
      ? {...item, initially_open:false} : item;
  })};
}

export function updateFaqCategory(
  data: Record<string, any>, index: number, changes: Record<string, any> | null
): Record<string, any> {
  const categories = Array.isArray(data.categories) ? data.categories : [];
  if (!categories[index]) return data;
  const previousName = categories[index].name;
  const nextName = changes === null ? '' : changes.name ?? previousName;
  return {
    ...data,
    categories:changes === null ? categories.filter((_category, categoryIndex) => categoryIndex !== index)
      : categories.map((category, categoryIndex) => categoryIndex === index ? {...category, ...changes} : category),
    items:(Array.isArray(data.items) ? data.items : []).map(item => item.category === previousName
      ? {...item, category:nextName} : item),
  };
}
