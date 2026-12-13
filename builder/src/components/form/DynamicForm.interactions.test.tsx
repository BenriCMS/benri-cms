// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DynamicForm from './DynamicForm';

vi.mock('../../i18n', () => ({ useI18n: () => ({ language: 'en', text: (message: string) => message }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('./RichTextEditor', () => ({ default: () => null }));
vi.mock('./MediaPicker', () => ({ default: () => null }));
vi.mock('../ui', () => ({ ColorPicker: () => null, GradientPicker: () => null, SpacingControl: () => null, VisualSelect: () => null, IconPicker: () => null }));
vi.mock('../ui/primitives', () => ({ Input: (props: any) => <input {...props} />, Textarea: (props: any) => <textarea {...props} />, NativeSelect: (props: any) => <select {...props} /> }));

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });
function mount(properties: any, data: any = {}, fields: any = {}) {
  const onChange = vi.fn();
  act(() => root.render(<DynamicForm schema={{ properties }} uiConfig={{ fields }} data={data} onChange={onChange} />));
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
