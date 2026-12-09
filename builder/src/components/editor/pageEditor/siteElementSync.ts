function footerIconForMenuItem(item: Record<string, any>): string {
  if (item.icon_position === 'right') return item.icon || item.icon_right || '';
  return item.icon || item.icon_left || item.icon_right || '';
}

export function syncNavigationToFooter(
  navigation: Record<string, any>,
  footer: Record<string, any>
): Record<string, any> {
  const menuItems = Array.isArray(navigation.menu_items)
    ? navigation.menu_items
    : [];
  const links = menuItems.map((item: Record<string, any>) => ({
    label: item.label || '',
    url: item.url || '',
    target: item.target || '_self',
    ...(footerIconForMenuItem(item)
      ? { icon: footerIconForMenuItem(item) }
      : {}),
  }));
  const columns = Array.isArray(footer.link_columns)
    ? footer.link_columns.map((column: Record<string, any>) => ({ ...column }))
    : [];
  const navigationIndex = columns.findIndex(
    (column: Record<string, any>) =>
      String(column.title || '').trim().toLowerCase() === 'navigation'
  );
  const targetIndex = navigationIndex >= 0 ? navigationIndex : 0;

  if (columns.length === 0) {
    columns.push({ title: 'Navigation', links });
  } else {
    columns[targetIndex] = { ...columns[targetIndex], links };
  }

  return { ...footer, link_columns: columns };
}
