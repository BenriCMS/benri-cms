import type { FeatureGridEditorTarget } from '../LayoutCanvas';

type Data = Record<string, any>;

// Update a single field against the latest data so sidebar changes and other
// cards survive an inline edit. Rendered indices refer to the saved array,
// even when element_order displays the cards in a different order.
export function updateFeatureGridText(
  data: Data,
  target: FeatureGridEditorTarget,
  value: string
): Data {
  if (target.type === 'feature') {
    const field = target.element === 'link' ? 'link_text' : target.element;
    if (!['title', 'description', 'link_text'].includes(field)) return data;
    if (!Array.isArray(data.features) || !data.features[target.index]) return data;
    return {
      ...data,
      features: data.features.map((feature: Data, index: number) =>
        index === target.index ? { ...feature, [field]: value } : feature
      ),
    };
  }
  const field = {
    title: 'section_title',
    subtitle: 'section_subtitle',
    description: 'section_description',
  }[target.type as 'title' | 'subtitle' | 'description'];
  return field ? { ...data, [field]: value } : data;
}

export function installFeatureGridInlineEditing(
  container: HTMLElement,
  readData: () => Data,
  save: (data: Data) => void,
  select: (target: FeatureGridEditorTarget) => void,
  hint: string
): () => void {
  const cleanups: Array<() => void> = [];
  const selectors: Array<[string, FeatureGridEditorTarget]> = [
    ['.feature-grid__title', { type: 'title' }],
    ['.feature-grid__subtitle', { type: 'subtitle' }],
    ['.feature-grid__description', { type: 'description' }],
  ];
  const targets: Array<[HTMLElement, FeatureGridEditorTarget]> = [];
  for (const [selector, target] of selectors) {
    container.querySelectorAll<HTMLElement>(selector).forEach(element => targets.push([element, target]));
  }
  container.querySelectorAll<HTMLElement>('.feature-grid__item[data-index]').forEach(card => {
    const index = Number(card.dataset.index);
    if (!Number.isInteger(index) || index < 0) return;
    for (const element of ['title', 'description', 'link'] as const) {
      const owner = card.querySelector<HTMLElement>(`.feature-grid__item-${element}`);
      // Edit only the label: replacing the anchor's text would delete its arrow.
      const editable = element === 'link' ? owner?.querySelector<HTMLElement>('span') : owner;
      if (editable) targets.push([editable, { type: 'feature', index, element }]);
    }
  });
  for (const [element, target] of targets) {
    const dragOwner = element.closest<HTMLElement>('[data-feature-grid-item-element-key]');
    const multiline = target.type === 'description' || (target.type === 'feature' && target.element === 'description');
    let editing = false;
    let original = '';
    let wasDraggable = false;
    element.contentEditable = 'false';
    element.tabIndex = 0;
    element.spellcheck = true;
    element.title = hint;
    element.setAttribute('role', 'textbox');
    element.setAttribute('aria-readonly', 'true');
    element.setAttribute('aria-multiline', String(multiline));
    const finish = (commit: boolean) => {
      if (!editing) return;
      editing = false;
      const value = (element.innerText ?? element.textContent ?? '').trim();
      element.contentEditable = 'false';
      element.setAttribute('aria-readonly', 'true');
      if (dragOwner) dragOwner.draggable = wasDraggable;
      if (!commit) element.textContent = original;
      else if (value !== original.trim()) save(updateFeatureGridText(readData(), target, value));
    };
    const begin = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
      if (editing) return;
      original = element.innerText ?? element.textContent ?? '';
      editing = true;
      wasDraggable = dragOwner?.draggable ?? false;
      if (dragOwner) dragOwner.draggable = false;
      select(target);
      element.contentEditable = 'true';
      element.setAttribute('aria-readonly', 'false');
      element.focus();
    };
    const keydown = (event: KeyboardEvent) => {
      if (!editing) {
        if (event.key === 'Enter' || event.key === 'F2') begin(event);
        return;
      }
      event.stopPropagation();
      if (event.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
      } else if (event.key === 'Enter' && !(multiline && event.shiftKey)) {
        event.preventDefault();
        finish(true);
      }
    };
    const stopKeyboard = (event: KeyboardEvent) => { if (editing) event.stopPropagation(); };
    const paste = (event: ClipboardEvent) => {
      if (!editing) return;
      event.preventDefault();
      event.stopPropagation();
      element.ownerDocument.execCommand('insertText', false, event.clipboardData?.getData('text/plain') || '');
    };
    const blur = () => finish(true);
    element.addEventListener('dblclick', begin);
    element.addEventListener('keydown', keydown, true);
    element.addEventListener('keypress', stopKeyboard, true);
    element.addEventListener('keyup', stopKeyboard, true);
    element.addEventListener('paste', paste);
    element.addEventListener('blur', blur);
    cleanups.push(() => {
      element.contentEditable = 'false';
      if (editing && dragOwner) dragOwner.draggable = wasDraggable;
      element.removeEventListener('dblclick', begin);
      element.removeEventListener('keydown', keydown, true);
      element.removeEventListener('keypress', stopKeyboard, true);
      element.removeEventListener('keyup', stopKeyboard, true);
      element.removeEventListener('paste', paste);
      element.removeEventListener('blur', blur);
    });
  }
  return () => cleanups.forEach(cleanup => cleanup());
}
