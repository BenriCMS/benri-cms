// @vitest-environment happy-dom
// @vitest-environment-options {"settings":{"disableCSSFileLoading":true}}
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PageEditor from './PageEditor';
import { useColorAppearance } from '../../contexts/ColorAppearanceContext';
import type LayoutCanvas from './LayoutCanvas';
import type LayersPanel from './LayersPanel';
import type { Page, LayoutNode } from '../../api/client';

const state = vi.hoisted(() => ({ id: 'existing', demoAppearance: undefined as ReturnType<typeof import('../../contexts/ThemeContext').useTheme>['demoAppearance'], demoCss: '', demo: null as null | object, navigate: vi.fn(), colorAppearance: null as ReturnType<typeof useColorAppearance> | null, canvas: null as ComponentProps<typeof LayoutCanvas> | null, layers: null as ComponentProps<typeof LayersPanel> | null, dnd: null as ComponentProps<typeof import('@dnd-kit/core').DndContext> | null, settings: null as null | { data: Record<string, unknown>; onChange: (data: Record<string, unknown>) => void; onDelete?: () => void; onParentSelect?: () => void; onGeneralChange?: (data: Record<string, unknown>) => void; onStructureChange?: (data: Record<string, unknown>) => void } }));
const api = vi.hoisted(() => ({ get: vi.fn(), create: vi.fn(), update: vi.fn(), plugins: vi.fn(), siteGet: vi.fn(), siteUpdate: vi.fn(), identity: vi.fn(), notFound: vi.fn(), seoSettings: vi.fn(), demoPreview: vi.fn() }));
vi.mock('../../api/client', () => ({ pagesApi: { get: api.get, create: api.create, update: api.update }, pluginsApi: { list: api.plugins }, siteElementsApi: { get: api.siteGet, update: api.siteUpdate }, siteIdentityApi: { get: api.identity }, notFoundPageApi: { get: api.notFound }, seoApi: { getSettings: api.seoSettings } }));
vi.mock('./pageEditor/demoPreview', () => ({ renderDemoPreview: api.demoPreview }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ demo: state.demo }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {}, demoAppearanceCss: state.demoCss, demoAppearance: state.demoAppearance }) }));
vi.mock('../../i18n', async importOriginal => ({ ...await importOriginal<typeof import('../../i18n')>(), useI18n: () => ({ text: (value: string) => value, language: 'en' }) }));
vi.mock('react-router-dom', () => ({ useParams: () => ({ id: state.id }), useNavigate: () => state.navigate, Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('@dnd-kit/core', async importOriginal => ({ ...await importOriginal<typeof import('@dnd-kit/core')>(), DndContext: (props: ComponentProps<typeof import('@dnd-kit/core').DndContext>) => { state.dnd = props; return <>{props.children}</>; } }));
vi.mock('./LayoutCanvas', () => ({ default: (props: ComponentProps<typeof LayoutCanvas>) => { state.canvas = props; state.colorAppearance = useColorAppearance(); return <div data-canvas>{JSON.stringify(props.root)}</div>; } }));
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
  state.id = 'existing'; state.demoAppearance = undefined; state.demoCss = ''; state.demo = null; state.navigate.mockReset(); state.canvas = null; state.layers = null; state.settings = null;
  page = { id: 'existing', path: '/about', layout: { title: 'About', root: initialRoot() } };
  api.get.mockReset().mockImplementation(async () => page); api.create.mockReset().mockResolvedValue(undefined); api.update.mockReset().mockResolvedValue(undefined);
  api.plugins.mockReset().mockResolvedValue([{ id: 'raw-html', name: 'Custom HTML', schema: { type: 'object', properties: { html: { type: 'string' } } } }]);
  api.siteGet.mockReset().mockResolvedValue({ navigation: { brand_name: 'Site' }, footer: { copyright: 'Saved' } }); api.siteUpdate.mockReset().mockResolvedValue(undefined); api.seoSettings.mockReset().mockResolvedValue({ site_name: 'Example site', title_template: '{title}', default_description: 'Default description' }); api.identity.mockResolvedValue({ title: 'Site' }); api.notFound.mockResolvedValue({ page_id: null });
  api.demoPreview.mockReset().mockResolvedValue('<!doctype html><html><head><title>Preview</title></head><body><p>Unsaved</p></body></html>');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('PageEditor persistence', () => {
  it('loads the page and saves its layout and current route without rewriting unchanged global settings', async () => {
    await mount(); await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', page.layout, '/about', 0);
    expect(api.siteUpdate).not.toHaveBeenCalled();
  });
  it('saves edited path and title', async () => {
    await mount(); await input('page-path', '/new-route'); await input('page-title', 'New title'); await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ title: 'New title' }), '/new-route', 0);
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
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ localization: page.layout!.localization }), '/about', 0); expect(api.siteUpdate).not.toHaveBeenCalled();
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
  it('includes the local demo palette in the unsaved popup without saving', async () => {
    state.demo = {}; state.demoCss = ':root { --theme-primary: #123abc; }';
    await mount(); await click('👁️ Preview');
    expect(api.update).not.toHaveBeenCalled();
    expect(api.demoPreview).toHaveBeenCalledWith(expect.objectContaining({ page_id: 'existing', path: '/about' }));
    const html = host.querySelector('iframe')!.getAttribute('srcdoc')!;
    const preview = new DOMParser().parseFromString(html, 'text/html');
    expect(preview.head.querySelector('style')?.textContent).toContain('--theme-primary: #123abc');
    expect(preview.body.textContent).toContain('Unsaved');
  });
  it('disables saving in the demo and guards keyboard save too', async () => {
    state.demo = {}; await mount(); expect(button('Save Page').disabled).toBe(true); shortcut('s', { ctrlKey: true }); expect(api.update).not.toHaveBeenCalled();
    expect(host.querySelector('[aria-label="Site appearance settings"]')).not.toBeNull();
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
    expect(api.siteUpdate).toHaveBeenCalledWith(expect.objectContaining({ navigation: expect.objectContaining({ brand_name: 'New brand' }) }), { paletteRevision: 0 }); expect(api.siteUpdate.mock.invocationCallOrder[0]).toBeLessThan(api.update.mock.invocationCallOrder[0]);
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
    await click('Save Page'); expect(api.update).toHaveBeenCalledWith('existing', page.layout, '/about', 0);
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

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => { resolve = done; reject = fail; });
  return { promise, resolve, reject };
}

describe('PageEditor asynchronous load and save boundaries', () => {
  it('keeps the newer page when an earlier route finishes loading later', async () => {
    const oldRequest = deferred<Page>();
    const nextPage: Page = { palette_revision: 8, id: 'next', path: '/next', layout: { title: 'Next page', root: { ...initialRoot(), id: 'next-root' } } };
    api.get.mockImplementation((id: string) => id === 'existing' ? oldRequest.promise : Promise.resolve(nextPage));
    await mount();
    expect(host.textContent).toContain('Loading...');
    state.id = 'next'; await mount();
    expect(host.querySelector('#page-path')?.getAttribute('value')).toBe('/next');
    await act(async () => oldRequest.resolve(page));
    expect(state.canvas!.root.id).toBe('next-root');
    await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('next', nextPage.layout, '/next', 8);
  });

  it('does not replace the new page navigation with an old settings response', async () => {
    const oldSettings = deferred<{ palette_revision?: number; navigation: Record<string, unknown>; footer: Record<string, unknown> }>();
    api.siteGet.mockReturnValueOnce(oldSettings.promise).mockResolvedValue({ palette_revision: 19, navigation: { brand_name: 'Next brand' }, footer: { copyright: 'Next footer' } });
    await mount();
    state.id = 'next';
    api.get.mockResolvedValue({ palette_revision: 17, id: 'next', path: '/next', layout: { title: 'Next page', root: initialRoot() } });
    await mount();
    expect(state.canvas!.siteNavigationData).toEqual({ brand_name: 'Next brand' });
    await act(async () => oldSettings.resolve({ palette_revision: 3, navigation: { brand_name: 'Stale brand' }, footer: {} }));
    expect(state.canvas!.siteNavigationData).toEqual({ brand_name: 'Next brand' });
    expect(state.canvas!.siteFooterData).toEqual({ copyright: 'Next footer' });
    act(() => state.canvas!.onNavbarDataChange!({ brand_name: 'Edited next brand' }));
    await click('Save Page');
    expect(api.siteUpdate).toHaveBeenCalledWith(expect.objectContaining({ navigation: { brand_name: 'Edited next brand' } }), { paletteRevision: 19 });
    expect(api.update.mock.lastCall?.[3]).toBe(17);
  });

  it('does not navigate to a newly created page after the user has left its route', async () => {
    state.id = 'new'; const creation = deferred<void>(); api.create.mockReturnValue(creation.promise);
    await mount(); await click('Save Page');
    expect(api.create).toHaveBeenCalledTimes(1);
    state.id = 'next'; api.get.mockResolvedValue({ id: 'next', path: '/next', layout: { title: 'Next page', root: initialRoot() } }); await mount();
    await act(async () => creation.resolve());
    expect(state.navigate).not.toHaveBeenCalled();
    expect(host.querySelector('#page-path')?.getAttribute('value')).toBe('/next');
  });

  it('shows a load error without leaving an editable empty page', async () => {
    api.plugins.mockRejectedValue(new Error('offline'));
    await mount();
    expect(alert).toHaveBeenCalledWith('Failed to load page data');
    expect(host.querySelector('.page-editor-error')?.textContent).toBe('Failed to load layout');
    expect(host.querySelector('[data-canvas]')).toBeNull();
  });

  it('stops before saving the page when global navigation cannot be saved', async () => {
    await mount(); act(() => state.canvas!.onNavbarDataChange!({ brand_name: 'Edited' }));
    api.siteUpdate.mockRejectedValue(new Error('offline')); await click('Save Page');
    expect(alert).toHaveBeenCalledWith('Failed to save navigation or footer settings. The page was not saved.');
    expect(api.update).not.toHaveBeenCalled();
  });

  it('retries only the page after successfully saving global settings', async () => {
    await mount(); act(() => state.canvas!.onFooterDataChange!({ copyright: 'Edited footer' }));
    api.update.mockRejectedValueOnce(new Error('offline')); await click('Save Page');
    expect(api.siteUpdate).toHaveBeenCalledWith({ footer: { copyright: 'Edited footer' } }, { paletteRevision: 0 });
    expect(alert).toHaveBeenCalledWith('Site settings were saved, but the page could not be saved.');
    await click('Save Page'); expect(api.siteUpdate).toHaveBeenCalledTimes(1); expect(api.update).toHaveBeenCalledTimes(2);
  });

  it('disables repeated saves until the outstanding save completes', async () => {
    const save = deferred<void>(); api.update.mockReturnValue(save.promise);
    await mount(); await click('Save Page');
    expect(button('Saving...').disabled).toBe(true);
    shortcut('s', { ctrlKey: true }); expect(api.update).toHaveBeenCalledTimes(1);
    await act(async () => save.resolve());
    expect(button('Save Page').disabled).toBe(false);
  });

  it('preserves local footer edits in the legacy page snapshot without changing global defaults', async () => {
    page.layout!.localization = { site_elements: { navigation: { brand_name: 'Legacy brand' }, footer: { copyright: 'Legacy footer' } }, language: 'pl' };
    await mount(); act(() => state.canvas!.onFooterDataChange!({ copyright: 'Edited legacy footer' })); await click('Save Page');
    expect(api.siteUpdate).not.toHaveBeenCalled();
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ localization: { language: 'pl', site_elements: { navigation: { brand_name: 'Legacy brand' }, footer: { copyright: 'Edited legacy footer' } } } }), '/about', 0);
  });
});

describe('PageEditor history boundaries', () => {
  it('retains the last eight changes and drops redo after a new edit', async () => {
    await mount(); const original = state.canvas!.root;
    for (let index = 1; index <= 9; index++) act(() => state.canvas!.onLayoutChange({ ...original, id: `revision-${index}` }));
    for (let index = 0; index < 8; index++) shortcut('z', { ctrlKey: true });
    expect(state.canvas!.root.id).toBe('revision-1');
    shortcut('z', { ctrlKey: true }); expect(state.canvas!.root.id).toBe('revision-1');
    shortcut('y', { ctrlKey: true }); expect(state.canvas!.root.id).toBe('revision-2');
    act(() => state.canvas!.onLayoutChange({ ...original, id: 'new-edit' }));
    shortcut('y', { ctrlKey: true }); expect(state.canvas!.root.id).toBe('new-edit');
  });

  it('lets text fields handle undo without changing the page layout history', async () => {
    await mount(); const changed = { ...state.canvas!.root, id: 'changed-root' };
    act(() => state.canvas!.onLayoutChange(changed));
    const field = host.querySelector<HTMLInputElement>('#page-title')!;
    act(() => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true })));
    expect(state.canvas!.root.id).toBe('changed-root');
    shortcut('z', { ctrlKey: true }); expect(state.canvas!.root.id).toBe('root');
  });
});

function layoutContainer(id: string, children: LayoutNode[]): LayoutNode {
  const original = initialRoot();
  return { ...original, id, children } as LayoutNode;
}
function editorDrop(activeId: string, overId: string, activeData: Record<string, unknown> = {}, overData: Record<string, unknown> = {}) {
  act(() => state.dnd!.onDragEnd!({ active: { id: activeId, data: { current: activeData } }, over: { id: overId, data: { current: overData } } } as import('@dnd-kit/core').DragEndEvent));
}
function childIds(node = state.canvas!.root): string[] { return (node.type === 'container' ? node.children : node.children || []).map(child => child.id); }

describe('PageEditor nested drag and drop operations', () => {
  const paragraph = (id: string): LayoutNode => ({ type: 'block', id, plugin: 'raw-html', data: { html: `<p>${id}</p>` } });
  it.each(['container', 'child', 'unknown'])('adds palette blocks and containers to the parent of %s targets', async target => {
    page.layout!.root = layoutContainer('root', [layoutContainer('section', [paragraph('existing-child')])]);
    await mount();
    const overId = target === 'container' ? 'section' : target === 'child' ? 'existing-child' : 'missing';
    editorDrop('palette-html', overId, { 'plugin-id': 'raw-html' });
    editorDrop('palette-row', overId, { container: true, 'container-direction': 'row' });
    const rootNode = state.canvas!.root;
    if (rootNode.type !== 'container') throw new Error('Expected root container');
    const parent = target === 'unknown' ? rootNode : rootNode.children[0];
    expect(parent.type === 'container' && parent.children.slice(-2)).toEqual([
      expect.objectContaining({ type: 'block', plugin: 'raw-html' }),
      expect.objectContaining({ type: 'container', flex: expect.objectContaining({ flexDirection: 'row' }) }),
    ]);
    expect(childIds(parent)).toContain(target === 'unknown' ? 'section' : 'existing-child');
  });

  it('inserts palette components and existing content at explicit nested drop positions', async () => {
    page.layout!.root = layoutContainer('root', [paragraph('move-me'), layoutContainer('section-with-hyphens', [paragraph('first'), paragraph('last')])]);
    await mount();
    editorDrop('palette-html', 'drop-zone-section-with-hyphens-1', { 'plugin-id': 'raw-html' });
    const inserted = state.canvas!.root.type === 'container' && state.canvas!.root.children[1];
    expect(inserted && childIds(inserted)).toEqual(['first', expect.stringMatching(/^block-/), 'last']);
    editorDrop('palette-column', 'drop-zone-section-with-hyphens-0', { container: true });
    editorDrop('move-me', 'drop-zone-section-with-hyphens-1');
    const result = state.canvas!.root;
    expect(childIds(result)).toEqual(['section-with-hyphens']);
    const section = result.type === 'container' ? result.children[0] : result;
    expect(childIds(section)).toEqual([expect.stringMatching(/^container-/), 'move-me', 'first', expect.stringMatching(/^block-/), 'last']);
  });

  it.each(['root-drop-top', 'page-drop-bottom'])('moves existing blocks to the %s boundary without losing descendants', async target => {
    page.layout!.root = layoutContainer('root', [paragraph('first'), layoutContainer('section', [paragraph('nested')]), paragraph('last')]);
    await mount(); editorDrop('nested', target);
    expect(childIds()).toEqual(target.endsWith('top') ? ['nested', 'first', 'section', 'last'] : ['first', 'section', 'last', 'nested']);
    const rootNode = state.canvas!.root;
    expect(rootNode.type === 'container' && childIds(rootNode.children.find(child => child.id === 'section')!)).toEqual([]);
    editorDrop('last', 'root-drop-top'); expect(childIds()[0]).toBe('last');
    editorDrop('last', 'root-drop-bottom'); expect(childIds()[childIds().length - 1]).toBe('last');
  });

  it('reorders siblings by dropping on another child and moves content into another container', async () => {
    page.layout!.root = layoutContainer('root', [layoutContainer('first-section', [paragraph('a'), paragraph('b')]), layoutContainer('second-section', [paragraph('c')])]);
    await mount(); editorDrop('a', 'b');
    let rootNode = state.canvas!.root;
    expect(rootNode.type === 'container' && childIds(rootNode.children[0])).toEqual(['b', 'a']);
    editorDrop('a', 'second-section'); rootNode = state.canvas!.root;
    expect(rootNode.type === 'container' && childIds(rootNode.children[1])).toEqual(['c', 'a']);
    editorDrop('b', 'c'); rootNode = state.canvas!.root;
    expect(rootNode.type === 'container' && childIds(rootNode.children[0])).toEqual([]);
    expect(rootNode.type === 'container' && childIds(rootNode.children[1])).toEqual(['b', 'c', 'a']);
    editorDrop('b', 'root'); expect(childIds()).toEqual(['first-section', 'second-section', 'b']);
  });

  it('tracks and clears the drag-over container when the gesture is cancelled', async () => {
    page.layout!.root = layoutContainer('root', [layoutContainer('section', [paragraph('nested')])]); await mount();
    act(() => state.layers!.onNodeSelect('section'));
    const active = { id: 'palette-html', data: { current: { 'plugin-id': 'raw-html' } } };
    act(() => state.dnd!.onDragStart!({ active } as unknown as import('@dnd-kit/core').DragStartEvent));
    act(() => state.dnd!.onDragOver!({ active, over: { id: 'nested' } } as unknown as import('@dnd-kit/core').DragOverEvent));
    expect(state.canvas!.dragOverContainerId).toBe('section');
    act(() => state.dnd!.onDragOver!({ active, over: null } as unknown as import('@dnd-kit/core').DragOverEvent));
    expect(state.canvas!.dragOverContainerId).toBeNull();
    act(() => state.dnd!.onDragCancel!({ active } as unknown as import('@dnd-kit/core').DragCancelEvent));
    expect(childIds()).toEqual(['section']);
  });

  it('adds a container to a grid slot and reorders an existing grid child without duplicating it', async () => {
    page.layout!.root = layoutContainer('root', [{ type: 'block', id: 'grid', plugin: 'content-grid', data: {}, children: [paragraph('a'), paragraph('b')] }]);
    await mount(); editorDrop('palette-row', 'grid-slot', { container: true, 'container-direction': 'row' }, { type: 'content-grid-slot', gridBlockId: 'grid', slotIndex: 1 });
    editorDrop('a', 'grid-slot-end', {}, { type: 'content-grid-slot', gridBlockId: 'grid', slotIndex: 3 });
    const rootNode = state.canvas!.root;
    expect(rootNode.type === 'container' && childIds(rootNode.children[0])).toEqual([expect.stringMatching(/^container-/), 'b', 'a']);
  });
});

async function changePageField(id: string, value: string) {
  const field = host.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(`#${id}`)!;
  expect(field, id).not.toBeNull();
  const prototype = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  await act(async () => { Object.getOwnPropertyDescriptor(prototype, 'value')!.set!.call(field, value); field.dispatchEvent(new Event(field instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); });
}

describe('PageEditor page-specific SEO', () => {
  async function mountSeo() {
    api.plugins.mockResolvedValue([{ id: 'raw-html', name: 'HTML', schema: { type: 'object', properties: {} } }, { id: 'seo', installed: true, enabled: true, metadata: { global: true } }]);
    await mount(); await click('SEO+');
  }
  it('saves page SEO fields and reflects the effective search and sharing previews', async () => {
    await mountSeo();
    await changePageField('seo-title', 'Search title'); await changePageField('seo-description', 'Search description');
    await changePageField('seo-social-title', 'Shared title'); await changePageField('seo-social-description', 'Shared description');
    await changePageField('seo-canonical', 'https://example.test/about'); await changePageField('seo-social-image', '/uploads/social.png');
    await changePageField('seo-index', 'noindex'); await changePageField('seo-follow', 'nofollow'); await changePageField('seo-sitemap-inclusion', 'exclude');
    await changePageField('seo-sitemap-priority', '0.8'); await changePageField('seo-change-frequency', 'weekly');
    expect(host.querySelector('[aria-label="Search result preview"]')?.textContent).toContain('Search title');
    expect(host.querySelector('[aria-label="Social sharing preview"]')?.textContent).toContain('Shared title');
    await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ seo: { title: 'Search title', description: 'Search description', social_title: 'Shared title', social_description: 'Shared description', canonical_url: 'https://example.test/about', social_image: '/uploads/social.png', index: false, follow: false, include_in_sitemap: false, sitemap_priority: 0.8, change_frequency: 'weekly' } }), '/about', 0);
  });
  it('restores inherited SEO settings and keeps the browser title independent', async () => {
    page.layout!.seo = { index: false, follow: false, include_in_sitemap: false, sitemap_priority: 0.8, change_frequency: 'weekly' };
    await mountSeo(); await changePageField('page-browser-title', 'Browser override');
    await changePageField('seo-index', 'inherit'); await changePageField('seo-follow', 'inherit'); await changePageField('seo-sitemap-inclusion', 'inherit'); await changePageField('seo-sitemap-priority', ''); await changePageField('seo-change-frequency', '');
    await click('Save Page');
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ browser_title: 'Browser override', seo: { index: undefined, follow: undefined, include_in_sitemap: undefined, sitemap_priority: undefined, change_frequency: undefined } }), '/about', 0);
  });
});


describe('PageEditor palette draft revisions', () => {
  const conflict = { isAxiosError: true, response: { status: 409, data: { error: 'Site palette changed' } } };
  const notice = 'This draft conflicts with the current site settings. Your draft is still open. Copy any unsaved changes before reloading the editor.';

  it('saves page and shared-element drafts with their independent loaded palette versions', async () => {
    page.palette_revision = 7;
    api.siteGet.mockResolvedValue({ palette_revision: 9, navigation: { brand_name: 'Site', text_color: '#111111' }, footer: { copyright: 'Saved' } });
    await mount();
    // Later responses or cache mutations cannot upgrade this already-loaded draft.
    page.palette_revision = 10;
    await input('page-title', 'Unsaved title');
    act(() => state.canvas!.onNavbarDataChange!({ brand_name: 'Edited site', text_color: '#111111' }));
    await click('Save Page');
    expect(api.siteUpdate).toHaveBeenCalledWith(expect.objectContaining({ navigation: { brand_name: 'Edited site', text_color: '#111111' } }), { paletteRevision: 9 });
    expect(api.update).toHaveBeenCalledWith('existing', expect.objectContaining({ title: 'Unsaved title' }), '/about', 7);
    expect(api.update.mock.lastCall?.[1]).not.toHaveProperty('palette_revision');
    expect(api.siteUpdate.mock.lastCall?.[0].navigation).not.toHaveProperty('palette_revision');
  });

  it('retains a stale page draft and asks for reload without fetching or silently retrying at a newer version', async () => {
    page.palette_revision = 4;
    await mount(); await input('page-title', 'Authored draft');
    api.update.mockRejectedValue(conflict);
    await click('Save Page');
    expect(alert).toHaveBeenCalledWith(notice);
    expect(host.querySelector<HTMLInputElement>('#page-title')!.value).toBe('Authored draft');
    expect(api.update).toHaveBeenCalledTimes(1);
    expect(api.get).toHaveBeenCalledTimes(1);
    expect(api.siteGet).toHaveBeenCalledTimes(1);
    expect(state.navigate).not.toHaveBeenCalled();
    await click('Save Page');
    expect(api.update.mock.calls.map(call => call[3])).toEqual([4, 4]);
  });

  it('retains navigation edits and stops before the page save when the shared palette version conflicts', async () => {
    api.siteGet.mockResolvedValue({ palette_revision: 6, navigation: { brand_name: 'Saved site' }, footer: { copyright: 'Saved' } });
    await mount();
    const draft = { brand_name: 'Authored navigation', text_color: '#112233' };
    act(() => state.canvas!.onNavbarDataChange!(draft));
    api.siteUpdate.mockRejectedValue(conflict);
    await click('Save Page');
    expect(alert).toHaveBeenCalledWith(notice);
    expect(api.update).not.toHaveBeenCalled();
    expect(state.canvas!.siteNavigationData).toEqual(draft);
    expect(api.siteUpdate.mock.lastCall?.[1]).toEqual({ paletteRevision: 6 });
    expect(api.siteGet).toHaveBeenCalledTimes(1);
    await click('Save Page');
    expect(api.siteUpdate.mock.calls.map(call => call[1])).toEqual([{ paletteRevision: 6 }, { paletteRevision: 6 }]);
  });

  it('keeps the original page version after a shared-settings save succeeds and a palette change rejects the page', async () => {
    page.palette_revision = 11;
    api.siteGet.mockResolvedValue({ palette_revision: 11, navigation: { brand_name: 'Saved site' }, footer: { copyright: 'Saved' } });
    await mount();
    act(() => state.canvas!.onFooterDataChange!({ copyright: 'Authored footer' }));
    api.update.mockRejectedValue(conflict);
    await click('Save Page');
    expect(api.siteUpdate).toHaveBeenCalledWith({ footer: { copyright: 'Authored footer' } }, { paletteRevision: 11 });
    expect(alert).toHaveBeenCalledWith('Site settings were saved, but the page could not be saved.\n\n' + notice);
    expect(state.canvas!.siteFooterData).toEqual({ copyright: 'Authored footer' });
    await click('Save Page');
    expect(api.siteUpdate).toHaveBeenCalledTimes(1);
    expect(api.update.mock.calls.map(call => call[3])).toEqual([11, 11]);
    expect(api.get).toHaveBeenCalledTimes(1);
  });
});


describe('PageEditor browser-local palette rendering', () => {
  it('recolors explicit canvas and popup colors without mutating authored state or writing API data', async () => {
    state.demo = {};
    state.demoAppearance = { paletteChanged: true, css: ':root{}', baseColors: { text: '#111111' }, config: { id: 'default', colors: { text: '#aabbcc', primary: '#123456' }, fonts: {} } } as any;
    page.layout!.root = { ...initialRoot(), children: [{ type: 'block', id: 'hero', plugin: 'hero', data: { title: 'BenriCMS', title_color: '#111111' } }] } as LayoutNode;
    api.siteGet.mockResolvedValue({ navigation: { brand_name: 'Site', text_color: '#111111' }, footer: { copyright: 'Saved', text_color: '#111111' } });
    const original = structuredClone(page.layout);
    await mount();
    expect(state.canvas!.root).toMatchObject({ children: [{ data: { title_color: '#aabbcc' } }] });
    expect(state.canvas!.siteNavigationData).toMatchObject({ text_color: '#aabbcc' });
    expect(state.canvas!.siteFooterData).toMatchObject({ text_color: '#aabbcc' });
    await click('👁️ Preview');
    expect(api.demoPreview.mock.calls[0][0]).toMatchObject({ layout: { root: { children: [{ data: { title_color: '#aabbcc' } }] } }, site_elements: { navigation: { text_color: '#aabbcc' }, footer: { text_color: '#aabbcc' } } });
    expect(page.layout).toEqual(original);
    expect(api.update).not.toHaveBeenCalled(); expect(api.siteUpdate).not.toHaveBeenCalled();
    act(() => state.canvas!.onBlockUpdate!('hero', { title: 'BenriCMS', title_color: '#fedcba' }));
    expect(state.canvas!.root).toMatchObject({ children: [{ data: { title_color: '#fedcba' } }] });
    await click('👁️ Preview');
    expect(api.demoPreview.mock.calls[api.demoPreview.mock.calls.length - 1][0]).toMatchObject({ layout: { root: { children: [{ data: { title_color: '#fedcba' } }] } } });
  });
  it('does not pass a demo rendering palette to normal persistence APIs', async () => {
    state.demoAppearance = { paletteChanged: true, css: ':root{}', baseColors: { text: '#111111' }, config: { id: 'default', colors: { text: '#aabbcc' }, fonts: {} } } as any;
    page.layout!.root = { ...initialRoot(), children: [{ type: 'block', id: 'hero', plugin: 'hero', data: { title: 'BenriCMS', title_color: '#111111' } }] } as LayoutNode;
    api.siteGet.mockResolvedValue({ navigation: { text_color: '#111111' }, footer: { text_color: '#111111' } });
    await mount(); await click('Save Page');
    expect(api.update.mock.calls[0][1].root.children[0].data.title_color).toBe('#111111');
    expect(api.siteUpdate).not.toHaveBeenCalled();
  });
  it('applies the palette after changing pages without treating the new page colors as overrides', async () => {
    state.demo = {};
    state.demoAppearance = { paletteChanged: true, css: ':root{}', baseColors: { text: '#111111' }, config: { id: 'default', colors: { text: '#aabbcc' }, fonts: {} } } as any;
    const heroRoot = (title_color: string): LayoutNode => ({ ...initialRoot(), children: [{ type: 'block', id: 'hero', plugin: 'hero', data: { title: 'BenriCMS', title_color } }] } as LayoutNode);
    page.layout!.root = heroRoot('#111111');
    const nextRequest = deferred<Page>();
    api.get.mockImplementation((id: string) => id === 'next' ? nextRequest.promise : Promise.resolve(page));
    await mount();
    expect(state.canvas!.root).toMatchObject({ children: [{ data: { title_color: '#aabbcc' } }] });
    state.id = 'next'; await mount();
    const nextPage: Page = { id: 'next', path: '/next', layout: { title: 'Next', root: heroRoot('#222222') } };
    await act(async () => nextRequest.resolve(nextPage));
    await mount();
    expect(state.canvas!.root).toMatchObject({ children: [{ data: { title_color: '#aabbcc' } }] });
    await click('👁️ Preview');
    expect(api.demoPreview.mock.calls[0][0]).toMatchObject({ page_id: 'next', layout: { root: { children: [{ data: { title_color: '#aabbcc' } }] } } });
    expect((nextPage.layout!.root as any).children[0].data.title_color).toBe('#222222');
  });
  it('applies an explicit selection of the initial palette after exploring another theme', async () => {
    state.demo = {};
    state.demoAppearance = { paletteChanged: true, css: ':root{}', baseColors: { text: '#111111' }, config: { id: 'dark-theme', colors: { text: '#aabbcc' }, fonts: {} } } as any;
    page.layout!.root = { ...initialRoot(), children: [{ type: 'block', id: 'hero', plugin: 'hero', data: { title: 'BenriCMS', title_color: '#654321' } }] } as LayoutNode;
    await mount();
    expect(state.canvas!.root).toMatchObject({ children: [{ data: { title_color: '#aabbcc' } }] });
    state.demoAppearance = { ...state.demoAppearance!, config: { ...state.demoAppearance!.config, id: 'default', colors: { text: '#111111' } } };
    await mount();
    expect(state.canvas!.root).toMatchObject({ children: [{ data: { title_color: '#111111' } }] });
  });
  it('loads the selected catalogue font stylesheet in the popup after theme activation', async () => {
    state.demo = {}; state.demoCss = ':root { --theme-font-body: Figtree, sans-serif; }';
    state.demoAppearance = { paletteChanged: true, css: ':root{}', baseColors: {}, config: { id: 'dark-theme', colors: {}, fonts: {}, site_font: 'figtree' } } as any;
    await mount(); await click('👁️ Preview');
    const document = new DOMParser().parseFromString(host.querySelector('iframe')!.srcdoc, 'text/html');
    expect(document.querySelector('link[rel=stylesheet]')?.getAttribute('href')).toContain('fonts.googleapis.com/css2');
    expect(document.querySelector('link[rel=stylesheet]')?.getAttribute('href')).toContain('family=Figtree');
    expect(api.update).not.toHaveBeenCalled();
  });
});

describe('PageEditor section appearance controls', () => {
  it('tracks system appearance until an explicit color preview overrides it', async () => {
    const media = new EventTarget() as EventTarget & { matches: boolean; addListener: () => void; removeListener: () => void };
    media.matches = false;
    vi.spyOn(window, 'matchMedia').mockReturnValue(media as unknown as MediaQueryList);
    api.siteGet.mockResolvedValue({ navigation: { appearance: { enabled: true, default_mode: 'system' } }, footer: {} });
    await mount();
    expect(state.colorAppearance!.mode).toBe('light');
    act(() => { media.matches = true; media.dispatchEvent(new Event('change')); });
    expect(state.colorAppearance!.mode).toBe('dark');
    act(() => state.colorAppearance!.setMode('light'));
    act(() => { media.matches = false; media.dispatchEvent(new Event('change')); media.matches = true; media.dispatchEvent(new Event('change')); });
    expect(state.colorAppearance!.mode).toBe('light');
    expect(state.colorAppearance!.previewMode).toBe('light');
  });
  it('requires an explicit navigation appearance switch even with a legacy page fallback', async () => {
    page.layout!.appearance = { enabled: true, default_mode: 'dark' };
    await mount();
    expect(state.colorAppearance!.enabled).toBe(false);
  });
  it('previews colors without persisting the preview and hides controls after switch removal', async () => {
    api.siteGet.mockResolvedValue({ navigation: { appearance: { enabled: true, default_mode: 'light' } }, footer: {} });
    await mount();
    expect(state.colorAppearance!.enabled).toBe(true);
    act(() => state.colorAppearance!.setMode('dark'));
    expect(state.colorAppearance!.previewMode).toBe('dark');
    act(() => state.canvas!.onNavbarDataChange!({ appearance: { enabled: false, default_mode: 'light' } }));
    expect(state.colorAppearance!.enabled).toBe(false);
    expect(state.colorAppearance!.previewMode).toBeUndefined();
    await click('Save Page');
    // Previewing the dark controls never changes saved visitor defaults.
    expect(api.siteUpdate.mock.lastCall?.[0].navigation.appearance).toEqual({ enabled: false, default_mode: 'light' });
  });
  it('opens the dark color controls when navigation defaults to dark', async () => {
    api.siteGet.mockResolvedValue({ navigation: { appearance: { enabled: true, default_mode: 'dark' } }, footer: {} });
    await mount();
    expect(state.colorAppearance).toMatchObject({ enabled: true, mode: 'dark' });
  });
});

describe('PageEditor shared card dark colors', () => {
  it.each([{ text_color: '#abcdef' }, { _dark_colors: { text_color: '#123456' } }])('saves shared text styling %j while retaining each legacy paragraph', async (style) => {
    api.plugins.mockResolvedValue(['content-grid', 'card'].map(id => ({ id, name: id, schema: { type: 'object', properties: {} } })));
    page.layout!.root = layoutContainer('root', [{ type: 'block', id: 'grid', plugin: 'content-grid', data: { same_design_for_all_cards: true }, children: ['a', 'b'].map(id => ({ type: 'block' as const, id, plugin: 'card', data: { title: id, description: `Paragraph ${id}`, texts: [] } })) }]);
    await mount();
    act(() => state.canvas!.onCardElementSelect!('a', { type: 'text', index: 0 }));
    act(() => state.settings!.onChange({ ...state.settings!.data, texts: [{ text: 'Paragraph a', ...style }] }));
    await click('Save Page');
    const grid = JSON.parse(JSON.stringify(api.update.mock.lastCall![1])).root.children[0];
    expect(grid.children.map((card: any) => card.data.texts)).toEqual([
      [{ text: 'Paragraph a', ...style }],
      [{ text: 'Paragraph b', ...style }],
    ]);
    expect(grid.children.map((card: any) => card.data.description)).toEqual(['Paragraph a', 'Paragraph b']);
  });

  it('clears independent shared-field dark choices when sharing is re-enabled and saves consistent cards', async () => {
    api.plugins.mockResolvedValue(['content-grid', 'card'].map(id => ({ id, name: id, schema: { type: 'object', properties: {} } })));
    page.layout!.root = layoutContainer('root', [{ type: 'block', id: 'grid', plugin: 'content-grid', data: { same_design_for_all_cards: false, title_color: '#123456' }, children: ['a', 'b'].map(id => ({ type: 'block' as const, id, plugin: 'card', data: { title: id, _dark_colors: { title_color: id === 'a' ? '#abcdef' : '#fedcba', private_color: '#222222' } } })) }]);
    await mount();
    act(() => state.canvas!.onNodeSelect!('grid'));
    act(() => state.settings!.onChange({ same_design_for_all_cards: true }));
    await click('Save Page');
    const grid = api.update.mock.lastCall![1].root.children[0];
    expect(grid.data.same_design_for_all_cards).toBe(true);
    expect(grid.children.map((c: any) => c.data.title)).toEqual(['a', 'b']);
    for (const card of grid.children) {
      expect(card.data.title_color).toBe('#123456');
      expect(card.data._dark_colors).toEqual({ private_color: '#222222' });
    }
  });

  it.each([['general', 'background_color'], ['icon', 'icon_color'], ['heading', 'title_color'], ['text', 'description_color']])('shares %s dark choices and preserves independent card content', async (type, field) => {
    api.plugins.mockResolvedValue(['content-grid', 'card'].map(id => ({ id, name: id, schema: { type: 'object', properties: {} } })));
    page.layout!.root = layoutContainer('root', [{ type: 'block', id: 'grid', plugin: 'content-grid', data: { same_design_for_all_cards: true, _dark_colors: { retained_color: '#111111' } }, children: ['a', 'b'].map(id => ({ type: 'block' as const, id, plugin: 'card', data: { title: id, _dark_colors: { private_color: '#222222' } } })) }]);
    await mount();
    act(() => state.canvas!.onCardElementSelect!('a', { type, ...(type === 'text' ? { index: 0 } : {}) } as any));
    const update = { ...state.settings!.data, _dark_colors: { private_color: '#222222', [field]: '#abcdef' } };
    act(() => type === 'general' ? state.settings!.onGeneralChange!(update) : state.settings!.onChange(update));
    await click('Save Page');
    const grid = api.update.mock.lastCall![1].root.children[0];
    expect(grid.data._dark_colors).toMatchObject({ retained_color: '#111111', [field]: '#abcdef' });
    expect(grid.data._dark_colors).not.toHaveProperty('private_color');
    expect(grid.children.map((c: any) => c.data.title)).toEqual(['a', 'b']);
    for (const card of grid.children) expect(card.data._dark_colors).toMatchObject({ private_color: '#222222', [field]: '#abcdef' });
  });
});
