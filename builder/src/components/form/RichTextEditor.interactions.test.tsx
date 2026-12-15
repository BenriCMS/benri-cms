// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RichTextEditor from './RichTextEditor';

const fixture = vi.hoisted(() => ({
  instances: [] as any[],
  withoutToolbar: false,
  withoutListPicker: false,
  text: (message: string, values?: Record<string, unknown>) => message.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key] ?? key)),
}));
vi.mock('../../i18n', () => ({ useI18n: () => ({ text: fixture.text, language: 'en' }) }));
vi.mock('../../utils/fontCatalog', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../utils/fontCatalog')>()), installFontCatalogLink: vi.fn() }));
vi.mock('quill', () => ({
  default: class {
    static import = vi.fn(() => ({}));
    static register = vi.fn();
    root = document.createElement('div');
    toolbar: HTMLDivElement | null = null;
    options: any;
    selection: any = null;
    listeners = new Map<string, Set<() => void>>();
    getSelection = vi.fn(() => this.selection);
    setSelection = vi.fn();
    disable = vi.fn();
    clipboard = { dangerouslyPasteHTML: vi.fn((html: string) => { this.root.innerHTML = html; }) };
    on = vi.fn((event: string, callback: () => void) => { if (!this.listeners.has(event)) this.listeners.set(event, new Set()); this.listeners.get(event)!.add(callback); });
    off = vi.fn((event: string, callback: () => void) => { this.listeners.get(event)?.delete(callback); });
    getModule = vi.fn((name: string) => name === 'toolbar' && this.toolbar ? { container: this.toolbar } : undefined);
    constructor(container: HTMLElement, options: any) {
      this.options = options;
      this.root.className = 'ql-editor'; container.append(this.root);
      container.classList.add('ql-container', 'ql-snow');
      if (!fixture.withoutToolbar) {
        this.toolbar = document.createElement('div'); this.toolbar.className = 'ql-toolbar';
        this.toolbar.innerHTML = `
          <button class="ql-bold"></button><button class="ql-header" value="2"></button>
          <button class="ql-indent" value="-1"></button><button class="ql-indent" value="+1"></button>
          <button class="ql-align"></button><button class="ql-align" value="right"></button>
          <button class="ql-custom"></button><button class="ql-list" value="unknown"></button>
          <span class="ql-picker ql-header"><span class="ql-picker-label" data-value="2"></span><span class="ql-picker-item"></span><span class="ql-picker-item" data-value="3"></span></span>
          <span class="ql-picker ql-font"><span class="ql-picker-label"></span></span>
          <span class="ql-picker ql-size"><span class="ql-picker-label"></span></span>
          <span class="ql-picker ql-color"><span class="ql-picker-label"></span></span>
          <span class="ql-picker ql-background"><span class="ql-picker-label"></span></span>
          <span class="ql-picker"><span class="ql-picker-label"></span></span>`;
        if (!fixture.withoutListPicker) this.toolbar.insertAdjacentHTML('beforeend', '<span class="ql-picker ql-list"><span class="ql-picker-label" data-value="ordered"></span><span class="ql-picker-item"></span><span class="ql-picker-item" data-value="bullet"></span><span class="ql-picker-item" data-value="check"></span></span>');
        container.before(this.toolbar);
      }
      fixture.instances.push(this);
    }
  },
}));
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  fixture.instances.length = 0; fixture.withoutToolbar = false; fixture.withoutListPicker = false;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });
function mount(value = '<p>Saved</p>', onChange = vi.fn(), placeholder?: string) {
  act(() => root.render(<RichTextEditor value={value} onChange={onChange} placeholder={placeholder} />));
  return { editor: fixture.instances[fixture.instances.length - 1], onChange };
}
function change(editor: any, html: string) {
  act(() => { editor.root.innerHTML = html; for (const listener of editor.listeners.get('text-change') ?? []) listener(); });
}

describe('rich text editing contract', () => {
  it('initializes the saved HTML once and supplies formatting and history options', () => {
    const { editor, onChange } = mount('<p>Authored <strong>text</strong></p>', vi.fn(), 'Write something');
    expect(editor.clipboard.dangerouslyPasteHTML).toHaveBeenCalledOnce();
    expect(editor.clipboard.dangerouslyPasteHTML).toHaveBeenCalledWith('<p>Authored <strong>text</strong></p>');
    expect(editor.root.innerHTML).toBe('<p>Authored <strong>text</strong></p>');
    expect(editor.options).toMatchObject({ theme: 'snow', placeholder: 'Write something', modules: { history: { userOnly: true, maxStack: 100 } } });
    expect(editor.options.formats).toEqual(expect.arrayContaining(['link', 'list', 'font', 'size', 'color', 'background']));
    expect(editor.root.dataset.placeholder).toBe('Write something');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('emits authored HTML, suppresses duplicate changes and normalizes Quill empty paragraphs', () => {
    const { editor, onChange } = mount();
    change(editor, '<p>Edited <em>content</em></p>');
    expect(onChange).toHaveBeenLastCalledWith('<p>Edited <em>content</em></p>');
    change(editor, '<p>Edited <em>content</em></p>');
    expect(onChange).toHaveBeenCalledOnce();
    change(editor, '<p><br></p>');
    expect(onChange).toHaveBeenLastCalledWith('');
    change(editor, '<p><br></p>'); expect(onChange).toHaveBeenCalledTimes(2);
  });
  it('accepts external HTML while retaining the current selection', () => {
    const onChange = vi.fn(); const { editor } = mount('<p>Initial</p>', onChange);
    editor.selection = { index: 3, length: 1 };
    mount('<p>External</p>', onChange);
    expect(fixture.instances).toHaveLength(1);
    expect(editor.root.innerHTML).toBe('<p>External</p>');
    expect(editor.setSelection).toHaveBeenCalledWith({ index: 3, length: 1 });
    editor.selection = null; editor.setSelection.mockClear();
    mount('<p>Another update</p>', onChange);
    expect(editor.root.innerHTML).toBe('<p>Another update</p>');
    expect(editor.setSelection).not.toHaveBeenCalled();
  });
  it('uses the latest callback without echoing a parent acknowledgement into Quill', () => {
    const original = vi.fn(), latest = vi.fn(); const { editor } = mount('<p>Initial</p>', original);
    change(editor, '<p>Local</p>');
    expect(original).toHaveBeenCalledWith('<p>Local</p>');
    mount('<p>Local</p>', latest);
    expect(editor.clipboard.dangerouslyPasteHTML).toHaveBeenCalledTimes(1);
    change(editor, '<p>Next</p>');
    expect(latest).toHaveBeenCalledWith('<p>Next</p>');
    expect(original).toHaveBeenCalledOnce();
    expect(editor.listeners.get('text-change').size).toBe(1);
  });
  it('disables Quill, removes its toolbar and unsubscribes when the editor unmounts', () => {
    const { editor, onChange } = mount();
    act(() => root.render(<div>Another screen</div>));
    expect(editor.disable).toHaveBeenCalledOnce();
    expect(host.querySelector('.ql-toolbar')).toBeNull();
    expect(editor.listeners.get('text-change').size).toBe(0);
    change(editor, '<p>Stale event</p>'); expect(onChange).not.toHaveBeenCalled();
  });
  it.each([['withoutToolbar', true], ['withoutListPicker', true]] as const)('supports a Quill instance with %s', (key, value) => {
    fixture[key] = value;
    const { editor, onChange } = mount('', vi.fn());
    change(editor, '<p>Typed</p>'); expect(onChange).toHaveBeenCalledWith('<p>Typed</p>');
  });
});

describe('rich text toolbar interaction', () => {
  it('labels toolbar buttons and picker choices for assistive technology', () => {
    mount();
    for (const [selector, label] of [['.ql-bold', 'Bold'], ['button.ql-header', 'Heading 2'], ['button.ql-indent[value="-1"]', 'Decrease indent'], ['button.ql-indent[value="+1"]', 'Increase indent'], ['button.ql-align:not([value])', 'Align left'], ['button.ql-align[value="right"]', 'Align right'], ['button.ql-custom', 'custom'], ['.ql-font .ql-picker-label', 'Font family'], ['.ql-size .ql-picker-label', 'Text size'], ['.ql-color .ql-picker-label', 'Text color'], ['.ql-background .ql-picker-label', 'Highlight color'], ['.ql-header .ql-picker-item:not([data-value])', 'Normal text'], ['.ql-list .ql-picker-item[data-value="check"]', 'Checklist']]) {
      const element = host.querySelector(selector)!;
      expect(element.getAttribute('aria-label')).toBe(label);
      expect(element.getAttribute('title')).toBe(label);
    }
    expect(host.querySelector('.ql-header .ql-picker-label')!.getAttribute('data-localized-label')).toBe('Heading 2');
  });
  it('closes other pickers inside the toolbar and all pickers on outside clicks', () => {
    mount();
    const font = host.querySelector('.ql-picker.ql-font')!, size = host.querySelector('.ql-picker.ql-size')!;
    font.classList.add('ql-expanded'); size.classList.add('ql-expanded');
    act(() => font.querySelector('.ql-picker-label')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    expect(font.classList.contains('ql-expanded')).toBe(true);
    expect(size.classList.contains('ql-expanded')).toBe(false);
    font.classList.add('ql-expanded'); size.classList.add('ql-expanded');
    act(() => host.querySelector('button.ql-bold')!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    expect(font.classList.contains('ql-expanded')).toBe(true);
    act(() => document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
    expect(font.classList.contains('ql-expanded')).toBe(false);
    expect(size.classList.contains('ql-expanded')).toBe(false);
  });
  it('updates heading labels and list icons when Quill changes picker values', async () => {
    mount();
    const heading = host.querySelector('.ql-header .ql-picker-label')!, list = host.querySelector('.ql-list .ql-picker-label')!;
    const initialIcon = list.innerHTML;
    await act(async () => { heading.setAttribute('data-value', '4'); list.setAttribute('data-value', 'bullet'); await Promise.resolve(); });
    expect(heading.getAttribute('aria-label')).toBe('Heading 4');
    expect(list.innerHTML).toContain('<svg');
    expect(list.innerHTML).not.toBe(initialIcon);
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { callback(0); return 1; });
    act(() => list.parentElement!.click());
    expect(requestFrame).toHaveBeenCalledOnce();
  });
});
