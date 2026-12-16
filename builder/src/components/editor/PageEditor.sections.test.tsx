// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PageEditor from './PageEditor';
import type LayoutCanvas from './LayoutCanvas';
import type { ContainerNode, LayoutNode, Page, PageLayout } from '../../api/client';
import { SECTION_CLIPBOARD_KEY, SECTION_CLIPBOARD_LOCAL_ONLY_KEY, parseSection, serializeSection } from './pageEditor/sectionClipboard';

const state = vi.hoisted(() => ({ id: 'source', canvas: null as ComponentProps<typeof LayoutCanvas> | null, navigate: vi.fn() }));
const api = vi.hoisted(() => ({ get: vi.fn(), create: vi.fn(), update: vi.fn(), plugins: vi.fn(), siteGet: vi.fn(), siteUpdate: vi.fn(), identity: vi.fn(), notFound: vi.fn(), seoSettings: vi.fn() }));
vi.mock('../../api/client', () => ({ pagesApi: { get: api.get, create: api.create, update: api.update }, pluginsApi: { list: api.plugins }, siteElementsApi: { get: api.siteGet, update: api.siteUpdate }, siteIdentityApi: { get: api.identity }, notFoundPageApi: { get: api.notFound }, seoApi: { getSettings: api.seoSettings } }));
vi.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ demo: null }) }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeColors: {} }) }));
vi.mock('../../i18n', async importOriginal => ({ ...await importOriginal<typeof import('../../i18n')>(), useI18n: () => ({ text: (value: string) => value, language: 'en' }) }));
vi.mock('react-router-dom', () => ({ useParams: () => ({ id: state.id }), useNavigate: () => state.navigate, Link: ({ children }: { children: React.ReactNode }) => <span>{children}</span> }));
vi.mock('./LayoutCanvas', () => ({ default: (props: ComponentProps<typeof LayoutCanvas>) => { state.canvas = props; return <div data-canvas>{JSON.stringify(props.root)}</div>; } }));
vi.mock('./LayersPanel', () => ({ default: () => null }));
vi.mock('./BlockPalette', () => ({ default: () => null }));
vi.mock('./ContainerEditor', () => ({ default: () => null }));
vi.mock('../form/RichTextEditor', () => ({ default: () => null }));
vi.mock('../screens/Settings', () => ({ default: () => null }));
vi.mock('./pageEditor/editors/HeroSettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));
vi.mock('./pageEditor/editors/CtaSectionSettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));
vi.mock('./pageEditor/editors/FeatureGridSettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));
vi.mock('./pageEditor/editors/CardSettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));
vi.mock('./pageEditor/editors/CounterSettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));
vi.mock('./pageEditor/editors/GallerySettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));
vi.mock('./pageEditor/editors/SliderSettingsEditor', () => ({ default: ({ target }: { target: unknown }) => <div data-editor-target>{JSON.stringify(target)}</div> }));

let host: HTMLDivElement;
let root: Root;
let pages: Record<string, Page>;
let sourceSection: ContainerNode;
let clipboardDescriptor: PropertyDescriptor | undefined;
const flex = { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' } as const;
async function render() {
  await act(async () => root.render(<PageEditor />));
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)); });
}
async function click(label: string) {
  const button = Array.from(host.querySelectorAll('button')).find(button => button.textContent?.trim() === label);
  expect(button, label).toBeDefined();
  await act(async () => button!.click());
}
function ids(node: LayoutNode): string[] { return [node.id, ...(node.children ?? []).flatMap(ids)]; }
function destinationRoot(): ContainerNode {
  expect(state.canvas?.root.type).toBe('container');
  return state.canvas!.root as ContainerNode;
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('alert', vi.fn());
  vi.stubGlobal('confirm', vi.fn(() => true));
  state.id = 'source';
  state.canvas = null;
  sessionStorage.clear();
  clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  sourceSection = { type: 'container', id: 'source-section', flex: { ...flex, backgroundColor: 'rgba(20, 40, 60, 0.35)', gap: '24px' }, style: { 'background-color': '#12345680', border: '2px solid rgba(255, 0, 0, 0.4)' }, children: [
    { type: 'block', id: 'source-text', plugin: 'text-block', data: { content: '<p><mark style="background-color:rgba(255,0,0,.3)">Authored text</mark> <a href="/contact">Contact</a></p>', color: '#33445580', align: 'center', extension: { keep: true } } },
    { type: 'block', id: 'source-custom', plugin: 'raw-html', data: { html: '<div style="opacity: .45">Custom HTML</div>' } },
  ] };
  pages = {
    source: { id: 'source', path: '/source', layout: { title: 'Source page', root: { type: 'container', id: 'source-root', flex, children: [structuredClone(sourceSection)] } } },
    destination: { id: 'destination', path: '/destination', layout: { title: 'Destination page', root: { type: 'container', id: 'destination-root', flex, children: [{ type: 'block', id: 'existing-destination-text', plugin: 'text-block', data: { content: '<p>Already here</p>' } }] } } },
  };
  api.get.mockReset().mockImplementation(async (id: string) => structuredClone(pages[id]));
  api.update.mockReset().mockImplementation(async (id: string, layout: PageLayout, path: string) => { pages[id] = { id, path, layout: structuredClone(layout) }; });
  api.plugins.mockReset().mockResolvedValue([{ id: 'text-block', name: 'Text Block', capabilities: { ui: true }, schema: {} }, { id: 'raw-html', name: 'Custom HTML', capabilities: { ui: true }, schema: {} }]);
  api.siteGet.mockReset().mockResolvedValue({ navigation: {}, footer: {} });
  api.siteUpdate.mockReset().mockResolvedValue(undefined);
  api.identity.mockReset().mockResolvedValue({ title: 'Site' });
  api.notFound.mockReset().mockResolvedValue({ page_id: null });
  host = document.createElement('div');
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  sessionStorage.clear();
  if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
  else Reflect.deleteProperty(navigator, 'clipboard');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('PageEditor section copy between pages', () => {
  it('discards a pending clipboard read when the route changes', async () => {
    let releaseRead!: (value: string) => void;
    const pendingRead = new Promise<string>(resolve => { releaseRead = resolve; });
    const readText = vi.fn(() => pendingRead);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } });
    await render();
    await click('Paste section');
    expect(readText).toHaveBeenCalledOnce();
    state.id = 'destination';
    await render();
    const destinationBeforePaste = structuredClone(destinationRoot());
    await act(async () => releaseRead(serializeSection(sourceSection)));
    expect(destinationRoot()).toEqual(destinationBeforePaste);
    expect(host.querySelector('[role="status"]')?.textContent).not.toBe('Section pasted.');
    await click('Save Page');
    expect(api.update).toHaveBeenLastCalledWith('destination', expect.objectContaining({ root: destinationBeforePaste }), '/destination', 0);
  });

  it.each([false, true])('pastes, saves and reloads a section with clipboard permission denied: %s', async denied => {
    let copiedText = '';
    const clipboard = {
      writeText: vi.fn(async (value: string) => { if (denied) throw new DOMException('Denied', 'NotAllowedError'); copiedText = value; }),
      readText: vi.fn(async () => { if (denied) throw new DOMException('Denied', 'NotAllowedError'); return copiedText; }),
    };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
    await render();
    await act(async () => state.canvas!.onNodeSelect(sourceSection.id));
    await click('Copy section');
    expect(host.querySelector('[role="status"]')?.textContent).toContain('Section copied.');
    expect(clipboard.writeText).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem(SECTION_CLIPBOARD_KEY)).toContain('Authored text');
    // Force the permitted case to use the browser clipboard; denied access uses
    // the same-tab storage fallback across a complete editor remount.
    if (!denied) sessionStorage.removeItem(SECTION_CLIPBOARD_KEY);
    await act(async () => root.unmount());
    root = createRoot(host);
    state.id = 'destination';
    await render();
    expect(api.get).toHaveBeenLastCalledWith('destination');
    await click('Paste section');
    expect(clipboard.readText).toHaveBeenCalledTimes(denied ? 0 : 1);
    expect(host.querySelector('[role="status"]')?.textContent).toBe('Section pasted.');
    const pasted = destinationRoot().children[1] as ContainerNode;
    expect(pasted.type).toBe('container');
    expect(pasted.flex).toEqual(sourceSection.flex);
    expect(pasted.style).toEqual(sourceSection.style);
    const oldIds = new Set([...ids(sourceSection), 'destination-root', 'existing-destination-text']);
    expect(ids(pasted).every(id => !oldIds.has(id))).toBe(true);
    expect(new Set(ids(pasted)).size).toBe(ids(pasted).length);
    expect(pasted.children.map(child => child.type === 'block' && child.data)).toEqual(sourceSection.children.map(child => child.type === 'block' && child.data));
    expect(state.canvas!.selectedNodeId).toBe(pasted.id);
    await click('Save Page');
    expect(api.update).toHaveBeenLastCalledWith('destination', expect.objectContaining({ title: 'Destination page' }), '/destination', 0);
    expect(api.siteUpdate).not.toHaveBeenCalled();
    const saved = pages.destination.layout!.root as ContainerNode;
    expect(saved.children[1]).toEqual(pasted);
    expect((pages.source.layout!.root as ContainerNode).children[0]).toEqual(sourceSection);
    await act(async () => root.unmount());
    root = createRoot(host);
    await render();
    expect(destinationRoot().children[1]).toEqual(pasted);
    expect(host.querySelector('[data-canvas]')?.textContent).toContain('Authored text');
  });
});


it('copies the current container children without requiring reselection', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  await render();
  await act(async () => state.canvas!.onNodeSelect(sourceSection.id));
  const updatedRoot = structuredClone(destinationRoot());
  (updatedRoot.children[0] as ContainerNode).children.push({ type: 'block', id: 'new-child', plugin: 'text-block', data: { content: '<p>New child</p>' } });
  await act(async () => state.canvas!.onLayoutChange(updatedRoot));
  await click('Copy section');
  expect(parseSection(writeText.mock.calls[0][0])?.children).toHaveLength(3);
  expect(writeText.mock.calls[0][0]).toContain('New child');
});

it('recovers the latest storage-only copy across remounts instead of an older readable clipboard', async () => {
  const olderSection = { ...sourceSection, id: 'older-section', children: [] };
  const clipboard = {
    writeText: vi.fn().mockRejectedValue(new DOMException('Denied', 'NotAllowedError')),
    readText: vi.fn().mockResolvedValue(serializeSection(olderSection)),
  };
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clipboard });
  await render();
  await act(async () => state.canvas!.onNodeSelect(sourceSection.id));
  await click('Copy section');
  expect(sessionStorage.getItem(SECTION_CLIPBOARD_LOCAL_ONLY_KEY)).toBe('true');
  await act(async () => root.unmount());
  root = createRoot(host);
  state.id = 'destination';
  await render();
  await click('Paste section');
  expect(destinationRoot().children[1].children).toHaveLength(2);
  expect(clipboard.readText).not.toHaveBeenCalled();
  // A later successful copy restores ordinary system-clipboard paste behavior.
  clipboard.writeText.mockResolvedValue(undefined);
  await click('Copy section');
  expect(sessionStorage.getItem(SECTION_CLIPBOARD_LOCAL_ONLY_KEY)).toBeNull();
  await click('Paste section');
  expect(clipboard.readText).toHaveBeenCalledOnce();
  expect(destinationRoot().children[2].children).toEqual([]);
});

const specializedSelections = [
  ['hero', () => state.canvas!.onHeroElementSelect!('selected', { type: 'title' })],
  ['cta-section', () => state.canvas!.onCtaSectionElementSelect!('selected', { type: 'headline' })],
  ['feature-grid', () => state.canvas!.onFeatureGridElementSelect!('selected', { type: 'title' })],
  ['card', () => state.canvas!.onCardElementSelect!('selected', { type: 'badge', index: 4 })],
  ['slider', () => state.canvas!.onCardElementSelect!('selected', { type: 'button', index: 4 })],
  ['counter', () => state.canvas!.onCounterElementSelect!('selected', { type: 'text', index: 4, field: 'number' })],
  ['gallery', () => state.canvas!.onGalleryElementSelect!('selected', { type: 'image', index: 4, mode: 'selected' })],
] as const;

it.each(specializedSelections)('resets the %s element target when pasting or duplicating', async (plugin, selectElement) => {
  const section: LayoutNode = { type: 'block', id: 'selected', plugin, data: {} };
  (pages.source.layout!.root as ContainerNode).children = [section];
  api.plugins.mockResolvedValue([{ id: plugin, name: plugin, capabilities: { ui: true }, schema: {} }]);
  sessionStorage.setItem(SECTION_CLIPBOARD_KEY, serializeSection(section));
  await render();
  await act(async () => selectElement());
  expect(host.querySelector('[data-editor-target]')?.textContent).not.toBe('{"type":"general"}');
  await click('Paste section');
  expect(host.querySelector('[data-editor-target]')?.textContent).toBe('{"type":"general"}');
  await act(async () => selectElement());
  await click('Duplicate section');
  expect(host.querySelector('[data-editor-target]')?.textContent).toBe('{"type":"general"}');
});
