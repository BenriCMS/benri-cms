// @vitest-environment happy-dom
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DndContext, KeyboardSensor, useSensor, useSensors, type DragStartEvent } from '@dnd-kit/core';
import BlockPalette from './BlockPalette';
import EditableBlock from './EditableBlock';
import BlockEditor from './BlockEditor';
import BlockModal from './BlockModal';
import type { BlockNode, Plugin } from '../../api/client';

const locale = vi.hoisted(() => ({ language: 'en', text: (value: string) => value, t: (_key: string, value: string) => value }));
vi.mock('../../i18n', async importOriginal => ({ ...await importOriginal<typeof import('../../i18n')>(), useI18n: () => locale }));
vi.mock('../../utils/fontCatalog', async importOriginal => ({ ...await importOriginal<typeof import('../../utils/fontCatalog')>(), installFontCatalogLink: vi.fn() }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeCss: ':host { --theme-primary: #123456; }' }) }));

let host: HTMLDivElement;
let root: Root;
const plugin = (id: string, name = id): Plugin => ({ id, name, version: '1.0.0', schema: { type: 'object', properties: { title: { type: 'string', title: 'Title' } } }, ui_config: {} });
const block = (id = 'block-1', title = 'Original'): BlockNode => ({ type: 'block', id, plugin: 'custom', data: { title, custom: 'preserved' } });
async function render(element: ReactNode) { await act(async () => root.render(element)); }
async function click(element: Element | null) { expect(element).not.toBeNull(); await act(async () => (element as HTMLElement).click()); }
function button(text: string) { const result = Array.from(host.querySelectorAll('button')).find(element => element.textContent?.trim() === text); expect(result, `button ${text}`).toBeDefined(); return result!; }
async function changeTitle(value: string) {
  const field = host.querySelector<HTMLInputElement>('input')!;
  expect(field).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true })); });
}
function PaletteWithKeyboard({ plugins, onStart, onCancel }: { plugins: Plugin[]; onStart: (event: DragStartEvent) => void; onCancel: () => void }) {
  const sensors = useSensors(useSensor(KeyboardSensor));
  return <DndContext sensors={sensors} onDragStart={onStart} onDragCancel={onCancel}><BlockPalette plugins={plugins} isOpen onToggle={() => {}} /></DndContext>;
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('confirm', vi.fn(() => true));
  locale.language = 'en';
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('BlockPalette categories and drag payloads', () => {
  it('opens and closes through its controlled trigger without showing hidden palette items', async () => {
    const toggle = vi.fn();
    await render(<BlockPalette plugins={[plugin('hero')]} isOpen={false} onToggle={toggle} />);
    expect(host.querySelector('[role="tabpanel"]')).toBeNull();
    expect(button('Add element+').getAttribute('aria-expanded')).toBe('false');
    await click(button('Add element+')); expect(toggle).toHaveBeenCalledTimes(1);
    await render(<BlockPalette plugins={[plugin('hero')]} isOpen onToggle={toggle} />);
    expect(button('Add element−').getAttribute('aria-expanded')).toBe('true');
    expect(host.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')).toBe('block-palette-tab-layout');
  });

  it('filters layout, section and content categories while retaining advanced and blog components', async () => {
    const plugins = ['content-grid', 'hero', 'cta-section', 'feature-grid', 'steps', 'text-block', 'image-block', 'gallery', 'faq', 'tabs', 'data-table', 'video-embed', 'card', 'counter', 'button', 'separator', 'blog-list', 'blog-post', 'raw-html', 'custom-widget'].map(id => plugin(id));
    await render(<BlockPalette plugins={plugins} isOpen onToggle={vi.fn()} />);
    const names = () => Array.from(host.querySelectorAll('.block-palette-item-name')).map(element => element.textContent);
    expect(names()).toEqual(['Row', 'Column', 'content-grid']);
    await click(button('Sections')); expect(names()).toEqual(['hero', 'cta-section', 'feature-grid', 'steps']);
    expect(button('Sections').getAttribute('aria-selected')).toBe('true');
    await click(button('Content'));
    for (const id of ['text-block', 'gallery', 'faq', 'tabs', 'data-table', 'card', 'blog-list', 'blog-post', 'raw-html', 'custom-widget']) expect(names()).toContain(id);
    expect(names()).not.toContain('hero'); expect(names()).not.toContain('content-grid');
    expect(host.textContent).toContain('Page element');
  });

  it('shows an empty category message and uses localized plugin labels with fallbacks', async () => {
    locale.language = 'pl';
    await render(<BlockPalette plugins={[plugin('image-block', 'Image'), plugin('unregistered', 'Custom name')]} isOpen onToggle={vi.fn()} />);
    await click(button('Sections')); expect(host.textContent).toContain('No sections elements available');
    await click(button('Content')); expect(host.querySelector('.block-palette-item-name')?.textContent).not.toBe('Image');
    expect(host.textContent).toContain('Custom name'); expect(host.textContent).toContain('Element strony');
  });

  it.each(['row', 'column', 'gallery'])('exposes the %s payload to keyboard dragging and cancels without adding content', async id => {
    const start = vi.fn(); const cancel = vi.fn();
    await render(<PaletteWithKeyboard plugins={[plugin('gallery')]} onStart={start} onCancel={cancel} />);
    if (id === 'gallery') await click(button('Content'));
    const item = Array.from(host.querySelectorAll<HTMLElement>('.block-palette-item')).find(element => element.querySelector('.block-palette-item-name')?.textContent === (id === 'row' ? 'Row' : id === 'column' ? 'Column' : 'gallery'))!;
    item.focus();
    await act(async () => { item.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })); });
    expect(start).toHaveBeenCalledTimes(1);
    expect((start.mock.calls[0][0] as DragStartEvent).active.data.current).toEqual(id === 'gallery' ? { 'plugin-id': 'gallery' } : { container: true, 'container-direction': id });
    expect(item.classList.contains('block-palette-item--dragging')).toBe(true);
    await act(async () => { item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true })); });
    expect(cancel).toHaveBeenCalledTimes(1); expect(item.classList.contains('block-palette-item--dragging')).toBe(false);
  });
});

describe('EditableBlock interaction', () => {
  it.each(['', '  ', '<div></div>', '<div style="padding: 1rem;">Loading...</div>', '<img src="">', '<div><img></div>'])('opens the editor when an empty placeholder is clicked: %s', async html => {
    const edit = vi.fn();
    await render(<EditableBlock block={block()} plugin={plugin('custom', 'Custom block')} html={html} onEdit={edit} onDelete={vi.fn()} />);
    expect(host.querySelector('.editable-block-empty')).not.toBeNull();
    await click(host.querySelector('.editable-block-placeholder')); expect(edit).toHaveBeenCalledTimes(1);
    await click(host.querySelector('.editable-block')); expect(edit).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain('Custom block');
  });

  it.each(['<img src="/uploads/image.png">', '<img src=""><p>Meaningful text</p>', '<img><img src="/uploads/image.png">'])('keeps meaningful image or text content visible: %s', async html => {
    await render(<EditableBlock block={block()} html={html} onEdit={vi.fn()} onDelete={vi.fn()} />);
    expect(host.querySelector('.editable-block-placeholder')).toBeNull();
    expect(host.querySelector<HTMLElement>('.editable-block-shadow-host')?.style.display).toBe('block');
  });

  it('uses isolated theme styles and edits content while leaving links and buttons independent', async () => {
    const edit = vi.fn();
    await render(<EditableBlock block={block()} html='<p>Content</p><a href="#link"><span>Link</span></a><button><span>Action</span></button>' styles='<style>.block-content { color: red; }</style>' onEdit={edit} onDelete={vi.fn()} />);
    const shadow = host.querySelector('.editable-block-shadow-host')!.shadowRoot!;
    expect(shadow.querySelector('style')?.textContent).toContain('--theme-primary: #123456'); expect(shadow.querySelectorAll('style')).toHaveLength(2);
    await click(shadow.querySelector('a span')); await click(shadow.querySelector('button span')); expect(edit).not.toHaveBeenCalled();
    await click(shadow.querySelector('p')); expect(edit).toHaveBeenCalledTimes(1);
    expect(host.querySelector('p')).toBeNull();
  });

  it('shows edit and delete controls while hovered and removes them on mouse leave', async () => {
    const edit = vi.fn(); const remove = vi.fn();
    await render(<EditableBlock block={block()} plugin={plugin('custom', 'Custom block')} html='<p>Content</p>' onEdit={edit} onDelete={remove} isDragging />);
    const wrapper = host.querySelector('.editable-block')!;
    expect(wrapper.classList.contains('editable-block-dragging')).toBe(true);
    act(() => wrapper.dispatchEvent(new MouseEvent('mouseenter')));
    expect(host.querySelector('.editable-block-label')?.textContent).toBe('Custom block');
    await click(host.querySelector('[title="Edit"]')); await click(host.querySelector('[title="Delete"]'));
    expect(edit).toHaveBeenCalledTimes(1); expect(remove).toHaveBeenCalledTimes(1);
    act(() => wrapper.dispatchEvent(new MouseEvent('mouseleave'))); expect(host.querySelector('.editable-block-overlay')).toBeNull();
  });

  it('replaces rendered content and the edit callback when the block props change', async () => {
    const firstEdit = vi.fn(); const nextEdit = vi.fn();
    await render(<EditableBlock block={block()} html='<p>Old</p>' onEdit={firstEdit} onDelete={vi.fn()} />);
    await render(<EditableBlock block={block('next')} html='<p>New</p>' onEdit={nextEdit} onDelete={vi.fn()} />);
    const shadow = host.querySelector('.editable-block-shadow-host')!.shadowRoot!;
    expect(shadow.querySelector('.block-content')?.textContent).toBe('New'); await click(shadow.querySelector('p'));
    expect(firstEdit).not.toHaveBeenCalled(); expect(nextEdit).toHaveBeenCalledTimes(1);
  });
});

describe('BlockEditor data and removal', () => {
  it('emits schema field edits immediately while retaining other block data', async () => {
    const update = vi.fn(); const remove = vi.fn();
    await render(<BlockEditor block={block()} plugin={plugin('custom', 'Custom block')} onUpdate={update} onDelete={remove} />);
    await changeTitle('Edited title'); expect(update).toHaveBeenCalledWith({ title: 'Edited title', custom: 'preserved' }, { title: 'Edited title' });
    await click(button('Remove whole block')); expect(remove).toHaveBeenCalledTimes(1);
  });
  it('allows removal of a block whose plugin is unavailable', async () => {
    const remove = vi.fn(); await render(<BlockEditor block={block()} onUpdate={vi.fn()} onDelete={remove} />);
    expect(host.textContent).toContain('Unknown plugin: custom'); await click(button('Remove whole block')); expect(remove).toHaveBeenCalledTimes(1);
  });
  it('reports an incomplete plugin configuration and keeps removal available', async () => {
    const remove = vi.fn(); const incomplete = { ...plugin('custom'), ui_config: undefined } as unknown as Plugin;
    await render(<BlockEditor block={block()} plugin={incomplete} onUpdate={vi.fn()} onDelete={remove} />);
    expect(host.textContent).toContain('Plugin missing schema or ui_config'); await click(button('Remove whole block')); expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe('BlockModal draft editing', () => {
  it('keeps edits local until Save then updates before closing', async () => {
    const update = vi.fn(); const close = vi.fn();
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={vi.fn()} />);
    await changeTitle('Draft title'); expect(update).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
    await click(button('Save')); expect(update).toHaveBeenCalledWith({ title: 'Draft title', custom: 'preserved' }); expect(update.mock.invocationCallOrder[0]).toBeLessThan(close.mock.invocationCallOrder[0]);
  });
  it.each(['Cancel', '×'])('discards unsaved edits when %s closes the modal', async label => {
    const update = vi.fn(); const close = vi.fn();
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={vi.fn()} />);
    await changeTitle('Discard'); await click(button(label)); expect(update).not.toHaveBeenCalled(); expect(close).toHaveBeenCalledTimes(1);
  });
  it('closes on the overlay but keeps clicks inside the form from dismissing it', async () => {
    const close = vi.fn(); await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={vi.fn()} onClose={close} onDelete={vi.fn()} />);
    await click(host.querySelector('.block-modal')); expect(close).not.toHaveBeenCalled();
    await click(host.querySelector('.block-modal-overlay')); expect(close).toHaveBeenCalledTimes(1);
  });
  it('requires confirmation before deleting and closing the modal', async () => {
    const remove = vi.fn(); const close = vi.fn();
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={vi.fn()} onClose={close} onDelete={remove} />);
    vi.mocked(confirm).mockReturnValueOnce(false); await click(button('Delete')); expect(remove).not.toHaveBeenCalled(); expect(close).not.toHaveBeenCalled();
    await click(button('Delete')); expect(remove).toHaveBeenCalledTimes(1); expect(close).toHaveBeenCalledTimes(1); expect(confirm).toHaveBeenCalledWith('Are you sure you want to delete this block?');
  });
  it('resets unsaved draft fields when a different block is opened', async () => {
    const update = vi.fn(); const close = vi.fn(); const remove = vi.fn();
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={remove} />);
    await changeTitle('Discard previous draft');
    await render(<BlockModal block={block('next', 'Next block title')} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={remove} />);
    expect(host.querySelector<HTMLInputElement>('input')?.value).toBe('Next block title');
    await click(button('Save')); expect(update).toHaveBeenCalledWith({ title: 'Next block title', custom: 'preserved' });
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={remove} />);
    expect(host.querySelector<HTMLInputElement>('input')?.value).toBe('Original');
    await click(button('Save')); expect(update).toHaveBeenLastCalledWith({ title: 'Original', custom: 'preserved' });
  });
  it('discards the previous draft when a closed block is reopened', async () => {
    const update = vi.fn(); const close = vi.fn(); const remove = vi.fn();
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={remove} />);
    await changeTitle('Discard on close'); await click(button('Cancel')); await render(null);
    await render(<BlockModal block={block()} plugin={plugin('custom')} onUpdate={update} onClose={close} onDelete={remove} />);
    expect(host.querySelector<HTMLInputElement>('input')?.value).toBe('Original');
    expect(update).not.toHaveBeenCalled(); expect(remove).not.toHaveBeenCalled();
  });
  it('keeps an unknown-plugin dialog dismissible without modifying its content', async () => {
    const close = vi.fn(); const update = vi.fn();
    await render(<BlockModal block={block()} onUpdate={update} onClose={close} onDelete={vi.fn()} />);
    expect(host.textContent).toContain('Plugin not found'); await click(host.querySelector('.block-modal')); expect(close).not.toHaveBeenCalled();
    await click(button('×')); expect(close).toHaveBeenCalledTimes(1); expect(update).not.toHaveBeenCalled();
  });
});
