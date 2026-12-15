// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LayersPanel from './LayersPanel';
import type { ContainerNode, LayoutNode, Plugin } from '../../api/client';

const boundary = vi.hoisted(() => ({
  callbacks: {} as Pick<ComponentProps<typeof import('@dnd-kit/core').DndContext>, 'onDragStart' | 'onDragOver' | 'onDragEnd'>,
  language: 'en' as 'en' | 'pl',
}));
vi.mock('@dnd-kit/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@dnd-kit/core')>();
  return { ...actual, DndContext: (props: ComponentProps<typeof actual.DndContext>) => {
    boundary.callbacks = props;
    return <actual.DndContext {...props} />;
  } };
});
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ preferences: { language: boundary.language } }) }));
let root: Root;
let container: HTMLDivElement;
const select = vi.fn();
const part = vi.fn();
const hover = vi.fn();
const move = vi.fn();
const block = (id: string, plugin = 'text-block', children?: LayoutNode[]): LayoutNode => ({ id, type: 'block', plugin, data: {}, ...(children ? { children } : {}) });
const layout = (id: string, children: LayoutNode[] = [], direction: 'row' | 'column' = 'column'): ContainerNode => ({ id, type: 'container', flex: { display: 'flex', flexDirection: direction, flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children });
const tree = () => layout('root', [layout('row', [block('text'), block('image', 'image-block')], 'row'), block('button', 'button'), block('slider', 'slider', [layout('slide-one', [block('slide-image', 'image-block')]), block('slide-two', 'text-block')])]);
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; container = document.createElement('div'); document.body.append(container); root = createRoot(container); vi.clearAllMocks(); boundary.language = 'en'; boundary.callbacks = {}; });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
async function mount(node: LayoutNode = tree(), extras: Record<string, any> = {}) { await act(async () => root.render(<LayersPanel root={node} plugins={[{ id: 'text-block', name: 'Rich text' }, { id: 'slider', name: 'Slider' }] as Plugin[]} selectedNodeId={null} selectedPagePart={null} hoveredNodeId={null} onNodeSelect={select} onPagePartSelect={part} onNodeHover={hover} onNodeMove={move} {...extras} />)); }
function query(selector: string) { const item = container.querySelector<HTMLElement>(selector); expect(item, selector).not.toBeNull(); return item!; }
function row(name: string) { const item = [...container.querySelectorAll<HTMLElement>('.layers-node-row')].find((item) => item.querySelector('.layers-node-label')?.textContent === name); expect(item, name).toBeDefined(); return item!; }
async function click(element: Element) { await act(async () => element.dispatchEvent(new MouseEvent('click', { bubbles: true }))); }
async function drag(phase: 'onDragStart' | 'onDragOver' | 'onDragEnd', active: string, over: string | null = null) { await act(async () => boundary.callbacks[phase]!({ active: { id: active }, over: over ? { id: over } : null } as never)); }

describe('layer selection and expansion', () => {
  it('expands branches independently without changing selection and supports collapse/expand all', async () => {
    await mount(); expect(container.textContent).not.toContain('Rich text');
    await click(row('Row').querySelector('button')!); expect(container.textContent).toContain('Rich text'); expect(select).not.toHaveBeenCalled();
    await click(row('Row').querySelector('button')!); expect(container.textContent).not.toContain('Rich text');
    await click(query('[title="Expand all"]')); expect(container.textContent).toContain('Rich text'); expect(container.textContent).toContain('image-block');
    expect(container.querySelectorAll('.layers-node-children')).toHaveLength(3);
    await click(query('[title="Collapse all"]')); expect(container.querySelectorAll('.layers-node-children')).toHaveLength(0);
  });
  it('automatically expands ancestors of the selected nested slider element', async () => {
    await mount(tree(), { selectedNodeId: 'slide-image', hoveredNodeId: 'slide-image' });
    const selected = query('.layers-node-row--selected');
    expect(selected.textContent).toContain('image-block'); expect(selected.className).toContain('--hovered'); expect(selected.style.paddingLeft).toBe('56px');
    await click(selected); expect(select).toHaveBeenCalledWith('slide-image');
    await mount(tree(), { selectedNodeId: 'missing-node' }); expect(select).toHaveBeenCalledTimes(1);
  });
  it('selects page, navigation and footer settings separately and clears content hover on those layers', async () => {
    await mount(tree(), { selectedPagePart: 'navigation' });
    expect(row('Navigation').className).toContain('--selected');
    for (const [label, expected] of [['Page settings', 'page'], ['Navigation', 'navigation'], ['Footer', 'footer']] as const) { await click(row(label)); expect(part).toHaveBeenLastCalledWith(expected); }
    await act(async () => row('Navigation').dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(hover).toHaveBeenLastCalledWith(null);
    await click(row('Page layout')); expect(select).toHaveBeenLastCalledWith('root');
  });
  it('reports hover entry and exit without selecting a content node', async () => {
    await mount(); const button = row('button');
    await act(async () => button.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })));
    expect(hover).toHaveBeenLastCalledWith('button');
    await act(async () => button.dispatchEvent(new MouseEvent('mouseout', { bubbles: true })));
    expect(hover).toHaveBeenLastCalledWith(null); expect(select).not.toHaveBeenCalled();
  });
  it('collapses the panel and restores its content when reopened', async () => {
    await mount(); await click(query('[aria-label="Collapse layers panel"]')); expect(container.querySelector('.layers-panel-content')).toBeNull();
    await click(query('[aria-label="Expand layers panel"]')); expect(container.querySelector('.layers-panel-content')).not.toBeNull();
  });
  it('shows an empty state and supports a root block containing nested layout', async () => {
    await mount(layout('empty')); expect(container.textContent).toContain('No page content yet');
    await mount(block('root-block', 'slider', [layout('nested', [])])); expect(container.textContent).toContain('Column'); expect(container.textContent).not.toContain('No page content yet');
  });
});

describe('layer drag contract', () => {
  it('moves nodes into another container or slider at the end of its existing children', async () => {
    await mount(); await drag('onDragStart', 'button'); expect(query('.layers-panel').className).toContain('--dragging');
    await drag('onDragOver', 'button', 'row'); expect(move).toHaveBeenLastCalledWith('button', 'row', 2);
    await drag('onDragOver', 'button', 'slider'); expect(move).toHaveBeenLastCalledWith('button', 'slider', 2);
    await drag('onDragEnd', 'button', null); expect(query('.layers-panel').className).not.toContain('--dragging');
  });
  it('reorders siblings under ordinary containers and slider blocks', async () => {
    await mount(); await drag('onDragEnd', 'text', 'image'); expect(move).toHaveBeenLastCalledWith('text', 'row', 1);
    await drag('onDragEnd', 'slide-one', 'slide-two'); expect(move).toHaveBeenLastCalledWith('slide-one', 'slider', 1);
    await drag('onDragEnd', 'button', 'slider'); expect(move).toHaveBeenLastCalledWith('button', 'root', 2);
  });
  it('ignores cancelled, unchanged, unknown, noncontainer and existing-parent drag targets', async () => {
    await mount();
    for (const [active, over] of [['button', null], ['button', 'button'], ['unknown', 'row'], ['button', 'unknown'], ['button', 'text'], ['text', 'row']] as const) await drag('onDragOver', active, over);
    for (const [active, over] of [['button', null], ['button', 'button'], ['unknown', 'row'], ['button', 'unknown'], ['text', 'button']] as const) await drag('onDragEnd', active, over);
    expect(move).not.toHaveBeenCalled();
  });
});
