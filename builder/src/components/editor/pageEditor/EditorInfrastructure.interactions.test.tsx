// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NestedLayoutElements from './NestedLayoutElements';
import PageVisibilityToggle from './PageVisibilityToggle';
import PluginSettingsErrorBoundary from './PluginSettingsErrorBoundary';
import type { LayoutNode, Plugin } from '../../../api/client';

vi.mock('../../../i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../i18n')>()),
  useI18n: () => ({ language: 'en', text: (message: string, values?: Record<string, unknown>) => message.replace(/\{(\w+)\}/g, (_, key) => String(values?.[key] ?? key)) }),
}));
let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const children: LayoutNode[] = [
  { id: 'card-1', type: 'block', plugin: 'card', data: { title: 'Saved card' } },
  { id: 'widget-1', type: 'block', plugin: 'custom-widget', data: { title: 'Saved widget' } },
  { id: 'row-1', type: 'container', flex: { display: 'flex', flexDirection: 'row-reverse', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'stretch' }, children: [] },
  { id: 'column-1', type: 'container', flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children: [] },
];
function nested(options: { nodes?: LayoutNode[]; plugins?: Plugin[]; deletable?: boolean } = {}) {
  const onSelect = vi.fn(), onMove = vi.fn(), onDelete = vi.fn();
  act(() => root.render(<NestedLayoutElements children={options.nodes ?? children} plugins={options.plugins ?? []} onSelect={onSelect} onMove={onMove} onDelete={options.deletable === false ? undefined : onDelete} />));
  return { onSelect, onMove, onDelete };
}
function rows() { return host.querySelectorAll<HTMLElement>('.editor-element-row'); }
function handle(index: number) { return rows()[index].querySelector<HTMLButtonElement>('.editor-element-row-drag')!; }
function transfer(value: string) { return { effectAllowed: '', dropEffect: '', setData: vi.fn(), getData: vi.fn(() => value) }; }

describe('nested layout editing', () => {
  it('explains how to populate an empty layout', () => {
    nested({ nodes: [] });
    expect(host.textContent).toContain('Drag an element from the element list and drop it into this layout.');
    expect(host.querySelectorAll('button')).toHaveLength(0);
  });
  it('labels blocks using the plugin catalog and distinguishes rows from columns', () => {
    nested({ plugins: [{ id: 'card', name: 'Card', schema: {}, ui_config: {} } as Plugin, { id: 'custom-widget', name: 'Custom widget', schema: {}, ui_config: {} } as Plugin] });
    const labels = [...host.querySelectorAll('.editor-element-row-main')].map((item) => item.textContent);
    expect(labels).toEqual(['Card (Saved card)', 'Custom widget (Saved widget)', 'Row', 'Column']);
  });
  it('uses the plugin ID as a label when a manifest is unavailable', () => {
    nested({ nodes: [children[1]] });
    expect(host.textContent).toContain('custom-widget (Saved widget)');
  });
  it('opens the exact selected node from both its row and edit action', () => {
    const { onSelect } = nested();
    act(() => rows()[1].querySelector<HTMLButtonElement>('.editor-element-row-main')!.click());
    expect(onSelect).toHaveBeenLastCalledWith('widget-1');
    act(() => rows()[0].querySelector<HTMLButtonElement>('[aria-label^="Edit "]')!.click());
    expect(onSelect).toHaveBeenLastCalledWith('card-1');
  });
  it('deletes only the requested node and supports read-only deletion controls', () => {
    const { onDelete } = nested();
    act(() => rows()[2].querySelector<HTMLButtonElement>('[aria-label^="Delete "]')!.click());
    expect(onDelete).toHaveBeenCalledOnce(); expect(onDelete).toHaveBeenCalledWith('row-1');
    nested({ deletable: false });
    expect(host.querySelector('[aria-label^="Delete "]')).toBeNull();
    expect(host.querySelector('[aria-label^="Edit "]')).not.toBeNull();
  });
  it('moves complete nodes by ID and destination index and clears drag state afterwards', () => {
    const { onMove } = nested(); const dataTransfer = transfer('card-1');
    act(() => Simulate.dragStart(handle(0), { dataTransfer } as any));
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', 'card-1');
    expect(dataTransfer.effectAllowed).toBe('move'); expect(rows()[0].className).toContain('dragging');
    act(() => { Simulate.dragOver(rows()[2], { dataTransfer } as any); Simulate.dragEnter(rows()[2], { dataTransfer } as any); });
    expect(dataTransfer.dropEffect).toBe('move'); expect(rows()[2].className).toContain('drop-target');
    act(() => Simulate.drop(rows()[2], { dataTransfer } as any));
    expect(onMove).toHaveBeenCalledWith('card-1', 2);
    expect([...rows()].every((row) => !row.className.includes('--dragging') && !row.className.includes('--drop-target'))).toBe(true);
  });
  it('falls back to the local dragged ID when a browser supplies no transfer data', () => {
    const { onMove } = nested(); const dataTransfer = transfer('');
    act(() => Simulate.dragStart(handle(1), { dataTransfer } as any));
    act(() => Simulate.drop(rows()[0], { dataTransfer } as any));
    expect(onMove).toHaveBeenCalledWith('widget-1', 0);
  });
  it('ignores a drop on the dragged node and finishes a cancelled drag', () => {
    const { onMove } = nested(); const dataTransfer = transfer('card-1');
    act(() => Simulate.dragStart(handle(0), { dataTransfer } as any));
    act(() => Simulate.drop(rows()[0], { dataTransfer } as any));
    expect(onMove).not.toHaveBeenCalled();
    act(() => Simulate.dragStart(handle(0), { dataTransfer } as any));
    act(() => Simulate.dragEnd(handle(0), { dataTransfer } as any));
    expect([...rows()].every((row) => !row.className.includes('--dragging'))).toBe(true);
  });
  it('ignores hover and empty drops when no layout drag is active', () => {
    const { onMove } = nested(); const dataTransfer = transfer('');
    act(() => { Simulate.dragOver(rows()[1], { dataTransfer } as any); Simulate.dragEnter(rows()[1], { dataTransfer } as any); Simulate.drop(rows()[1], { dataTransfer } as any); });
    expect(dataTransfer.dropEffect).toBe(''); expect(onMove).not.toHaveBeenCalled();
    expect(rows()[1].className).not.toContain('drop-target');
  });
});

describe('page-specific shared element visibility', () => {
  it.each(['navigation', 'footer'] as const)('shows a labeled %s visibility switch and explains when changes apply', (element) => {
    const onChange = vi.fn();
    act(() => root.render(<PageVisibilityToggle element={element} hidden={false} onChange={onChange} />));
    const control = host.querySelector<HTMLInputElement>('[role="switch"]')!;
    expect(control.checked).toBe(false);
    expect(control.closest('label')!.textContent).toContain(`Hide ${element} on this page`);
    expect(host.textContent).toContain('Other pages keep their own visibility settings. Save the page to apply.');
    act(() => control.click()); expect(onChange).toHaveBeenCalledWith(true);
    act(() => root.render(<PageVisibilityToggle element={element} hidden onChange={onChange} />));
    expect(control.checked).toBe(true);
    act(() => control.click()); expect(onChange).toHaveBeenLastCalledWith(false);
  });
});

function FailingSettings({ fail }: { fail: boolean }) {
  if (fail) throw new Error('Invalid setting fixture');
  return <div data-testid="healthy-settings">Settings restored</div>;
}
function boundary(fail: boolean, resetKey: unknown, onDelete?: () => void) {
  act(() => root.render(<div><button>Other editor control</button><PluginSettingsErrorBoundary resetKey={resetKey} onDelete={onDelete}><FailingSettings fail={fail} /></PluginSettingsErrorBoundary></div>));
}
function click(label: string) {
  const button = [...host.querySelectorAll('button')].find((item) => item.textContent === label)!;
  expect(button).toBeDefined(); act(() => button.click());
}
describe('plugin settings error recovery', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  it('renders healthy settings without a fallback alert', () => {
    boundary(false, 'saved'); expect(host.textContent).toContain('Settings restored');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });
  it('keeps other editor controls available when settings fail and logs the caught failure', () => {
    boundary(true, 'saved');
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('Settings unavailable');
    expect(host.textContent).toContain('Other editor control');
    expect(host.querySelector('[data-testid="healthy-settings"]')).toBeNull();
    expect(console.error).toHaveBeenCalledWith('Plugin settings failed to render:', expect.any(Error), expect.objectContaining({ componentStack: expect.any(String) }));
    expect([...host.querySelectorAll('button')].some((button) => button.textContent === 'Delete block')).toBe(false);
  });
  it('retries the same settings after the underlying error has been corrected', () => {
    boundary(true, 'same'); boundary(false, 'same');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    click('Try again'); expect(host.textContent).toContain('Settings restored');
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });
  it('clears the failure automatically when a different saved block is selected', () => {
    const selected = { id: 'first' };
    boundary(true, selected); boundary(false, { id: 'second' });
    expect(host.querySelector('[role="alert"]')).toBeNull(); expect(host.textContent).toContain('Settings restored');
  });
  it('keeps the fallback usable if a retry or a new saved value still fails', () => {
    boundary(true, 'first'); click('Try again');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    boundary(true, 'second');
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
    boundary(false, 'third'); expect(host.querySelector('[role="alert"]')).toBeNull();
  });
  it('lets the parent remove a broken block without invoking retry', () => {
    const onDelete = vi.fn(); boundary(true, 'saved', onDelete);
    click('Delete block'); expect(onDelete).toHaveBeenCalledOnce();
    expect(host.querySelector('[role="alert"]')).not.toBeNull();
  });
});
