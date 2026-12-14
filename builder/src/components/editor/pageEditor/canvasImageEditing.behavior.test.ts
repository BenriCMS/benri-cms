// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasImageEditing } from './canvasImageEditing';

let container: HTMLDivElement;
const cleanups: Array<() => void> = [];
const geometry = { image_scale: 100, image_focus_x: 50, image_focus_y: 50 };
function rectangle(width = 300, height = 300) {
  return { x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
}
function markup(html: string) {
  container.innerHTML = html;
  container.querySelectorAll<HTMLElement>('*').forEach(element => { element.getBoundingClientRect = () => rectangle(); });
  container.querySelectorAll<HTMLImageElement>('img').forEach(image => {
    Object.defineProperties(image, { naturalWidth: { configurable: true, value: 900 }, naturalHeight: { configurable: true, value: 300 } });
  });
}
function pointer(target: EventTarget, name: string, x: number, y = 0, pointerId = 7, button = 0) {
  const event = new PointerEvent(name, { bubbles: true, cancelable: true, pointerId, button, clientX: x, clientY: y });
  target.dispatchEvent(event); return event;
}
function pan(overlay: HTMLElement, dx = 150, dy = 0) { pointer(overlay, 'pointerdown', 0); pointer(window, 'pointermove', dx, dy); pointer(window, 'pointerup', dx, dy); }
function install(plugin: string, read: () => Record<string, any>, save = vi.fn(), select = vi.fn(), index?: number) {
  cleanups.push(installCanvasImageEditing(container, plugin, read, save, select, index));
  return { save, select, overlay: container.querySelector<HTMLElement>('.canvas-image-editor')! };
}
beforeEach(() => {
  container = document.createElement('div'); document.body.append(container);
  vi.stubGlobal('Image', class { naturalWidth = 900; naturalHeight = 300; src = ''; });
});
afterEach(() => { cleanups.splice(0).forEach(cleanup => cleanup()); container.remove(); vi.unstubAllGlobals(); });

describe('image editor pointer lifecycle', () => {
  it.each([
    ['card', '<article class="card"><div class="card__image-wrap"><img></div></article>', '.card', '--card-image-'],
    ['image-block', '<div class="image-block"><div class="image-block-wrapper"><img></div></div>', '.image-block', '--img-'],
    ['hero', '<section class="hero"><div class="hero__image-wrap"><img></div></section>', '.hero__image-wrap', '--hero-image-'],
    ['cta-section', '<section class="cta-section__image"><div class="cta-section__image-frame"><img></div></section>', '.cta-section__image', '--cta-image-'],
  ])('pans %s images with a CSS preview then saves geometry and retires old offsets', (plugin, html, selector, prefix) => {
    markup(html);
    let data = { ...geometry, image_pan_x: 15, image_pan_y: 30, authored: 'kept' };
    const view = install(plugin, () => data);
    expect(view.overlay.querySelectorAll('[data-corner]')).toHaveLength(4);
    expect(view.overlay.getAttribute('aria-label')).toContain('Drag image to reposition');
    pointer(view.overlay, 'pointerdown', 0); expect(view.select).toHaveBeenCalledWith(undefined, 'image');
    pointer(window, 'pointermove', 150);
    const owner = container.querySelector<HTMLElement>(selector)!;
    expect(owner.style.getPropertyValue(`${prefix}position-x`)).toBe('25%'); expect(view.save).not.toHaveBeenCalled();
    data = { ...data, authored: 'edited in sidebar' };
    pointer(window, 'pointerup', 150);
    expect(view.save).toHaveBeenCalledWith({ ...geometry, image_focus_x: 25, authored: 'edited in sidebar' });
    expect(data.image_pan_x).toBe(15);
    pointer(window, 'pointermove', 300); pointer(window, 'pointerup', 300); expect(view.save).toHaveBeenCalledTimes(1);
  });

  it.each([['nw', -75, -75], ['ne', 75, -75], ['sw', -75, 75], ['se', 75, 75]] as const)('resizes proportionally from the %s corner', (corner, dx, dy) => {
    markup('<div class="image-block"><div class="image-block-wrapper"><img></div></div>');
    const view = install('image-block', () => ({ ...geometry, caption: 'Keep caption' }));
    pointer(view.overlay.querySelector(`[data-corner="${corner}"]`)!, 'pointerdown', 0);
    pointer(window, 'pointermove', dx, dy); pointer(window, 'pointerup', dx, dy);
    expect(view.save).toHaveBeenCalledWith({ ...geometry, image_scale: 125, caption: 'Keep caption' });
  });

  it('ignores a different pointer without ending the active gesture', () => {
    markup('<div class="image-block"><div class="image-block-wrapper"><img></div></div>');
    const view = install('image-block', () => geometry);
    pointer(view.overlay, 'pointerdown', 0);
    pointer(window, 'pointermove', 150, 0, 99); pointer(window, 'pointerup', 150, 0, 99);
    expect(view.save).not.toHaveBeenCalled(); expect(container.querySelector<HTMLElement>('.image-block')!.style.getPropertyValue('--img-position-x')).toBe('');
    pointer(window, 'pointermove', 150); pointer(window, 'pointercancel', 150);
    expect(view.save).toHaveBeenCalledWith({ ...geometry, image_focus_x: 25 });
  });

  it('does not save clicks, right-button drags or unloaded images', () => {
    markup('<div class="image-block"><div class="image-block-wrapper"><img></div></div>');
    const view = install('image-block', () => geometry);
    pointer(view.overlay, 'pointerdown', 0, 0, 7, 2); pointer(window, 'pointermove', 150); pointer(window, 'pointerup', 150);
    expect(view.select).not.toHaveBeenCalled();
    pointer(view.overlay, 'pointerdown', 0); pointer(window, 'pointerup', 0); expect(view.save).not.toHaveBeenCalled();
    view.select.mockClear(); Object.defineProperty(container.querySelector('img')!, 'naturalWidth', { value: 0 });
    pan(view.overlay); expect(view.save).not.toHaveBeenCalled(); expect(view.select).not.toHaveBeenCalled();
  });

  it('prevents native image dragging and overlay clicks from activating surrounding content', () => {
    markup('<div class="image-block"><div class="image-block-wrapper"><img></div></div>');
    const view = install('image-block', () => geometry); const parentClick = vi.fn(); container.addEventListener('click', parentClick);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true }); view.overlay.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true); expect(parentClick).not.toHaveBeenCalled();
    const drag = new Event('dragstart', { bubbles: true, cancelable: true }); container.querySelector('.image-block-wrapper')!.dispatchEvent(drag);
    expect(drag.defaultPrevented).toBe(true); expect(container.querySelector('img')!.draggable).toBe(false);
  });

  it('removes controls and pointer listeners when disposed during a gesture', () => {
    markup('<div class="image-block"><div class="image-block-wrapper"><img></div></div>');
    const save = vi.fn(); const cleanup = installCanvasImageEditing(container, 'image-block', () => geometry, save);
    const overlay = container.querySelector<HTMLElement>('.canvas-image-editor')!; pointer(overlay, 'pointerdown', 0); cleanup();
    pointer(window, 'pointermove', 150); pointer(window, 'pointerup', 150); expect(save).not.toHaveBeenCalled(); expect(container.querySelector('.canvas-image-editor')).toBeNull();
    const drag = new Event('dragstart', { bubbles: true, cancelable: true }); container.querySelector('.image-block-wrapper')!.dispatchEvent(drag); expect(drag.defaultPrevented).toBe(false);
  });

  it('keeps content without a matching or loaded image free of editing controls', () => {
    markup('<article class="card"><div class="card__image-wrap"></div></article>');
    const view = install('card', () => geometry); expect(view.overlay).toBeNull();
    expect(() => installCanvasImageEditing(container, 'unknown', () => ({}), vi.fn())()).not.toThrow();
  });
});

describe('image field mappings and collection selection', () => {
  it.each(['nav-bar', 'footer'])('maps %s logo geometry without replacing brand fields', plugin => {
    const name = plugin === 'nav-bar' ? 'navbar' : 'footer';
    markup(`<div class="${name}__logo"><div class="${name}__logo-image-frame"><img></div></div>`);
    const data = { logo_text: 'Brand', logo_image_scale: 100, logo_image_focus_x: 50, logo_image_focus_y: 50 };
    const view = install(plugin, () => data); pan(view.overlay);
    expect(view.save).toHaveBeenCalledWith({ ...data, logo_image_focus_x: 25 });
    expect(container.querySelector<HTMLElement>(`.${name}__logo`)!.style.getPropertyValue(`--${name}-logo-image-position-x`)).toBe('25%');
  });

  it('edits only the selected Gallery image and preserves its other items', () => {
    markup('<div data-gallery-image-index="0"><div class="gallery__image-frame"><img></div></div><div data-gallery-image-index="1"><div class="gallery__image-frame"><img></div></div><div data-gallery-image-index="bad"><div class="gallery__image-frame"><img></div></div>');
    const data = { title: 'Gallery', images: [{ url: '/first.png', ...geometry }, { url: '/second.png', ...geometry }] };
    const view = install('gallery', () => data, vi.fn(), vi.fn(), 1);
    expect(container.querySelectorAll('.canvas-image-editor')).toHaveLength(1); pan(view.overlay);
    expect(view.select).toHaveBeenCalledWith(1, 'image');
    expect(view.save).toHaveBeenCalledWith({ title: 'Gallery', images: [data.images[0], { ...data.images[1], image_focus_x: 25 }] });
    expect(data.images[1].image_focus_x).toBe(50);
  });

  it.each(['feature-grid', 'content-grid'])('updates only the targeted %s item image', plugin => {
    const feature = plugin === 'feature-grid'; const collection = feature ? 'features' : 'items';
    const html = feature ? '<article class="feature-grid__item" data-index="1"><div class="feature-grid__item-image-wrap"><img></div></article>' : '<article data-content-grid-image-index="1"><div class="content-grid__image-wrap"><img></div></article>';
    markup(html); const items = [{ title: 'First', ...geometry }, { title: 'Second', ...geometry }]; const data = { [collection]: items, section_title: 'Section' };
    const view = install(plugin, () => data); pan(view.overlay);
    expect(view.select).toHaveBeenCalledWith(1, 'image'); expect(view.save).toHaveBeenCalledWith({ ...data, [collection]: [items[0], { ...items[1], image_focus_x: 25 }] });
  });

  it.each(['card', 'feature-grid'])('maps %s icon-image geometry separately from its main image', plugin => {
    const frame = '<div class="' + (plugin === 'card' ? 'card__icon-image-frame' : 'feature-grid__icon-image-frame') + '"><img></div>';
    markup(plugin === 'card' ? frame : `<article class="feature-grid__item" data-index="0">${frame}</article>`);
    const item = { title: 'Keep title', icon_image_scale: 100, icon_image_focus_x: 50, icon_image_focus_y: 50, image_focus_x: 80 };
    const data = plugin === 'card' ? item : { features: [item], section_title: 'Section' };
    const view = install(plugin, () => data); pan(view.overlay);
    const next = { ...item, icon_image_focus_x: 25 };
    expect(view.select).toHaveBeenCalledWith(plugin === 'card' ? undefined : 0, 'icon');
    expect(view.save).toHaveBeenCalledWith(plugin === 'card' ? next : { ...data, features: [next] });
  });

  it('places a card background editor on its root while preserving the background image URL', () => {
    markup('<article class="card"><div class="card__background"></div></article>');
    const data = { ...geometry, image: '/background.png', title: 'Card' }; const view = install('card', () => data);
    expect(view.overlay.parentElement?.className).toBe('card'); expect(view.overlay.classList.contains('canvas-image-editor--background')).toBe(true);
    pan(view.overlay); expect(view.save).toHaveBeenCalledWith({ ...data, image_focus_x: 25 });
  });
});

describe('background image positioning', () => {
  it.each([['hero', 'hero', '--hero-bg-position'], ['footer', 'footer', '--footer-bg-position'], ['cta-section', 'cta-section', '--cta-bg-position']])('toggles and positions the %s background without altering its source', (plugin, className, property) => {
    markup(`<section class="${className}" style="background-position:50% 50%;background-size:cover"></section>`);
    const data = { background_type: 'image', background_image: '/background.png', background_focus_x: 50, background_focus_y: 50, title: 'Keep title' };
    const view = install(plugin, () => data); const button = container.querySelector<HTMLButtonElement>('[data-canvas-image-control="background"]')!;
    expect(view.overlay.style.display).toBe('none'); button.click(); expect(button.getAttribute('aria-pressed')).toBe('true'); expect(button.textContent).toBe('Done');
    pan(view.overlay); expect(view.save).toHaveBeenCalledWith({ ...data, background_focus_x: 25 });
    expect(container.querySelector<HTMLElement>(`.${className}`)!.style.getPropertyValue(property)).toBe('25% 50%');
    button.click(); expect(view.overlay.style.display).toBe('none'); expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('uses the rendered background position as the initial focus and ignores other pointers', () => {
    markup('<section class="hero" style="background-position:20% 30%;background-size:cover"></section>');
    const data = { background_type: 'image', background_image: '/background.png' };
    const view = install('hero', () => data); container.querySelector<HTMLButtonElement>('button')!.click();
    pointer(view.overlay, 'pointerdown', 0); pointer(window, 'pointermove', 60, 0, 99); pointer(window, 'pointerup', 60, 0, 99); expect(view.save).not.toHaveBeenCalled();
    pointer(window, 'pointermove', 60); pointer(window, 'pointercancel', 60);
    expect(view.save).toHaveBeenCalledWith({ ...data, background_focus_x: 10, background_focus_y: 30 });
  });

  it('cleans up active background gestures without saving and leaves ordinary content selectable', () => {
    markup('<section class="hero" style="background-position:50% 50%"></section>');
    const save = vi.fn(); const cleanup = installCanvasImageEditing(container, 'hero', () => ({ background_type: 'image', background_image: '/background.png' }), save);
    const overlay = container.querySelector<HTMLElement>('.canvas-image-editor')!; const button = container.querySelector<HTMLButtonElement>('button')!;
    const outsideClick = vi.fn(); container.addEventListener('click', outsideClick); button.click(); overlay.click(); expect(outsideClick).not.toHaveBeenCalled();
    pointer(overlay, 'pointerdown', 0); cleanup(); pointer(window, 'pointermove', 150); pointer(window, 'pointerup', 150);
    expect(save).not.toHaveBeenCalled(); expect(container.querySelector('.canvas-image-editor')).toBeNull(); expect(container.querySelector('button')).toBeNull();
  });
});
