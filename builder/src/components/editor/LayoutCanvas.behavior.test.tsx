// @vitest-environment happy-dom
import { act, type ComponentProps } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LayoutCanvas from './LayoutCanvas';
import type { LayoutNode, Plugin } from '../../api/client';

const locale = vi.hoisted(() => ({ text: (value: string) => value, language: 'en' }));
const api = vi.hoisted(() => ({ renderBlock: vi.fn(), getPagePluginCss: vi.fn() }));
vi.mock('../../api/client', async importOriginal => { const client = await importOriginal<typeof import('../../api/client')>(); client.pagesApi.renderBlock = api.renderBlock; client.themesApi.getPagePluginCss = api.getPagePluginCss; return client; });
vi.mock('../../i18n', async importOriginal => ({ ...await importOriginal<typeof import('../../i18n')>(), useI18n: () => locale }));
vi.mock('../../contexts/ThemeContext', () => ({ useTheme: () => ({ themeRevision: 1, themeColors: {} }) }));
vi.mock('../../contexts/AdminPreferencesContext', () => ({ useAdminPreferences: () => ({ resolvedColorMode: 'light' }) }));
vi.mock('../form/RichTextEditor', () => ({ default: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => <textarea data-rich-text-editor value={value} onChange={event => onChange(event.target.value)} /> }));

let host: HTMLDivElement;
let root: Root;
const callbacks = () => ({ onNodeSelect: vi.fn(), onNodeHover: vi.fn(), onLayoutChange: vi.fn(), onBlockUpdate: vi.fn(), onNavbarDataChange: vi.fn(), onFooterDataChange: vi.fn(), onNavbarElementSelect: vi.fn(), onFooterElementSelect: vi.fn(), onHeroElementSelect: vi.fn(), onCtaSectionElementSelect: vi.fn(), onFeatureGridElementSelect: vi.fn(), onCardElementSelect: vi.fn(), onCounterElementSelect: vi.fn() });
const plugin = (id: string) => ({ id, name: id, schema: { type: 'object', properties: {} } } as Plugin);
const container = (children: LayoutNode[] = []): LayoutNode => ({ type: 'container', id: 'root', flex: { display: 'flex', flexDirection: 'column', flexWrap: 'nowrap', justifyContent: 'flex-start', alignItems: 'stretch' }, children });
async function mount(pluginId: string, html: string, data: Record<string, unknown> = {}, overrides: Partial<ComponentProps<typeof LayoutCanvas>> = {}) {
  api.renderBlock.mockResolvedValue(html);
  const handlers = callbacks();
  await act(async () => { root.render(<LayoutCanvas root={container([{ type: 'block', id: 'block-1', plugin: pluginId, data }])} plugins={[plugin(pluginId)]} selectedNodeId={null} hoveredNodeId={null} dragOverContainerId={null} {...handlers} {...overrides} />); });
  // Render requests dynamically import the API client; flush their state/effects.
  for (let i = 0; i < 10 && !host.querySelector('.block-content-shadow-host')?.shadowRoot; i++) { await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)); }); }
  const shadow = host.querySelector('.block-content-shadow-host')?.shadowRoot;
  return { ...handlers, shadow: shadow! };
}
function click(element: Element | null) { expect(element).not.toBeNull(); act(() => { element!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); }); }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  api.renderBlock.mockReset();
  api.getPagePluginCss.mockResolvedValue(':root { --theme-primary: red; }');
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('LayoutCanvas selection from rendered plugin markup', () => {
  it.each([
    ['heading', { type: 'title' }], ['text', { type: 'description' }], ['eyebrow', { type: 'eyebrow' }], ['tagline', { type: 'subtitle' }], ['image', { type: 'image' }], ['icon', { type: 'icon' }], ['button:primary', { type: 'cta', variant: 'primary' }], ['button:secondary', { type: 'cta', variant: 'secondary' }],
  ])('opens the hero %s controls', async (key, target) => {
    const view = await mount('hero', `<section><span data-hero-element-key="${key}">Example</span></section>`);
    click(view.shadow.querySelector('[data-hero-element-key]'));
    expect(view.onHeroElementSelect).toHaveBeenCalledWith('block-1', target);
  });
  it.each([
    ['badge', { type: 'badge' }], ['eyebrow', { type: 'eyebrow' }], ['headline', { type: 'headline' }], ['description', { type: 'description' }], ['image', { type: 'image' }], ['video', { type: 'video' }],
  ])('opens the CTA section %s controls', async (part, target) => {
    const view = await mount('cta-section', `<div class="cta-section__${part}">Example</div>`);
    click(view.shadow.querySelector(`.cta-section__${part}`));
    expect(view.onCtaSectionElementSelect).toHaveBeenCalledWith('block-1', target);
  });
  it('uses the saved CTA button index instead of its rendered position', async () => {
    const view = await mount('cta-section', '<a class="cta-section__button" data-cta-section-element-key="button:3" href="/external">Read</a>');
    click(view.shadow.querySelector('a'));
    expect(view.onCtaSectionElementSelect).toHaveBeenCalledWith('block-1', { type: 'button', index: 3 });
  });
  it.each(['icon', 'image', 'heading'])('opens card %s controls', async key => {
    const view = await mount('card', `<article class="card"><span data-card-element-key="${key}">Card</span></article>`);
    click(view.shadow.querySelector('[data-card-element-key]'));
    expect(view.onCardElementSelect).toHaveBeenCalledWith('block-1', { type: key === 'heading' ? 'general' : key });
  });
  it.each(['number', 'description'])('opens counter item %s controls', async field => {
    const view = await mount('counter', `<div data-counter-item-index="2"><span data-counter-field="${field}">42</span></div>`, { items: [{}, {}, { number: '42', description: 'Users' }] });
    click(view.shadow.querySelector('[data-counter-field]'));
    expect(view.onCounterElementSelect).toHaveBeenCalledWith('block-1', { type: 'text', index: 2, field });
  });
  it.each(['title', 'subtitle', 'description'])('opens Feature Grid %s controls', async part => {
    const view = await mount('feature-grid', `<h2 class="feature-grid__${part}">Example</h2>`);
    click(view.shadow.querySelector(`.feature-grid__${part}`));
    expect(view.onFeatureGridElementSelect).toHaveBeenCalledWith('block-1', { type: part });
  });
});

describe('LayoutCanvas loading and empty content', () => {
  it.each([
    ['image-block', {}, '.image-block--placeholder'],
    ['video-embed', { aspect_ratio: '4:3', size: 50, align: 'right' }, '.video-embed--right'],
    ['gallery', { images: [] }, '.gallery__empty'],
    ['faq', { items: [] }, '[data-faq-editor-empty]'],
  ])('renders the %s placeholder without requesting a block render', async (id, data, selector) => {
    const view = await mount(id, '', data);
    expect(view.shadow.querySelector(selector)).not.toBeNull();
    expect(api.renderBlock).not.toHaveBeenCalled();
  });
  it('renders the server result in an isolated shadow root with translated theme selectors', async () => {
    const view = await mount('raw-html', '<p data-example>Saved content</p>', { html: '<p>Saved content</p>' });
    expect(view.shadow.querySelector('[data-example]')?.textContent).toBe('Saved content');
    expect(view.shadow.querySelector('style')?.textContent).toContain(':host { --theme-primary: red; }');
    expect(api.renderBlock).toHaveBeenCalledWith({ id: 'block-1', plugin: 'raw-html', data: { html: '<p>Saved content</p>' } }, expect.any(AbortSignal));
    expect(host.querySelector('[data-example]')).toBeNull();
  });
  it('does not open inline controls in preview mode', async () => {
    const view = await mount('hero', '<h1 data-hero-element-key="heading">Hello</h1>', {}, { isEditingEnabled: false });
    click(view.shadow.querySelector('h1'));
    expect(view.onHeroElementSelect).not.toHaveBeenCalled();
    expect(host.querySelector('.layout-canvas--preview')).not.toBeNull();
  });
  it('does not duplicate navigation or footer already present in the page', async () => {
    await act(async () => { root.render(<LayoutCanvas root={container([{ type: 'block', id: 'nav', plugin: 'nav-bar', data: {} }, { type: 'block', id: 'footer', plugin: 'footer', data: {} }])} plugins={[plugin('nav-bar'), plugin('footer')]} selectedNodeId={null} hoveredNodeId={null} dragOverContainerId={null} {...callbacks()} />); });
    expect(host.querySelectorAll('.layout-global-block')).toHaveLength(0);
  });
});

describe('LayoutCanvas inline text editing', () => {
  it.each([
    ['hero', '<h1 data-hero-element-key="heading">Original</h1>', 'h1', { title: 'Original', custom: 'preserved' }, 'title'],
    ['cta-section', '<h2 data-cta-section-element-key="headline">Original</h2>', 'h2', { headline: 'Original', custom: 'preserved' }, 'headline'],
    ['button', '<a data-button-element-key="label"><span class="button__text">Original</span></a>', '.button__text', { text: 'Original', custom: 'preserved' }, 'text'],
  ])('commits %s text with Enter while preserving the other block fields', async (id, html, selector, data, field) => {
    const view = await mount(id, html, data);
    const element = view.shadow.querySelector<HTMLElement>(selector)!;
    act(() => element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(element.contentEditable).toBe('true');
    act(() => { element.textContent = '  Updated  '; element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { ...data, [field]: 'Updated' });
    expect(element.contentEditable).toBe('false');
  });
  it.each([
    ['hero', '<h1 data-hero-element-key="heading">Original</h1>', 'h1'],
    ['cta-section', '<h2 data-cta-section-element-key="headline">Original</h2>', 'h2'],
    ['button', '<a data-button-element-key="label"><span class="button__text">Original</span></a>', '.button__text'],
  ])('cancels %s text changes with Escape', async (id, html, selector) => {
    const view = await mount(id, html, { title: 'Original', headline: 'Original', text: 'Original' });
    const element = view.shadow.querySelector<HTMLElement>(selector)!;
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = 'Discard'; element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(view.onBlockUpdate).not.toHaveBeenCalled(); expect(element.textContent).toBe('Original');
  });
  it('updates only the selected CTA button, preserving its link and other buttons', async () => {
    const buttons = [{ text: 'First', url: '/one' }, { text: 'Second', url: '/two' }];
    const view = await mount('cta-section', '<a data-cta-section-element-key="button:1"><span class="cta-section__button-text">Second</span></a>', { buttons });
    const element = view.shadow.querySelector<HTMLElement>('.cta-section__button-text')!;
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = 'Changed'; element.dispatchEvent(new Event('blur')); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { buttons: [buttons[0], { text: 'Changed', url: '/two' }] });
    expect(buttons[1].text).toBe('Second');
  });
  it('reorders hero elements through drag events without losing their text', async () => {
    const data = { title: 'Heading', description: 'Body' };
    const view = await mount('hero', '<h1 data-hero-element-key="heading">Heading</h1><p data-hero-element-key="text">Body</p>', data);
    const from = view.shadow.querySelector<HTMLElement>('p')!;
    const to = view.shadow.querySelector<HTMLElement>('h1')!;
    const transfer = new DataTransfer();
    const drag = (name: string) => { const event = new Event(name, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: transfer }); return event; };
    act(() => {
      from.dispatchEvent(drag('dragstart'));
      to.dispatchEvent(drag('dragenter'));
      to.dispatchEvent(drag('dragover'));
      to.dispatchEvent(drag('drop'));
      from.dispatchEvent(drag('dragend'));
    });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', expect.objectContaining({ ...data, element_order: ['text', 'heading'] }));
    expect(from.classList.contains('hero-editor-dragging')).toBe(false); expect(to.classList.contains('hero-editor-drop-target')).toBe(false);
  });
});

describe('LayoutCanvas global element selection', () => {
  it.each([
    ['navbar__logo-text', '', { type: 'brand' }], ['navbar__logo-image', '', { type: 'logo' }], ['navbar__cta', '', { type: 'cta', variant: 'primary' }], ['navbar__cta navbar__cta--secondary', '', { type: 'cta', variant: 'secondary' }], ['navbar__cta', 'data-navbar-element-key="cta:additional:2"', { type: 'additionalCta', index: 2 }], ['navbar__menu-item', 'data-navbar-element-key="menu:4"', { type: 'menuItem', index: 4 }], ['navbar__divider', 'data-navbar-element-key="divider:1"', { type: 'divider', index: 1 }], ['appearance', 'data-navbar-element-key="appearance"', { type: 'appearance' }],
  ])('opens navigation controls for %s', async (className, attributes, target) => {
    const view = await mount('nav-bar', `<span class="${className}" ${attributes}>Navigation</span>`);
    click(view.shadow.querySelector('span')); expect(view.onNavbarElementSelect).toHaveBeenCalledWith(target);
  });
  it.each([
    ['newsletter', { type: 'newsletter' }], ['divider', { type: 'separator' }], ['social-link', { type: 'social', index: 0 }], ['social', { type: 'social' }], ['copyright', { type: 'legal', item: 'copyright' }], ['legal-link', { type: 'legal', item: 'link', index: 0 }], ['legal', { type: 'legal' }], ['logo-image', { type: 'logo' }], ['tagline', { type: 'description' }], ['logo-text', { type: 'brandName' }], ['brand', { type: 'elements' }],
  ])('opens footer controls for %s', async (className, target) => {
    const view = await mount('footer', `<footer class="footer"><span class="footer__${className}">Footer</span></footer>`);
    click(view.shadow.querySelector('span')); expect(view.onFooterElementSelect).toHaveBeenCalledWith(target);
  });
  it('selects the footer column and link by rendered index', async () => {
    const view = await mount('footer', '<footer class="footer"><div class="footer__columns"><div class="footer__column"></div><div class="footer__column"><a class="footer__link-item">One</a><a class="footer__link-item">Two</a></div></div></footer>');
    click(view.shadow.querySelectorAll('a')[1]); expect(view.onFooterElementSelect).toHaveBeenCalledWith({ type: 'links', index: 1, linkIndex: 1 });
  });
});

describe('LayoutCanvas tab interaction', () => {
  const markup = '<section data-tabs><div data-tabs-list role="tablist"><button id="tab-a" data-tab-trigger data-tab-index="0"><span data-tabs-edit="label">First</span></button><button id="tab-b" data-tab-trigger data-tab-index="1"><span data-tabs-edit="label">Second</span></button></div><div data-tab-panel data-tab-index="0"><div data-tabs-edit="content">First content</div></div><div data-tab-panel data-tab-index="1"><div data-tabs-edit="content">Second content</div></div></section>';
  const data = { items: [{ label: 'First', content: 'First content' }, { label: 'Second', content: 'Second content' }] };
  it('switches visible panels and selected ARIA state on click', async () => {
    const view = await mount('tabs', markup, data);
    const triggers = view.shadow.querySelectorAll('[data-tab-trigger]'); const panels = view.shadow.querySelectorAll<HTMLElement>('[data-tab-panel]');
    click(triggers[1]); expect(triggers[1].getAttribute('aria-selected')).toBe('true'); expect(triggers[0].getAttribute('aria-selected')).toBe('false'); expect(panels[0].hidden).toBe(true); expect(panels[1].hidden).toBe(false);
  });
  it.each([['ArrowRight', 1], ['ArrowLeft', 1], ['End', 1], ['Home', 0]])('uses %s to select tab %s', async (key, selectedIndex) => {
    const view = await mount('tabs', markup, data); const triggers = view.shadow.querySelectorAll('[data-tab-trigger]');
    act(() => triggers[0].dispatchEvent(new KeyboardEvent('keydown', { key: String(key), bubbles: true })));
    expect(triggers[Number(selectedIndex)].getAttribute('aria-selected')).toBe('true');
  });
  it('commits an edited tab label while preserving its content', async () => {
    const view = await mount('tabs', markup, data); const label = view.shadow.querySelectorAll<HTMLElement>('[data-tabs-edit="label"]')[1];
    act(() => { label.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); label.textContent = 'New label'; label.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { items: [data.items[0], { label: 'New label', content: 'Second content' }] });
  });
});

describe('LayoutCanvas FAQ interaction', () => {
  const markup = '<section data-faq data-faq-mode="single"><div data-faq-category-index="0"><h3 data-faq-category-name>General</h3></div><div data-faq-item-index="0"><button data-faq-trigger aria-controls="answer-0" aria-expanded="false"><span data-faq-edit="question">Question one</span></button><div id="answer-0" data-faq-panel hidden><div data-faq-edit="answer"><p>First answer</p></div></div></div><div data-faq-item-index="1"><button data-faq-trigger aria-controls="answer-1" aria-expanded="false"><span data-faq-edit="question">Question two</span></button><div id="answer-1" data-faq-panel hidden><div data-faq-edit="answer"><p>Second answer</p></div></div></div></section>';
  const data = { items: [{ question: 'Question one', answer: '<p>First answer</p>', category: 'General' }, { question: 'Question two', answer: '<p>Second answer</p>', category: '' }], categories: [{ name: 'General', visible: true }] };
  it('opens one answer at a time in single mode', async () => {
    const view = await mount('faq', markup, data);
    const triggers = view.shadow.querySelectorAll('[data-faq-trigger]'); const panels = view.shadow.querySelectorAll<HTMLElement>('[data-faq-panel]');
    click(triggers[0]); expect(panels[0].hidden).toBe(false); click(triggers[1]); expect(panels[0].hidden).toBe(true); expect(panels[1].hidden).toBe(false);
  });
  it.each(['add', 'duplicate', 'remove', 'toggle-initial', 'add-category', 'toggle-category', 'remove-category', 'add-label', 'add-description'])('persists FAQ action %s through the canvas toolbar', async action => {
    const view = await mount('faq', markup, data, { selectedNodeId: 'block-1' });
    click(view.shadow.querySelector(`[data-faq-editor-action="${action}"]`));
    expect(view.onBlockUpdate).toHaveBeenCalledTimes(1);
    const result = view.onBlockUpdate.mock.calls[0][1];
    if (action === 'add') expect(result.items).toHaveLength(3);
    if (action === 'duplicate') { expect(result.items).toHaveLength(3); expect(result.items[1].question).toContain('(copy)'); }
    if (action === 'remove') expect(result.items).toEqual([data.items[1]]);
    if (action === 'toggle-initial') expect(result.items[0].initially_open).toBe(true);
    if (action === 'add-category') expect(result.categories).toHaveLength(2);
    if (action === 'toggle-category') expect(result.categories[0].visible).toBe(false);
    if (action === 'remove-category') { expect(result.categories).toEqual([]); expect(result.items[0].category).toBe(''); }
    if (action === 'add-label') expect(result.show_label).toBe(true);
    if (action === 'add-description') expect(result.show_description).toBe(true);
    expect(data.items).toHaveLength(2); expect(data.categories).toHaveLength(1);
  });
  it('edits a question while retaining its HTML answer', async () => {
    const view = await mount('faq', markup, data, { selectedNodeId: 'block-1' });
    const question = view.shadow.querySelector<HTMLElement>('[data-faq-edit="question"]')!;
    act(() => { question.dispatchEvent(new MouseEvent('click', { bubbles: true })); question.textContent = 'New question'; question.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', expect.objectContaining({ items: [expect.objectContaining({ question: 'New question', answer: '<p>First answer</p>' }), data.items[1]] }));
  });
});

describe('LayoutCanvas nested grids and sliders', () => {
  it.each(['content-grid', 'steps'])('renders %s child slots and one empty drop target', async id => {
    const child: LayoutNode = { type: 'block', id: 'nested', plugin: 'raw-html', data: { html: 'Child' } };
    await mount(id, '<p>Nested content</p>', {}, { root: container([{ type: 'block', id: 'grid', plugin: id, data: { columns: 2, gap: '24px', padding_top: '2rem' }, children: [child] }]), plugins: [plugin(id), plugin('raw-html')] });
    const grid = host.querySelector<HTMLElement>('.layout-content-grid-canvas')!;
    expect(grid.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))'); expect(grid.style.gap).toBe('24px'); expect(host.querySelectorAll('.layout-content-grid-slot-wrap')).toHaveLength(2);
    expect(host.querySelector('.layout-content-grid-empty-slot')).not.toBeNull();
    if (id === 'steps') expect(host.querySelector('.layout-steps-number')?.textContent).toBe('1');
  });
  it('reserves the same top badge row for every card in a grid', async () => {
    const children: LayoutNode[] = [{ type: 'block', id: 'first', plugin: 'card', data: { badges: [{ text: 'Featured', area: 'card-top' }] } }, { type: 'block', id: 'second', plugin: 'card', data: { title: 'No badge' } }];
    await mount('content-grid', '<article class="card">Card</article>', {}, { root: container([{ type: 'block', id: 'grid', plugin: 'content-grid', data: {}, children }]), plugins: [plugin('content-grid'), plugin('card')] });
    const requests = api.renderBlock.mock.calls.map(call => call[0]); expect(requests.filter(request => request.plugin === 'card')).toHaveLength(2);
    expect(children[1].type === 'block' && children[1].data).toEqual({ title: 'No badge' });
    expect(requests.find(request => request.id === 'second')?.data).toEqual(expect.objectContaining({ title: 'No badge', _reserve_card_top_badge_row: true }));
  });
  it('moves a non-looping slider through its children and disables navigation at its bounds', async () => {
    const children: LayoutNode[] = [0, 1, 2].map(index => ({ type: 'block', id: `slide-${index}`, plugin: 'raw-html', data: {} }));
    await mount('slider', '<p>Slide</p>', {}, { root: container([{ type: 'block', id: 'slider', plugin: 'slider', data: { slides_visible: 1, loop: false, height: 300, arrow_position: 'beside', arrow_icon: 'chevron' }, children }]), plugins: [plugin('slider'), plugin('raw-html')] });
    const track = host.querySelector<HTMLElement>('.layout-slider-canvas-track')!; const scroll = vi.fn(); track.scrollTo = scroll;
    const slides = host.querySelectorAll<HTMLElement>('.layout-slider-slide:not(.layout-slider-slide--empty)'); slides.forEach((slide, index) => Object.defineProperty(slide, 'offsetLeft', { value: index * 100 }));
    const previous = host.querySelector<HTMLButtonElement>('[aria-label="Previous slide"]')!; const next = host.querySelector<HTMLButtonElement>('[aria-label="Next slide"]')!;
    expect(previous.disabled).toBe(true); expect(next.disabled).toBe(false); click(next); expect(scroll).toHaveBeenLastCalledWith({ left: 100, behavior: 'smooth' });
    track.scrollLeft = 100; act(() => track.dispatchEvent(new Event('scroll', { bubbles: true }))); click(next); expect(scroll).toHaveBeenLastCalledWith({ left: 200, behavior: 'smooth' }); expect(next.disabled).toBe(true);
    expect(host.querySelector('.layout-slider-slide')?.getAttribute('style')).toContain('height: 300px');
  });
  it('omits empty drop slots when rendering a grid in preview mode', async () => {
    await mount('content-grid', '', {}, { root: container([{ type: 'block', id: 'grid', plugin: 'content-grid', data: { columns: 4 }, children: [] }]), isEditingEnabled: false });
    expect(host.querySelectorAll('.layout-content-grid-slot-wrap')).toHaveLength(0);
  });
});

describe('LayoutCanvas card and comparison text editing', () => {
  it.each([
    ['heading', 'title', { title: 'Old' }], ['text:0', 'texts', { texts: [{ text: 'Old', color: 'red' }] }],
  ])('edits card %s while preserving other properties', async (key, field, data) => {
    const view = await mount('card', `<article class="card"><span data-card-element-key="${key}">Old</span></article>`, { ...data, custom: 'kept' });
    const element = view.shadow.querySelector<HTMLElement>('[data-card-element-key]')!;
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = 'New'; element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(view.onBlockUpdate).toHaveBeenCalledTimes(1); const result = view.onBlockUpdate.mock.calls[0][1]; expect(result.custom).toBe('kept');
    if (field === 'title') expect(result.title).toBe('New'); else expect(result.texts[0]).toEqual(expect.objectContaining({ text: 'New', color: 'red' }));
  });
  it('edits a comparison option name and notifies the page sidebar of its selection', async () => {
    const selected = vi.fn(); window.addEventListener('cms:comparison-option-select', selected);
    const plans = [{ name: 'Basic' }, { name: 'Premium' }];
    const view = await mount('data-table', '<div data-plan-column="1"><h3 data-comparison-edit="option_name" data-option-index="1">Premium</h3></div>', { plans });
    const element = view.shadow.querySelector<HTMLElement>('h3')!; click(element);
    expect(selected).toHaveBeenCalled(); expect((selected.mock.calls[0][0] as CustomEvent).detail).toEqual({ nodeId: 'block-1', optionIndex: 1, textField: 'option_name' });
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = 'Pro'; element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { plans: [{ name: 'Basic' }, { name: 'Pro' }] });
    expect(element.getAttribute('aria-readonly')).toBe('true'); window.removeEventListener('cms:comparison-option-select', selected);
  });
});

describe('LayoutCanvas element reordering', () => {
  it.each([
    ['cta-section', 'cta-section', { headline: 'Heading', description: 'Body' }, 'description', 'headline', 'onBlockUpdate'],
    ['nav-bar', 'navbar', { logo_text: 'Site', menu_items: [{ label: 'Home' }] }, 'menu:0', 'logo:brand', 'onNavbarDataChange'],
    ['footer', 'footer', { logo_text: 'Site', copyright_text: 'Copyright' }, 'legal', 'brand', 'onFooterDataChange'],
    ['card', 'card', { title: 'Heading', texts: [{ text: 'Body' }] }, 'text:0', 'heading', 'onBlockUpdate'],
  ] as const)('reorders %s content and clears drag feedback', async (id, prefix, data, fromKey, toKey, callback) => {
    const view = await mount(id, `<section class="${prefix}"><div data-${prefix}-element-key="${toKey}">First</div><div data-${prefix}-element-key="${fromKey}">Second</div></section>`, data, id === 'footer' ? { root: container(), siteFooterData: data } : {});
    const from = view.shadow.querySelector<HTMLElement>(`[data-${prefix}-element-key="${fromKey}"]`)!; const to = view.shadow.querySelector<HTMLElement>(`[data-${prefix}-element-key="${toKey}"]`)!;
    const transfer = new DataTransfer();
    const fire = (element: HTMLElement, name: string) => { const event = new Event(name, { bubbles: true, cancelable: true }); Object.defineProperty(event, 'dataTransfer', { value: transfer }); element.dispatchEvent(event); };
    act(() => { fire(from, 'dragstart'); fire(to, 'dragenter'); fire(to, 'dragleave'); fire(to, 'dragenter'); fire(to, 'dragover'); fire(to, 'drop'); fire(from, 'dragend'); });
    expect(view[callback]).toHaveBeenCalled(); const args = view[callback].mock.calls[0]; const next = args[args.length - 1]; expect(next.element_order.slice(0, 2)).toEqual([fromKey, toKey]); expect(next).toEqual(expect.objectContaining(data));
    expect(to.className).not.toContain('drop-target'); expect(from.className).not.toContain('dragging');
  });
});

describe('LayoutCanvas additional inline text', () => {
  it('updates one counter value while retaining its paired description', async () => {
    const data = { items: [{ number: '42', description: 'Users' }] };
    const view = await mount('counter', '<div data-counter-item-index="0"><span data-counter-field="number">42</span></div>', data); const element = view.shadow.querySelector<HTMLElement>('span')!;
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = '100'; element.dispatchEvent(new KeyboardEvent('keypress', { key: '0', bubbles: true })); element.dispatchEvent(new KeyboardEvent('keyup', { key: '0', bubbles: true })); element.dispatchEvent(new Event('blur')); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { items: [{ number: '100', description: 'Users' }] }); expect(data.items[0].number).toBe('42');
  });
  it('updates the global footer brand label and supports cancelling another edit', async () => {
    const view = await mount('footer', '<footer><span data-footer-edit-field="brand-name">Site</span></footer>', {}, { root: container(), siteFooterData: { logo_text: 'Site', copyright_text: 'Kept' } }); const element = view.shadow.querySelector<HTMLElement>('span')!;
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = 'Updated'; element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });
    expect(view.onFooterDataChange).toHaveBeenCalledWith({ logo_text: 'Updated', copyright_text: 'Kept' });
    act(() => { element.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })); element.textContent = 'Discard'; element.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(view.onFooterDataChange).toHaveBeenCalledTimes(1); expect(element.textContent).toBe('Updated');
  });
});

function changeTextarea(element: HTMLTextAreaElement, value: string) {
  act(() => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(element, value);
    element.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

describe('LayoutCanvas rich content editing boundaries', () => {
  it('opens an empty text block for editing and preserves its other fields when its HTML changes', async () => {
    const data = { content: '<p><br></p>', color: '#123456' };
    const view = await mount('text-block', '', data, { selectedNodeId: 'block-1' });
    const placeholder = host.querySelector('.text-block-empty-placeholder')!;
    act(() => placeholder.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(view.onNodeSelect).toHaveBeenCalledWith('block-1');
    const editor = host.querySelector<HTMLTextAreaElement>('[data-rich-text-editor]')!;
    expect(editor.value).toBe('<p><br></p>');
    changeTextarea(editor, '<p>Written text</p>');
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { ...data, content: '<p>Written text</p>' });
    click(host.querySelector('.layout-block-rich-text-editor-save'));
    expect(host.querySelector('[data-rich-text-editor]')).toBeNull();
  });

  it('opens a populated text block from rendered markup and keeps editing gestures inside the editor', async () => {
    const view = await mount('text-block', '<div data-text-block-editable="content"><p>Original</p></div>', { content: '<p>Original</p>' }, { selectedNodeId: 'block-1' });
    act(() => view.shadow.querySelector('[data-text-block-editable]')!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    const editor = host.querySelector('.layout-block-rich-text-editor')!;
    const outerGesture = vi.fn(); window.addEventListener('keydown', outerGesture);
    await act(async () => {
      editor.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
      editor.dispatchEvent(new KeyboardEvent('keypress', { key: 'a', charCode: 97, bubbles: true }));
      editor.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      editor.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
      editor.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      editor.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
      editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    });
    expect(outerGesture).not.toHaveBeenCalled();
    expect(host.querySelector('[data-rich-text-editor]')).toBeNull();
    expect(view.onBlockUpdate).not.toHaveBeenCalled();
    window.removeEventListener('keydown', outerGesture);
  });

  it('edits the selected tab content while retaining labels and other tab panels', async () => {
    const data = { items: [{ label: 'First', content: '<p>One</p>' }, { label: 'Second', content: '<p>Two</p>' }], orientation: 'vertical' };
    const markup = '<section data-tabs><div data-tabs-list><button data-tab-trigger data-tab-index="0">First</button><button data-tab-trigger data-tab-index="1">Second</button></div><div data-tab-panel data-tab-index="0"><div data-tabs-edit="content">One</div></div><div data-tab-panel data-tab-index="1"><div data-tabs-edit="content">Two</div></div></section>';
    const view = await mount('tabs', markup, data, { selectedNodeId: 'block-1' });
    const content = view.shadow.querySelectorAll('[data-tabs-edit="content"]')[1];
    act(() => content.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })));
    expect(host.querySelector('.tabs-canvas-content-editor__heading')?.textContent).toContain('Second');
    const editor = host.querySelector<HTMLTextAreaElement>('[data-rich-text-editor]')!;
    expect(editor.value).toBe('<p>Two</p>');
    changeTextarea(editor, '<p>Updated second panel</p>');
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { ...data, items: [data.items[0], { label: 'Second', content: '<p>Updated second panel</p>' }] });
    await act(async () => editor.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })));
    expect(host.querySelector('[data-rich-text-editor]')).toBeNull();
  });

  it.each(['Escape', 'Save & close'])('closes a schema-driven inline editor with %s without selecting its parent', async closeWith => {
    const editablePlugin = { ...plugin('custom'), schema: { type: 'object', properties: { title: { type: 'string', title: 'Title' } } }, ui_config: { inline_editing: true } } as Plugin;
    const view = await mount('custom', '', { title: 'Original' }, { selectedNodeId: 'block-1', plugins: [editablePlugin] });
    const field = host.querySelector<HTMLInputElement>('input')!;
    expect(field.value).toBe('Original');
    act(() => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Edited'); field.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', { title: 'Edited' });
    if (closeWith === 'Escape') act(() => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    else click(host.querySelector('.layout-block-inline-editor-save'));
    expect(view.onNodeSelect).toHaveBeenCalledWith(null);
  });
});

describe('LayoutCanvas Feature Grid card reordering', () => {
  const markup = '<section class="feature-grid"><article class="feature-grid__item" data-index="0"><h3 data-feature-grid-item-element-key="title">Title</h3><p data-feature-grid-item-element-key="description">Description</p></article><article class="feature-grid__item" data-index="1"><h3 data-feature-grid-item-element-key="title">Other</h3></article></section>';
  const data = { features: [{ title: 'Title', description: 'Description' }, { title: 'Other', description: 'Other description' }] };
  function drag(element: HTMLElement, name: string, transfer: DataTransfer) {
    const event = new Event(name, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'dataTransfer', { value: transfer }); element.dispatchEvent(event); return event;
  }
  it('reorders card content consistently across features and clears drag feedback', async () => {
    const view = await mount('feature-grid', markup, data);
    const from = view.shadow.querySelector<HTMLElement>('[data-feature-grid-item-element-key="description"]')!;
    const target = view.shadow.querySelector<HTMLElement>('[data-feature-grid-item-element-key="title"]')!;
    const transfer = new DataTransfer();
    act(() => { drag(from, 'dragstart', transfer); drag(target, 'dragenter', transfer); drag(target, 'dragleave', transfer); drag(target, 'dragover', transfer); drag(target, 'drop', transfer); drag(from, 'dragend', transfer); });
    expect(view.onBlockUpdate).toHaveBeenCalledWith('block-1', expect.objectContaining({ card_element_order: ['icon', 'description', 'title', 'link'] }));
    const updated = view.onBlockUpdate.mock.calls[0][1];
    expect(updated.features[0].element_order).toEqual(updated.features[1].element_order);
    expect(updated.features[1].title).toBe('Other');
    expect(target.classList.contains('feature-grid-editor-drop-target')).toBe(false);
    expect(from.classList.contains('feature-grid-editor-dragging')).toBe(false);
  });
  it.each(['not JSON', JSON.stringify({ featureIndex: 1, key: 'description' })])('ignores malformed or foreign-card drag data: %s', async payload => {
    const view = await mount('feature-grid', markup, data);
    const target = view.shadow.querySelector<HTMLElement>('[data-feature-grid-item-element-key="title"]')!;
    const transfer = new DataTransfer(); transfer.setData('application/x-feature-grid-card-element', payload);
    act(() => { drag(target, 'dragenter', transfer); drag(target, 'drop', transfer); });
    expect(view.onBlockUpdate).not.toHaveBeenCalled();
    expect(target.classList.contains('feature-grid-editor-drop-target')).toBe(false);
  });
});

 it('applies navigation dark defaults to all canvas blocks without changing admin appearance', async () => {
  const view = await mount('hero', '<h1>Example</h1>', {}, { siteNavigationData: { appearance: { enabled: true, default_mode: 'dark' } } });
  expect(view.shadow.querySelector('style')!.textContent).toContain('--theme-background:#0f172a;');
  const css = view.shadow.querySelector('style')!.textContent!;
  expect(css).toContain('--theme-text:#f8fafc;');
  // Inherited colors and semantic aliases must match Core public rendering.
  expect(css).toContain('--theme-accent:#06b6d4;');
  expect(css).toContain('--theme-error:#dc2626;');
  expect(css).toContain('--cms-dark-surface:var(--theme-surface);');
  expect(css).toContain('--cms-dark-surface-elevated:var(--theme-surface-elevated);');
  expect(css).toContain('--cms-dark-text:var(--theme-text);');
  expect(css).toContain('--cms-dark-border:var(--theme-border);');
  expect(css).toContain('--cms-primary-foreground:var(--theme-background);');
  expect(host.querySelector<HTMLElement>('.layout-canvas')!.style.backgroundColor).toBe('#0f172a');
  await mount('hero', '<h1>Example</h1>', {}, { siteNavigationData: { appearance: { enabled: true, default_mode: 'light' } } });
  expect(host.querySelector('.block-content-shadow-host')!.shadowRoot!.querySelector('style')!.textContent).not.toContain('--theme-background:#0f172a;');
 });

 it('keeps an uncolored container light background inherited while projecting its dark choice', async () => {
  const layout = container([{ type: 'block', id: 'block-1', plugin: 'hero', data: {} }]);
  if (layout.type !== 'container') throw new Error('Expected container');
  layout.flex._dark_colors = { backgroundColor: 'theme' };
  const view = await mount('hero', '<h1>Example</h1>', {}, { root: layout, siteNavigationData: { appearance: { enabled: true, default_mode: 'light' } } });
  expect(host.querySelector('.layout-container')?.getAttribute('style')).toContain('var(--cms-only-dark, revert-layer) var(--cms-only-light, var(--cms-appearance-surface))');
  expect(view.shadow.querySelector('style')?.textContent).toContain('--cms-only-dark:initial;');
  expect(view.shadow.querySelector('style')?.textContent).toContain('--cms-appearance-text:var(--theme-text);');
 });
