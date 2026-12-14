// @vitest-environment happy-dom
import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ContainerEditor from './ContainerEditor';
import type { ContainerNode, Plugin } from '../../api/client';

vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: 'en' } }) }));
let root: Root;
let container: HTMLDivElement;
let current: ContainerNode;
const update = vi.fn(); const remove = vi.fn(); const select = vi.fn(); const move = vi.fn(); const deleteElement = vi.fn();
const base = (direction: 'row' | 'column' = 'column'): ContainerNode => ({ id: 'section & one', type: 'container', flex: { display: 'flex', flexDirection: direction, flexWrap: 'nowrap', justifyContent: 'center', alignItems: 'stretch', gap: '1rem', width: '80%', borderRadius: '0.5rem' }, style: { color: 'red' }, children: [{ id: 'text', type: 'block', plugin: 'text-block', data: { content: '<p>Authored text</p>' } }, { id: 'nested', type: 'container', flex: { display: 'flex', flexDirection: 'row', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children: [] }] });
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement('div'); document.body.append(container); root = createRoot(container); vi.clearAllMocks(); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
async function mount(node = base(), extras: Record<string, any> = {}) { function Harness() { const [value, setValue] = useState(node); current = value; return <ContainerEditor container={value} onUpdate={(flex, style) => { update(flex, style); setValue({ ...value, flex, style }); }} onDelete={remove} onElementSelect={select} onElementMove={move} onElementDelete={deleteElement} plugins={[{ id: 'text-block', name: 'Text' }] as Plugin[]} {...extras} />; } await act(async () => root.render(<Harness />)); }
function query<T extends Element = HTMLElement>(selector: string): T { const item = document.querySelector<T>(selector); expect(item, selector).not.toBeNull(); return item!; }
async function click(element: Element) { await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function input(element: HTMLInputElement, value: string) { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); await act(async () => { element.dispatchEvent(new Event('input', { bubbles: true })); element.dispatchEvent(new Event('change', { bubbles: true })); }); }
function section(label: string) { const item = [...container.querySelectorAll<HTMLElement>('.form-field')].find((item) => item.querySelector('.form-label')?.textContent === label); expect(item, label).toBeDefined(); return item!; }
function tab(label: string) { return [...container.querySelectorAll('button')].find((item) => item.textContent?.trim() === label)!; }
async function nativeDrag(element: Element, type: string, transfer: DataTransfer) { const event = new Event(type, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: transfer }); await act(async () => element.dispatchEvent(event)); }

describe('container layout controls', () => {
  it('provides a readonly encoded section link and selects it for copying', async () => {
    await mount(); const link = query<HTMLInputElement>('input[readonly]'); expect(link.value).toBe('#section%20%26%20one');
    await act(async () => link.focus()); expect(link.selectionStart).toBe(0); expect(link.selectionEnd).toBe(link.value.length); expect(update).not.toHaveBeenCalled();
  });
  it('persists container width, gap and border radius without discarding unrelated settings', async () => {
    await mount(); await input(query<HTMLInputElement>('[aria-label="Content width"]'), '55'); await input(query<HTMLInputElement>('[aria-label="Spacing"]'), '28'); await input(query<HTMLInputElement>('[aria-label="Border radius"]'), '12');
    expect(current.flex).toMatchObject({ width: '55%', gap: '28px', borderRadius: '12px', justifyContent: 'center' }); expect(current.style).toEqual({ color: 'red' }); expect(current.children).toHaveLength(2);
  });
  it.each([['2rem', '3em', '32', '48'], ['invalid', 'bad', '16', '0'], ['-5px', '200px', '0', '64']] as const)('normalizes saved spacing %s and radius %s for the sliders', async (gap, radius, expectedGap, expectedRadius) => {
    const node = base(); node.flex.gap = gap; node.flex.borderRadius = radius; node.flex.width = '200px'; await mount(node);
    expect(query<HTMLInputElement>('[aria-label="Spacing"]').value).toBe(expectedGap); expect(query<HTMLInputElement>('[aria-label="Border radius"]').value).toBe(expectedRadius); expect(query<HTMLInputElement>('[aria-label="Content width"]').value).toBe('100'); expect(update).not.toHaveBeenCalled();
  });
  it('positions a column by margins without changing its flex layout', async () => {
    await mount(); const positions = section('Position on page'); await click(positions.querySelector('[aria-label="Center"]')!);
    expect(current.style).toMatchObject({ 'margin-left': 'auto', 'margin-right': 'auto', color: 'red' }); expect(current.flex.justifyContent).toBe('center');
    await click(positions.querySelector('[aria-label="Right"]')!); expect(current.style).toMatchObject({ 'margin-left': 'auto', 'margin-right': '0' });
    await click(positions.querySelector('[aria-label="Left"]')!); expect(current.style).toMatchObject({ 'margin-left': '0', 'margin-right': 'auto' });
  });
  it('positions a row with alignSelf and removes a stale column text alignment', async () => {
    const node = base('row'); node.style = { color: 'red', 'text-align': 'right' }; await mount(node);
    await click(section('Position on page').querySelector('[aria-label="Center"]')!);
    expect(current.flex).toMatchObject({ justifyContent: 'flex-start', alignSelf: 'center' }); expect(current.style).toMatchObject({ 'margin-left': 'auto', 'margin-right': 'auto' }); expect(current.style?.['text-align']).toBeUndefined();
    expect(container.textContent).not.toContain('Content orientation');
  });
  it('keeps content orientation and text alignment in sync for a column', async () => {
    await mount();
    for (const [name, alignItems, textAlign] of [['Right', 'flex-end', 'right'], ['Center', 'center', 'center'], ['Left', 'flex-start', 'left']] as const) {
      await click(section('Content orientation').querySelector(`[aria-label="${name}"]`)!); expect(current.flex.alignItems).toBe(alignItems); expect(current.style?.['text-align']).toBe(textAlign);
    }
  });
  it('preserves the border color when changing line style and uses a wider double border', async () => {
    const node = base(); node.flex.border = '2px dashed rgba(1, 2, 3, 0.5)'; await mount(node);
    await click(query('[aria-label="Double line"]')); expect(current.flex.border).toBe('3px double rgba(1, 2, 3, 0.5)');
    await click(query('[aria-label="Line"]')); expect(current.flex.border).toBe('1px solid rgba(1, 2, 3, 0.5)');
    await click(query('[aria-label="Dashed"]')); expect(current.flex.border).toBe('1px dashed rgba(1, 2, 3, 0.5)');
  });
  it('edits the actual background color picker and can reset the selected color', async () => {
    await mount(); await click(query('[aria-label="Open color picker"]')); await click(query('[aria-label="Choose a custom color"]')); await input(query<HTMLInputElement>('[aria-label="Hex color"]'), '123456'); expect(current.flex.backgroundColor).toBe('#123456');
    const reset = [...document.querySelectorAll('button')].find((item) => item.textContent === 'Reset')!; await click(reset); expect(current.flex.backgroundColor).toBe('#ffffff'); expect(current.style).toEqual({ color: 'red' });
  });
  it('limits background-only editing and hides deletion for the page root', async () => {
    await mount(base(), { backgroundOnly: true, isRoot: true }); expect(container.querySelector('[role="tablist"]')).toBeNull(); expect(container.querySelector('[aria-label="Content width"]')).toBeNull(); expect(container.querySelector('.container-editor-delete')).toBeNull();
    await click(query('[aria-label="Open color picker"]')); await click(query('[aria-label="Choose a custom color"]')); await input(query<HTMLInputElement>('[aria-label="Hex color"]'), 'ABCDEF'); expect(current.flex.backgroundColor).toBe('#ABCDEF');
  });
  it('deletes only when requested and keeps embedded controls accessible without an extra heading', async () => {
    await mount(base('row'), { embedded: true }); expect(container.querySelector('.container-editor-header')).toBeNull(); await click(query('.container-editor-delete button')); expect(remove).toHaveBeenCalledOnce(); expect(update).not.toHaveBeenCalled();
  });
});

describe('container nested elements', () => {
  it('opens and deletes a named child through real shared element rows', async () => {
    await mount(); await click(tab('Elements')); expect(container.textContent).toContain('Authored text');
    await click(query('.editor-element-row-main')); expect(select).toHaveBeenCalledWith('text');
    await click(query('.navbar-element-icon-button--danger')); expect(deleteElement).toHaveBeenCalledWith('text'); expect(remove).not.toHaveBeenCalled();
    await click(tab('General')); expect(container.querySelector('[aria-label="Content width"]')).not.toBeNull();
  });
  it('moves a child using native drag events and clears the drag styling after dropping', async () => {
    await mount(); await click(tab('Elements')); const transfer = new DataTransfer();
    const rows = () => [...container.querySelectorAll('.editor-element-row')];
    await nativeDrag(rows()[0].querySelector('.editor-element-row-drag')!, 'dragstart', transfer); expect(transfer.getData('text/plain')).toBe('text'); expect(rows()[0].className).toContain('--dragging');
    await nativeDrag(rows()[1], 'dragenter', transfer); expect(rows()[1].className).toContain('--drop-target');
    await nativeDrag(rows()[1], 'dragover', transfer); expect(transfer.dropEffect).toBe('move');
    await nativeDrag(rows()[1], 'drop', transfer); expect(move).toHaveBeenCalledWith('text', 1); expect(container.querySelector('.editor-element-row--dragging')).toBeNull();
  });
  it('ignores a drop onto the same child and handles cancelling a drag', async () => {
    await mount(); await click(tab('Elements')); const transfer = new DataTransfer(); const first = query('.editor-element-row'); const handle = first.querySelector('.editor-element-row-drag')!;
    await nativeDrag(handle, 'dragstart', transfer); await nativeDrag(first, 'drop', transfer); expect(move).not.toHaveBeenCalled();
    await nativeDrag(handle, 'dragstart', transfer); await nativeDrag(handle, 'dragend', transfer); expect(container.querySelector('.editor-element-row--dragging')).toBeNull();
  });
  it('shows guidance for an empty container and permits viewing children without modification callbacks', async () => {
    const empty = base(); empty.children = []; await mount(empty); await click(tab('Elements')); expect(container.textContent).toContain('Drag an element from the element list');
  });
});
