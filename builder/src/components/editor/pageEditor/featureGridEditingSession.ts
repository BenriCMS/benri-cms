// Selection can rebuild the block's shadow DOM after Enter/F2 starts editing.
// Capture the draft before listeners are removed, then resume on the new node.
export function captureFeatureGridEditingSession(container: HTMLElement) {
  const active = container.getRootNode() as ShadowRoot;
  const element = active.activeElement as HTMLElement | null;
  if (!element || !container.contains(element) || element.contentEditable !== 'true') return null;
  const path: number[] = [];
  let node: Element = element;
  while (node !== container) {
    const parent = node.parentElement;
    if (!parent) return null;
    path.unshift(Array.from(parent.children).indexOf(node));
    node = parent;
  }
  const draft = element.innerText ?? element.textContent ?? '';
  return (nextContainer: HTMLElement) => {
    let next: Element = nextContainer;
    for (const index of path) {
      if (!next.children[index]) return;
      next = next.children[index];
    }
    const target = next as HTMLElement;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true, cancelable: true }));
    target.innerText = draft;
    target.focus();
    const selection = target.ownerDocument.getSelection();
    const range = target.ownerDocument.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  };
}
