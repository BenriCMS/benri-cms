// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PageEditor from './PageEditor';
import type LayoutCanvas from './LayoutCanvas';
import type LayersPanel from './LayersPanel';
import type { Page, LayoutNode } from '../../api/client';

const state = vi.hoisted(() => ({ id: 'existing', demo: null as null | object, navigate: vi.fn(), canvas: null as ComponentProps<typeof LayoutCanvas> | null, layers: null as ComponentProps<typeof LayersPanel> | null, dnd: null as ComponentProps<typeof import('@dnd-kit/core').DndContext> | null, settings: null as null | { data: Record<string, unknown>; onChange: (data: Record<string, unknown>) => void; onDelete?: () => void; onParentSelect?: () => void } }));
const api = vi.hoisted(() => ({ get: vi.fn(), create: vi.fn(), update: vi.fn(), plugins: vi.fn(), siteGet: vi.fn(), siteUpdate: vi.fn(), identity: vi.fn(), notFound: vi.fn() }));
vi.mock('../../api/client', () => ({ pagesApi: { get: api.get, create: api.create, update: api.update }, pluginsApi: { list: api.plugins }, siteElementsApi: { get: api.siteGet, update: api.siteUpdate }, siteIdentityApi: { get: api.identity }, notFoundPageApi: { get: api.notFound }, seoApi: { getSettings: vi.fn() } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ demo: state.demo }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../../i18n', async importOriginal => ({ ...await importOriginal<typeof import('../../i18n')>(), useI18n: () => ({ text: (value: string) => value, language: 'en' }) }));
vi.mock('react-router-dom', () => ({ useParams: () => ({ id: state.id }), useNavigate: () => state.navigate, Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('@dnd-kit/core', async importOriginal => ({ ...await importOriginal<typeof import('@dnd-kit/core')>(), DndContext: (props: ComponentProps<typeof import('@dnd-kit/core').DndContext>) => { state.dnd = props; return <>{props.children}</>; } }));
vi.mock('./LayoutCanvas', () => ({ default: (props: ComponentProps<typeof LayoutCanvas>) => { state.canvas = props; return <div data-canvas>{JSON.stringify(props.root)}</div>; } }));
vi.mock('./LayersPanel', () => ({ default: (props: ComponentProps<typeof LayersPanel>) => { state.layers = props; return <div data-layers />; } }));
vi.mock('./BlockPalette', () => ({ default: () => null }));
vi.mock('../form/RichTextEditor', () => ({ default: () => null }));
vi.mock('../screens/Settings', () => ({ default: () => null }));

vi.mock('./pageEditor/editors/HeroSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/HeroSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/CtaSectionSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/CtaSectionSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/FeatureGridSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/FeatureGridSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/CardSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/CardSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/CounterSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/CounterSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/SliderSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/SliderSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/ContentGridSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/ContentGridSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/StepsSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/StepsSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/GallerySettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/GallerySettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/FaqSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/FaqSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/TabsSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/TabsSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/DataTableSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/DataTableSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });
vi.mock('./pageEditor/editors/BlogPostViewSettingsEditor', async importOriginal => { const original = await importOriginal<typeof import('./pageEditor/editors/BlogPostViewSettingsEditor')>(); return { default: (props: ComponentProps<typeof original.default>) => { state.settings = props as unknown as NonNullable<typeof state.settings>; return <original.default {...props} />; } }; });

let host: HTMLDivElement;
let root: Root;
const initialRoot = (): LayoutNode => ({ type: 'container', id: 'root', flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children: [{ type: 'block', id: 'paragraph', plugin: 'raw-html', data: { html: '<p>Hello</p>' } }] });
let page: Page;
async function mount() { await act(async () => { root.render(<PageEditor />); }); await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); }); }
function button(text: string) { const result = Array.from(host.querySelectorAll('button')).find(el => el.textContent?.trim() === text); expect(result, `button ${text}`).toBeDefined(); return result!; }
async function click(text: string) { await act(async () => { button(text).click(); }); }
async function input(id: string, value: string) {
  const element = host.querySelector<HTMLInputElement>(`#${id}`)!;
  expect(element).not.toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value); element.dispatchEvent(new Event('input', { bubbles: true })); });
}
function shortcut(key: string, options: KeyboardEventInit = {}) { act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options })); }); }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('alert', vi.fn()); vi.stubGlobal('confirm', vi.fn(() => true));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  state.id = 'existing'; state.demo = null; state.navigate.mockReset(); state.canvas = null; state.layers = null; state.settings = null;
  page = { id: 'existing', path: '/about', layout: { title: 'About', root: initialRoot() } };
  api.get.mockReset().mockImplementation(async () => page); api.create.mockReset().mockResolvedValue(undefined); api.update.mockReset().mockResolvedValue(undefined);
  api.plugins.mockReset().mockResolvedValue([{ id: 'raw-html', name: 'Custom HTML', schema: { type: 'object', properties: { html: { type: 'string' } } } }]);
  api.siteGet.mockReset().mockResolvedValue({ navigation: { brand_name: 'Site' }, footer: { copyright: 'Saved' } }); api.siteUpdate.mockReset().mockResolvedValue(undefined); api.identity.mockResolvedValue({ title: 'Site' }); api.notFound.mockResolvedValue({ page_id: null });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('PageEditor persistence', () => {
  it('loads the page and saves its layout and current route without rewriting unchanged global settings', async () => {
    await mount(); await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', page.layout, '/about');
    expect(api.siteUpdate).not.toHaveBeenCalled();
  });
  it('saves edited path and title', async () => {
    await mount(); await input('page-path', '/new-route'); await input('page-title', 'New title'); await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ title: 'New title' }), '/new-route');
  });
  it('rejects a route without the leading slash', async () => {
    await mount(); await input('page-path', 'invalid'); await click('Save Page');
    expect(alert).toHaveBeenCalledWith('Path must start with /'); expect(api.update).not.toHaveBeenCalled();
  });
  it('creates a new page then navigates to its editor', async () => {
    state.id = 'new'; await mount(); await input('page-path', '/created'); await click('Save Page');
    expect(api.get).not.toHaveBeenCalled(); expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ id: expect.stringMatching(/^page-/), path: '/created' }));
    expect(state.navigate).toHaveBeenCalledWith(expect.stringMatching(/^\/pages\/page-/));
  });
  it('shows save failure and permits a retry', async () => {
    await mount(); api.update.mockRejectedValueOnce(new Error('offline')); await click('Save Page');
    expect(alert).toHaveBeenCalledWith('Failed to save page. Please try again.');
    await click('Save Page'); expect(api.update).toHaveBeenCalledTimes(2);
  });
  it('does not save or preview until site settings can be loaded', async () => {
    api.siteGet.mockRejectedValue(new Error('offline')); await mount(); await click('Save Page');
    expect(api.update).not.toHaveBeenCalled(); expect(alert).toHaveBeenCalledWith('Could not load navigation and footer settings. Please try saving again.');
  });
  it('preserves page-local legacy navigation when saving', async () => {
    page.layout!.localization = { site_elements: { navigation: { brand_name: 'Legacy brand' }, footer: { copyright: 'Legacy' } } };
    await mount(); await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ localization: page.layout!.localization }), '/about'); expect(api.siteUpdate).not.toHaveBeenCalled();
  });
  it('removes legacy navigation and footer blocks from editable page content', async () => {
    if (page.layout!.root?.type === 'container') page.layout!.root.children.push({ type: 'block', id: 'old-navigation', plugin: 'nav-bar', data: {} }, { type: 'block', id: 'old-footer', plugin: 'footer', data: {} });
    await mount(); expect(state.canvas!.root.type === 'container' && state.canvas!.root.children.map(child => child.id)).toEqual(['paragraph']);
  });
  it('saves before opening a preview, with a revision-specific URL', async () => {
    await mount(); await click('👁️ Preview');
    expect(api.update).toHaveBeenCalledTimes(1); expect(host.querySelector('iframe')?.getAttribute('src')).toMatch(/^\/api\/preview\/existing\?revision=\d+$/);
    await click('✕ Close'); expect(host.querySelector('iframe')).toBeNull();
  });
  it('does not open a preview after a failed save', async () => {
    await mount(); api.update.mockRejectedValue(new Error('offline')); await click('👁️ Preview'); expect(host.querySelector('iframe')).toBeNull();
  });
  it('disables saving in the demo and guards keyboard save too', async () => {
    state.demo = {}; await mount(); expect(button('Save Page').disabled).toBe(true); shortcut('s', { ctrlKey: true }); expect(api.update).not.toHaveBeenCalled();
  });
});

describe('PageEditor layout actions', () => {
  it('records canvas changes and supports undo/redo', async () => {
    await mount(); const original = state.canvas!.root;
    const changed = { ...original, children: [] } as LayoutNode;
    act(() => state.canvas!.onLayoutChange(changed)); expect(state.canvas!.root).toEqual(changed);
    shortcut('z', { ctrlKey: true }); expect(state.canvas!.root).toEqual(original);
    shortcut('y', { ctrlKey: true }); expect(state.canvas!.root).toEqual(changed);
  });
  it('applies inline edits and saves the updated block data', async () => {
    await mount(); act(() => state.canvas!.onBlockUpdate!('paragraph', { html: '<p>Edited</p>' })); await click('Save Page');
    expect(api.update.mock.calls[0][1].root.children[0].data.html).toBe('<p>Edited</p>');
  });
  it('deletes a selected section only after confirmation', async () => {
    await mount(); act(() => state.layers!.onNodeSelect('paragraph')); shortcut('Delete');
    expect(confirm).toHaveBeenCalled(); expect(state.canvas!.root.type === 'container' && state.canvas!.root.children).toEqual([]);
    shortcut('z', { ctrlKey: true }); expect(state.canvas!.root.type === 'container' && state.canvas!.root.children).toHaveLength(1);
  });
  it('leaves a selected section unchanged when deletion is cancelled', async () => {
    vi.mocked(confirm).mockReturnValue(false); await mount(); act(() => state.layers!.onNodeSelect('paragraph')); shortcut('Delete');
    expect(state.canvas!.root.type === 'container' && state.canvas!.root.children).toHaveLength(1);
  });
  it('does not delete a section while typing in a page field', async () => {
    await mount(); act(() => state.layers!.onNodeSelect('paragraph'));
    const field = document.createElement('input'); host.append(field); act(() => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true }))); field.remove();
    expect(confirm).not.toHaveBeenCalled();
  });
  it('persists edited global navigation before the page', async () => {
    await mount(); act(() => state.canvas!.onNavbarDataChange!({ brand_name: 'New brand' })); await click('Save Page');
    expect(api.siteUpdate).toHaveBeenCalledWith(expect.objectContaining({ navigation: expect.objectContaining({ brand_name: 'New brand' }) })); expect(api.siteUpdate.mock.invocationCallOrder[0]).toBeLessThan(api.update.mock.invocationCallOrder[0]);
  });
});


describe('PageEditor drag and drop', () => {
  function drop(activeId: string, activeData: Record<string, unknown>, overId?: string, overData: Record<string, unknown> = {}) {
    act(() => { state.dnd!.onDragEnd!({ active: { id: activeId, data: { current: activeData } }, over: overId ? { id: overId, data: { current: overData } } : null } as import('@dnd-kit/core').DragEndEvent); });
  }
  it('creates a palette block with schema defaults when dropped outside a target', async () => {
    api.plugins.mockResolvedValue([{ id: 'raw-html', name: 'HTML', schema: { type: 'object', properties: { html: { type: 'string', default: '<p>Default</p>' } } } }]);
    await mount(); drop('palette-raw-html', { 'plugin-id': 'raw-html' });
    expect(state.canvas!.root.type === 'container' && state.canvas!.root.children[1]).toEqual(expect.objectContaining({ type: 'block', plugin: 'raw-html', data: { html: '<p>Default</p>' } }));
  });
  it('creates a row container dropped at the page root', async () => {
    await mount(); drop('palette-row', { container: true, 'container-direction': 'row' });
    expect(state.canvas!.root.type === 'container' && state.canvas!.root.children[1]).toEqual(expect.objectContaining({ type: 'container', flex: expect.objectContaining({ flexDirection: 'row' }), children: [] }));
  });
  it('inserts a palette block at the top page boundary', async () => {
    await mount(); drop('palette-html', { 'plugin-id': 'raw-html' }, 'page-drop-top');
    expect(state.canvas!.root.type === 'container' && state.canvas!.root.children.map(child => child.id)).toEqual([expect.stringMatching(/^block-/), 'paragraph']);
  });
  it('moves an existing block into a content grid slot', async () => {
    if (page.layout!.root?.type === 'container') page.layout!.root.children.push({ type: 'block', id: 'grid', plugin: 'content-grid', data: {}, children: [] });
    await mount(); drop('paragraph', {}, 'slot-0', { type: 'content-grid-slot', gridBlockId: 'grid', slotIndex: 0 });
    const result = state.canvas!.root;
    expect(result.type === 'container' && result.children).toEqual([expect.objectContaining({ id: 'grid', children: [expect.objectContaining({ id: 'paragraph' })] })]);
  });
  it('rejects non-card palette components in steps slots', async () => {
    if (page.layout!.root?.type === 'container') page.layout!.root.children.push({ type: 'block', id: 'steps', plugin: 'steps', data: {}, children: [] });
    await mount(); const original = state.canvas!.root; drop('palette-html', { 'plugin-id': 'raw-html' }, 'step-0', { type: 'steps-slot', gridBlockId: 'steps', slotIndex: 0 });
    expect(state.canvas!.root).toEqual(original);
  });
  it('reorders siblings from the Layers panel', async () => {
    if (page.layout!.root?.type === 'container') page.layout!.root.children.push({ type: 'block', id: 'second', plugin: 'raw-html', data: {} });
    await mount(); act(() => state.layers!.onNodeMove('second', 'root', 0));
    expect(state.canvas!.root.type === 'container' && state.canvas!.root.children.map(child => child.id)).toEqual(['second', 'paragraph']);
  });
});

describe('PageEditor block sidebar selection', () => {
  it.each(['hero', 'cta-section', 'feature-grid', 'card', 'counter', 'slider', 'content-grid', 'steps', 'gallery', 'faq', 'tabs', 'data-table', 'blog-post'])('opens %s settings for the selected block without changing saved content', async pluginId => {
    api.plugins.mockResolvedValue([{ id: pluginId, name: pluginId, schema: { type: 'object', properties: pluginId === 'blog-post' ? Object.fromEntries(['show_back_link', 'back_link_text', 'back_link_url', 'image_focus_x', 'image_focus_y', 'author_image_focus_x', 'author_image_focus_y'].map(key => [key, { type: 'string' }])) : {} } }]);
    const data = pluginId === 'data-table' ? { plans: [{ name: 'First' }, { name: 'Second' }] } : pluginId === 'slider' ? { _slider_data_version: 1 } : {};
    if (page.layout!.root?.type === 'container') page.layout!.root.children = [{ type: 'block', id: 'target', plugin: pluginId, data, children: [] }];
    await mount(); act(() => state.layers!.onNodeSelect('target'));
    expect(host.querySelector('.page-editor-sidebar--open')).not.toBeNull();
    expect(state.canvas!.selectedNodeId).toBe('target');
    await click('Save Page'); expect(api.update).toHaveBeenCalledWith('existing', page.layout, '/about');
  });
  it('selects and deselects the root container without allowing root deletion', async () => {
    await mount(); act(() => state.layers!.onNodeSelect('root')); expect(state.canvas!.selectedNodeId).toBe('root'); shortcut('Delete'); expect(confirm).not.toHaveBeenCalled();
    act(() => state.layers!.onNodeSelect(null)); expect(state.canvas!.selectedNodeId).toBeNull();
  });
});


describe('PageEditor settings updates', () => {
  it.each(['hero', 'cta-section', 'feature-grid', 'card', 'counter', 'slider', 'content-grid', 'steps', 'gallery', 'faq', 'tabs', 'data-table', 'blog-post'])('saves updates emitted by the %s sidebar and supports removing the block', async pluginId => {
    api.plugins.mockResolvedValue([{ id: pluginId, name: pluginId, schema: { type: 'object', properties: pluginId === 'blog-post' ? Object.fromEntries(['show_back_link', 'back_link_text', 'back_link_url', 'image_focus_x', 'image_focus_y', 'author_image_focus_x', 'author_image_focus_y'].map(key => [key, { type: 'string' }])) : {} } }]);
    const data = pluginId === 'data-table' ? { plans: [{ name: 'First' }, { name: 'Second' }] } : pluginId === 'slider' ? { _slider_data_version: 1 } : {};
    if (page.layout!.root?.type === 'container') page.layout!.root.children = [{ type: 'block', id: 'target', plugin: pluginId, data, children: [] }];
    await mount(); act(() => state.layers!.onNodeSelect('target'));
    expect(state.settings).not.toBeNull();
    act(() => state.settings!.onChange({ ...data, title: 'Updated in sidebar' }));
    await click('Save Page');
    expect(api.update.mock.calls[0][1].root.children[0].data).toEqual(expect.objectContaining({ title: 'Updated in sidebar' }));
    if (state.settings!.onDelete) act(() => state.settings!.onDelete!()); else shortcut('Delete');
    expect(state.canvas!.root.type === 'container' && state.canvas!.root.children).toEqual([]);
  });
  it.each(['hero', 'cta-section', 'feature-grid', 'slider'])('returns from %s settings to its parent container', async pluginId => {
    api.plugins.mockResolvedValue([{ id: pluginId, name: pluginId, schema: { type: 'object', properties: pluginId === 'blog-post' ? Object.fromEntries(['show_back_link', 'back_link_text', 'back_link_url', 'image_focus_x', 'image_focus_y', 'author_image_focus_x', 'author_image_focus_y'].map(key => [key, { type: 'string' }])) : {} } }]);
    if (page.layout!.root?.type === 'container') page.layout!.root.children = [{ type: 'block', id: 'target', plugin: pluginId, data: {}, children: [] }];
    await mount(); act(() => state.layers!.onNodeSelect('target'));
    expect(state.settings!.onParentSelect).toBeTypeOf('function'); act(() => state.settings!.onParentSelect!()); expect(state.canvas!.selectedNodeId).toBe('root');
  });
});
