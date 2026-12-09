export function applyPageOrder<T extends { id: string }>(pages: T[], order: string[]): T[] {
  const ranks = new Map(order.map((id, index) => [id, index]));
  return [...pages].sort((a, b) =>
    (ranks.get(a.id) ?? order.length) - (ranks.get(b.id) ?? order.length)
  );
}

export function movePage<T>(pages: T[], from: number, to: number): T[] {
  if (from < 0 || from >= pages.length || to < 0 || to >= pages.length) return pages;
  const next = [...pages];
  const [page] = next.splice(from, 1);
  next.splice(to, 0, page);
  return next;
}
