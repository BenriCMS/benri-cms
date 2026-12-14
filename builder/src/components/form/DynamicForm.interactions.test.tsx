// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Simulate } from 'react-dom/test-utils';
import { themesApi } from '../../api/client';
import DynamicForm from './DynamicForm';

const controls = vi.hoisted(() => ({ colors: [] as any[], icons: [] as any[], media: [] as any[] }));
vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('./RichTextEditor', () => ({ default: () => null }));
vi.mock('./MediaPicker', () => ({ default: (props: any) => { controls.media.push(props); return null; } }));
vi.mock('../../utils/fontCatalog', async (importOriginal) => ({ ...(await importOriginal<typeof import('../../utils/fontCatalog')>()), installFontCatalogLink: vi.fn() }));
vi.mock('../ui', () => ({ ColorPicker: (props: any) => { controls.colors.push(props); return null; }, GradientPicker: () => null, SpacingControl: () => null, VisualSelect: () => null, IconPicker: (props: any) => { controls.icons.push(props); return null; } }));
vi.mock('../ui/primitives', () => ({ Input: (props: any) => <input {...props} />, Textarea: (props: any) => <textarea {...props} />, NativeSelect: (props: any) => <select {...props} /> }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  controls.colors.length = 0; controls.icons.length = 0; controls.media.length = 0;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); });
function mount(properties: any, data: any = {}, fields: any = {}, ui: any = {}) {
  const onChange = vi.fn();
  act(() => root.render(<DynamicForm schema={{ properties }} uiConfig={{ fields, ...ui }} data={data} onChange={onChange} />));
  return onChange;
}
function click(text: string, index = 0) {
  const matches = [...host.querySelectorAll('button')].filter((button) => button.textContent?.trim() === text);
  expect(matches.length).toBeGreaterThan(index);
  act(() => matches[index].click());
}

describe('stateful form interactions', () => {
  it('adds and removes string items while preserving unrelated saved data', () => {
    const onChange = mount({ tags: { type: 'array', items: { type: 'string' } } }, { retained: 'yes' });
    expect(host.textContent).toContain('No items');
    click('Add Item');
    expect(onChange).toHaveBeenLastCalledWith({ retained: 'yes', tags: [''] }, { tags: [''] });
    click('Add Item');
    expect(onChange.mock.lastCall?.[0].tags).toEqual(['', '']);
    click('Remove');
    expect(onChange.mock.lastCall?.[0].tags).toEqual(['']);
  });

  it('creates object defaults without manufacturing string values for arrays or booleans', () => {
    const onChange = mount({ items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string', default: 'New' }, children: { type: 'array' }, enabled: { type: 'boolean' }, other: { type: 'string' } } } } });
    click('+ Add Item');
    expect(onChange.mock.lastCall?.[0].items).toEqual([{ label: 'New', children: [], enabled: false, other: '' }]);
    click('Remove');
    expect(onChange.mock.lastCall?.[0].items).toEqual([]);
  });

  it('adds and removes nested objects using child schema defaults', () => {
    const onChange = mount({ menu: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, submenu: { type: 'array', items: { type: 'object', properties: { label: { type: 'string', default: 'Child' }, url: { type: 'string' } } } } } } } }, { menu: [{ label: 'Parent', submenu: [] }] });
    click('+ Add Submenu Item');
    expect(onChange.mock.lastCall?.[0].menu).toEqual([{ label: 'Parent', submenu: [{ label: 'Child', url: '' }] }]);
    const remove = host.querySelector('.nested-object-header button') as HTMLButtonElement;
    expect(remove).not.toBeNull();
    act(() => remove.click());
    expect(onChange.mock.lastCall?.[0].menu).toEqual([{ label: 'Parent', submenu: [] }]);
  });

  it('adds and removes nested strings without changing their parent', () => {
    const onChange = mount({ menu: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, tags: { type: 'array', items: { type: 'string' } } } } } }, { menu: [{ label: 'Parent', tags: ['Existing'] }] });
    click('+ Add');
    expect(onChange.mock.lastCall?.[0].menu).toEqual([{ label: 'Parent', tags: ['Existing', ''] }]);
    click('×');
    expect(onChange.mock.lastCall?.[0].menu).toEqual([{ label: 'Parent', tags: [''] }]);
  });

  it('switches publication state in both directions', () => {
    const onChange = mount({ status: { type: 'string', 'ui:widget': 'status-toggle' } }, { status: 'draft', title: 'Keep' });
    click('Draft');
    expect(onChange).toHaveBeenLastCalledWith({ status: 'published', title: 'Keep' }, { status: 'published' });
    click('✓ Published');
    expect(onChange).toHaveBeenLastCalledWith({ status: 'draft', title: 'Keep' }, { status: 'draft' });
  });

  it('allows independent text styles and restores none when the last style is removed', () => {
    const onChange = mount({ decoration: { type: 'array', items: { enum: ['none', 'bold', 'italic', 'underline'] } } }, { decoration: ['none'] });
    const bold = () => host.querySelector('[aria-label="Bold"]') as HTMLButtonElement;
    const italic = () => host.querySelector('[aria-label="Italic"]') as HTMLButtonElement;
    act(() => bold().click());
    expect(onChange.mock.lastCall?.[0].decoration).toEqual(['bold']);
    act(() => italic().click());
    expect(onChange.mock.lastCall?.[0].decoration).toEqual(['bold', 'italic']);
    act(() => bold().click()); act(() => italic().click());
    expect(onChange.mock.lastCall?.[0].decoration).toEqual(['none']);
  });

  it('selects position choices without losing saved fields', () => {
    const onChange = mount({ position: { type: 'string', enum: ['static', 'sticky', 'fixed'] } }, { position: 'static', title: 'Keep' });
    const fixed = [...host.querySelectorAll('button')].find((button) => button.textContent?.includes('Fixed'))!;
    act(() => fixed.click());
    expect(onChange).toHaveBeenCalledWith({ position: 'fixed', title: 'Keep' }, { position: 'fixed' });
  });
});


describe('form array and preference updates', () => {
  it('moves complete object items and ignores dropping onto the same item', () => {
    const items = [{ label: 'One', payload: { retained: true } }, { label: 'Two', payload: { retained: false } }];
    const onChange = mount({ items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' } } } } }, { items, title: 'Saved' });
    const handles = host.querySelectorAll('.array-object-drag-handle');
    const dataTransfer = { effectAllowed: '', dropEffect: '', setData: vi.fn(), getData: () => 'items:0' };
    act(() => Simulate.dragStart(handles[0], { dataTransfer } as any));
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'items:0');
    const rows = host.querySelectorAll('.array-object-item');
    act(() => Simulate.drop(rows[0], { dataTransfer } as any));
    expect(onChange).not.toHaveBeenCalled();
    act(() => Simulate.dragStart(handles[0], { dataTransfer } as any));
    act(() => { Simulate.dragOver(rows[1], { dataTransfer } as any); Simulate.dragEnter(rows[1], { dataTransfer } as any); });
    expect(rows[1].className).toContain('drop-target');
    act(() => Simulate.drop(rows[1], { dataTransfer } as any));
    expect(onChange).toHaveBeenLastCalledWith({ items: [items[1], items[0]], title: 'Saved' }, { items: [items[1], items[0]] });
    act(() => Simulate.dragEnd(handles[0], { dataTransfer } as any));
    expect([...rows].every((row) => !row.className.includes('dragging'))).toBe(true);
  });
  it('ignores a foreign drag before a form array drag starts', () => {
    const items = [{ label: 'One' }, { label: 'Two' }];
    const onChange = mount({ items: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' } } } } }, { items });
    const row = host.querySelector('.array-object-item')!;
    const dataTransfer = { dropEffect: 'none' };
    act(() => { Simulate.dragOver(row, { dataTransfer } as any); Simulate.dragEnter(row, { dataTransfer } as any); Simulate.drop(row, { dataTransfer } as any); });
    expect(onChange).not.toHaveBeenCalled();
    expect(dataTransfer.dropEffect).toBe('none');
  });
  it('updates ordinary checkbox fields in both directions', () => {
    const onChange = mount({ enabled: { type: 'boolean' } }, { enabled: false, title: 'Saved' });
    const input = host.querySelector('input[type="checkbox"]')!;
    act(() => Simulate.change(input, { target: { checked: true } } as any));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: true, title: 'Saved' }, { enabled: true });
    act(() => Simulate.change(input, { target: { checked: false } } as any));
    expect(onChange).toHaveBeenLastCalledWith({ enabled: false, title: 'Saved' }, { enabled: false });
  });
  it('updates boolean switch fields through their accessible control', () => {
    const onChange = mount({ enabled: { type: 'boolean', description: 'Toggle this option' } }, { enabled: false, title: 'Saved' }, { enabled: { type: 'switch' } });
    const control = host.querySelector<HTMLElement>('[role="switch"]')!;
    expect(control).not.toBeNull();
    act(() => control.click());
    expect(onChange).toHaveBeenCalledWith({ enabled: true, title: 'Saved' }, { enabled: true });
  });
  it('emits color changes while retaining authored values', () => {
    const onChange = mount({ text_color: { type: 'string' } }, { text_color: '#000000', title: 'Saved' });
    act(() => controls.colors[0].onChange('#abcdef'));
    expect(onChange).toHaveBeenCalledWith({ text_color: '#abcdef', title: 'Saved' }, { text_color: '#abcdef' });
  });
  it('loads a custom site font and saves its font stack', async () => {
    vi.spyOn(themesApi, 'getActiveConfig').mockResolvedValue({ custom_font: { source: 'google', family: 'Custom Family' } } as any);
    const onChange = mount({ font_family: { type: 'string' } }, { font_family: 'inherit', title: 'Saved' }, { font_family: { type: 'font-select' } });
    await act(async () => { await Promise.resolve(); });
    const select = host.querySelector('select')!;
    expect([...select.options].some((option) => option.textContent === 'Custom Family')).toBe(true);
    const stack = "'Custom Family', var(--theme-font-body)";
    act(() => Simulate.change(select, { target: { value: stack } } as any));
    expect(onChange).toHaveBeenCalledWith({ font_family: stack, title: 'Saved' }, { font_family: stack });
  });
  it('keeps built-in fonts available when the theme request fails', async () => {
    vi.spyOn(themesApi, 'getActiveConfig').mockRejectedValue(new Error('Theme unavailable'));
    mount({ font_family: { type: 'string' } }, {}, { font_family: { type: 'font-select' } });
    await act(async () => { await Promise.resolve(); });
    expect(host.querySelector('select')!.options.length).toBeGreaterThan(1);
    expect(host.textContent).toContain('Use site font');
  });
  it('does not apply an asynchronous font response after unmounting', async () => {
    let resolve!: (value: any) => void;
    vi.spyOn(themesApi, 'getActiveConfig').mockImplementation(() => new Promise((complete) => { resolve = complete; }));
    mount({ font_family: { type: 'string' } }, {}, { font_family: { type: 'font-select' } });
    act(() => root.render(<div>Different editor</div>));
    await act(async () => { resolve({ custom_font: { family: 'Late font' } }); await Promise.resolve(); });
    expect(host.textContent).toBe('Different editor');
  });
  it('retains the current custom font when an earlier uiConfig request finishes later', async () => {
    let resolveFirst!: (value: any) => void;
    let resolveSecond!: (value: any) => void;
    const request = vi.spyOn(themesApi, 'getActiveConfig')
      .mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    const schema = { properties: { font_family: { type: 'string' } } };
    const data = { font_family: 'inherit' };
    const onChange = vi.fn();
    act(() => root.render(<DynamicForm schema={schema} uiConfig={{ fields: { font_family: { type: 'font-select' } } }} data={data} onChange={onChange} />));
    expect(request).toHaveBeenCalledOnce();
    const select = host.querySelector('select')!;
    act(() => root.render(<DynamicForm schema={schema} uiConfig={{ fields: { font_family: { type: 'font-select', label: 'Updated font' } } }} data={data} onChange={onChange} />));
    expect(host.querySelector('select')).toBe(select);
    expect(request).toHaveBeenCalledTimes(2);
    await act(async () => { resolveSecond({ custom_font: { family: 'Current custom font' } }); });
    const labels = () => [...host.querySelector('select')!.options].map((option) => option.textContent);
    expect(labels()).toContain('Current custom font');
    await act(async () => { resolveFirst({ custom_font: { family: 'Stale custom font' } }); });
    expect(labels()).toContain('Current custom font');
    expect(labels()).not.toContain('Stale custom font');
    expect(onChange).not.toHaveBeenCalled();
  });
  it('updates nested media and icons without replacing their parent data', () => {
    const entry = { label: 'Parent', children: [{ image_url: '/old.png', icon: 'star', label: 'Child' }] };
    const onChange = mount({ entries: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, children: { type: 'array', items: { type: 'object', properties: { image_url: { type: 'string' }, icon: { type: 'string' }, label: { type: 'string' } } } } } } } }, { entries: [entry], title: 'Saved' });
    act(() => controls.media[0].onChange('/new.png'));
    expect(onChange.mock.lastCall?.[0].entries).toEqual([{ ...entry, children: [{ image_url: '/new.png', icon: 'star', label: 'Child' }] }]);
    act(() => controls.icons[controls.icons.length - 1].onChange('moon'));
    expect(onChange.mock.lastCall?.[0]).toMatchObject({ title: 'Saved', entries: [{ label: 'Parent', children: [{ image_url: '/new.png', icon: 'moon', label: 'Child' }] }] });
  });
  it('keeps enum array none exclusive and restores it when the last option is cleared', () => {
    const onChange = mount({ options: { type: 'array', items: { enum: ['none', 'one', 'two'] } } }, { options: ['none'] });
    const check = (index: number) => host.querySelectorAll('input[type="checkbox"]')[index];
    act(() => Simulate.change(check(1)));
    expect(onChange.mock.lastCall?.[0].options).toEqual(['one']);
    act(() => Simulate.change(check(2)));
    expect(onChange.mock.lastCall?.[0].options).toEqual(['one', 'two']);
    act(() => Simulate.change(check(0)));
    expect(onChange.mock.lastCall?.[0].options).toEqual(['none']);
    act(() => Simulate.change(check(1))); act(() => Simulate.change(check(1)));
    expect(onChange.mock.lastCall?.[0].options).toEqual(['none']);
  });
  it('keeps collapsible groups in sync with native disclosure changes', () => {
    mount({ title: { type: 'string' } }, {}, {}, { groups: { content: { fields: ['title'], collapsible: true, label: 'Content' } } });
    const details = host.querySelector('details')!;
    expect(details.open).toBe(false);
    act(() => { details.open = true; details.dispatchEvent(new Event('toggle', { bubbles: true })); });
    expect(details.open).toBe(true);
    act(() => { details.open = false; details.dispatchEvent(new Event('toggle', { bubbles: true })); });
    expect(details.open).toBe(false);
  });
});
