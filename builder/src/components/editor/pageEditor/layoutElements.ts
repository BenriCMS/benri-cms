export type PluginLayoutElementType = 'row' | 'column' | 'separator';

export interface PluginLayoutElement {
  id: string;
  type: PluginLayoutElementType;
  children: string[];
  columns?: number;
  justify?: 'stretch' | 'start' | 'center' | 'end' | 'space-between';
}

export function getPluginLayoutElements(
  data: Record<string, any>
): PluginLayoutElement[] {
  if (!Array.isArray(data.layout_elements)) return [];
  return data.layout_elements.filter(
    (element: any): element is PluginLayoutElement =>
      typeof element?.id === 'string' &&
      ['row', 'column', 'separator'].includes(element?.type)
  ).map((element: any) => ({
    ...element,
    children: Array.isArray(element.children)
      ? element.children.filter((key: unknown) => typeof key === 'string')
      : [],
  }));
}

export function getPluginLayoutElementKey(id: string): string {
  return `layout:${id}`;
}

export function getPluginLayoutElement(
  data: Record<string, any>,
  key: string
): PluginLayoutElement | undefined {
  if (!key.startsWith('layout:')) return undefined;
  const id = key.slice('layout:'.length);
  return getPluginLayoutElements(data).find((element) => element.id === id);
}

export function normalizeOrderWithPluginLayouts(
  data: Record<string, any>,
  nativeVisibleKeys: string[]
): string[] {
  const visible = [
    ...nativeVisibleKeys.filter(
      (key) =>
        !getPluginLayoutElements(data).some((element) =>
          element.children.includes(key)
        )
    ),
    ...getPluginLayoutElements(data).map((element) =>
      getPluginLayoutElementKey(element.id)
    ),
  ];
  const savedOrder = Array.isArray(data.element_order)
    ? data.element_order
    : [];
  const normalized = savedOrder.filter(
    (key: string, index: number) =>
      visible.includes(key) && savedOrder.indexOf(key) === index
  );
  visible.forEach((key) => {
    if (!normalized.includes(key)) normalized.push(key);
  });
  return normalized;
}

export function addPluginLayoutElement(
  data: Record<string, any>,
  type: PluginLayoutElementType,
  nativeVisibleKeys: string[]
): Record<string, any> {
  const id = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const element = { id, type, children: [] };
  return {
    layout_elements: [...getPluginLayoutElements(data), element],
    element_order: [
      ...normalizeOrderWithPluginLayouts(data, nativeVisibleKeys),
      getPluginLayoutElementKey(id),
    ],
  };
}

export function removePluginLayoutElement(
  data: Record<string, any>,
  key: string,
  nativeVisibleKeys: string[]
): Record<string, any> {
  const id = key.slice('layout:'.length);
  const removedElement = getPluginLayoutElement(data, key);
  const currentOrder = normalizeOrderWithPluginLayouts(data, nativeVisibleKeys);
  const layoutIndex = currentOrder.indexOf(key);
  const nextData = {
    ...data,
    layout_elements: getPluginLayoutElements(data).filter(
      (element) => element.id !== id
    ),
  };
  const nextOrder = normalizeOrderWithPluginLayouts(
    nextData,
    nativeVisibleKeys
  ).filter((elementKey) => elementKey !== key);
  if (removedElement && layoutIndex >= 0) {
    nextOrder.splice(
      Math.min(layoutIndex, nextOrder.length),
      0,
      ...removedElement.children.filter((childKey) =>
        nativeVisibleKeys.includes(childKey)
      )
    );
  }
  return {
    layout_elements: nextData.layout_elements,
    element_order: [...new Set(nextOrder)],
  };
}

export function updatePluginLayoutElement(
  data: Record<string, any>,
  id: string,
  patch: Partial<PluginLayoutElement>
): Record<string, any> {
  return {
    layout_elements: getPluginLayoutElements(data).map((element) =>
      element.id === id ? { ...element, ...patch, id: element.id } : element
    ),
  };
}

export function movePluginElement(
  data: Record<string, any>,
  fromKey: string,
  toKey: string,
  nativeVisibleKeys: string[]
): Record<string, any> {
  if (fromKey === toKey) return {};
  const layouts = getPluginLayoutElements(data).map((layout) => ({
    ...layout,
    children: [...layout.children],
  }));
  const targetLayoutKey = toKey.startsWith('layout:') ? toKey : null;
  const toLayout = targetLayoutKey
    ? layouts.find(
        (layout) => getPluginLayoutElementKey(layout.id) === targetLayoutKey
      )
    : layouts.find((layout) => layout.children.includes(toKey));

  if (fromKey.startsWith('layout:')) {
    const order = normalizeOrderWithPluginLayouts(data, nativeVisibleKeys);
    const fromIndex = order.indexOf(fromKey);
    const toIndex = order.indexOf(toKey);
    if (fromIndex < 0 || toIndex < 0 || toLayout) return {};
    const nextOrder = [...order];
    const [moved] = nextOrder.splice(fromIndex, 1);
    nextOrder.splice(toIndex, 0, moved);
    return { element_order: nextOrder };
  }

  if (!nativeVisibleKeys.includes(fromKey)) return {};
  layouts.forEach((layout) => {
    layout.children = layout.children.filter((key) => key !== fromKey);
  });

  if (toLayout) {
    const targetIndex = targetLayoutKey
      ? toLayout.children.length
      : Math.max(0, toLayout.children.indexOf(toKey));
    toLayout.children.splice(targetIndex, 0, fromKey);
    return {
      layout_elements: layouts,
      element_order: normalizeOrderWithPluginLayouts(
        { ...data, layout_elements: layouts },
        nativeVisibleKeys
      ),
    };
  }

  const order = normalizeOrderWithPluginLayouts(
    { ...data, layout_elements: layouts },
    nativeVisibleKeys
  ).filter((key) => key !== fromKey);
  const toIndex = order.indexOf(toKey);
  order.splice(toIndex < 0 ? order.length : toIndex, 0, fromKey);
  return { layout_elements: layouts, element_order: order };
}

export function getPluginLayoutElementLabel(
  element: PluginLayoutElement
): string {
  if (element.type === 'row') return 'Row';
  if (element.type === 'column') return 'Column';
  return 'Separator';
}
