type InterfaceText = (english: string, params?: Record<string, string | number>) => string;
const untranslated: InterfaceText = (english, params = {}) => english.replace(/\{(\w+)\}/g, (token, key: string) => String(params[key] ?? token));

type ImageGeometry = { image_scale: number; image_focus_x: number; image_focus_y: number };
type ImageDimensions = { width: number; height: number; naturalWidth: number; naturalHeight: number; fit?: 'contain' | 'cover' | 'auto' };
type Corner = 'nw' | 'ne' | 'sw' | 'se';

export const CANVAS_IMAGE_EDITOR_CSS = `
  .canvas-image-editor { position: absolute; inset: 0; z-index: 20;
    box-sizing: border-box; border: 2px solid #2563eb; cursor: move;
    touch-action: none; user-select: none; }
  .navbar__logo:has(.canvas-image-editor):hover { transform: none; }
  .canvas-image-editor--background { z-index: 1; }
  .card:has(.canvas-image-editor--background) > .card__background-overlay { pointer-events: none; }
  .card:has(.canvas-image-editor--background) > .card__background-overlay [data-card-element-key] { pointer-events: auto; }
  .canvas-image-editor__handle { position: absolute; width: min(13px, 25%); height: min(13px, 25%);
    box-sizing: border-box; border: 2px solid #2563eb; border-radius: 2px;
    background: white; cursor: nwse-resize; }
  .canvas-image-editor__handle--nw { top: 0; left: 0; }
  .canvas-image-editor__handle--ne { top: 0; right: 0; cursor: nesw-resize; }
  .canvas-image-editor__handle--sw { bottom: 0; left: 0; cursor: nesw-resize; }
  .canvas-image-editor__handle--se { bottom: 0; right: 0; }
`;

const clamp = (value: number, min: number, max: number) =>
  Math.max(min, Math.min(max, value));

export function imageGeometryAfterDrag(
  initial: ImageGeometry,
  dx: number,
  dy: number,
  dimensions: ImageDimensions,
  corner?: Corner
): ImageGeometry {
  const { width, height, naturalWidth, naturalHeight } = dimensions;
  if (Math.min(width, height, naturalWidth, naturalHeight) <= 0) return initial;
  if (!corner) {
    // object-position moves the full source through its available overflow.
    // Translating the img element would move an already clipped bitmap instead.
    const cover = dimensions.fit === 'auto' ? 1 : (dimensions.fit === 'contain' ? Math.min : Math.max)(width / naturalWidth, height / naturalHeight);
    const scale = initial.image_scale / 100;
    const overflowX = naturalWidth * cover * scale - width;
    const overflowY = naturalHeight * cover * scale - height;
    const focus = (value: number, delta: number, overflow: number) =>
      Math.abs(overflow) > 0.01 ? Math.round(clamp(value - delta / overflow * 100, 0, 100) * 100) / 100 : value;
    return {
      ...initial,
      image_focus_x: focus(initial.image_focus_x, dx, overflowX),
      image_focus_y: focus(initial.image_focus_y, dy, overflowY),
    };
  }
  const sx = corner.endsWith('e') ? 1 : -1;
  const sy = corner.startsWith('s') ? 1 : -1;
  const factor = 1 + (sx * dx / width + sy * dy / height) / 2;
  return {
    ...initial,
    image_scale: clamp(Math.round(initial.image_scale * factor), 100, 400),
  };
}

export function installCanvasImageEditing(
  container: HTMLElement,
  plugin: string,
  readData: () => Record<string, any>,
  save: (data: Record<string, any>) => void,
  select?: (index?: number, kind?: 'image' | 'icon') => void,
  activeImageIndex?: number,
  text: InterfaceText = untranslated
): () => void {
  const cleanups: Array<() => void> = [];
  const add = (
    root: HTMLElement | null, frame: HTMLElement | null, prefix: string,
    read = readData, write = save, index?: number, kind: 'image' | 'icon' = 'image'
  ) => {
    if (root && frame) cleanups.push(installImageTarget(root, frame, prefix, read, write,
      () => select?.(index, kind), plugin === 'card' && kind === 'image', text));
  };
  if (plugin === 'card') {
    add(container.querySelector('.card'), container.querySelector('.card__image-wrap, .card__background'), '--card-image-');
  } else if (plugin === 'image-block') {
    add(container.querySelector('.image-block'), container.querySelector('.image-block-wrapper'), '--img-');
  } else if (plugin === 'hero') {
    const frame = container.querySelector<HTMLElement>('.hero__image-wrap');
    add(frame, frame, '--hero-image-');
  } else if (plugin === 'cta-section') {
    add(container.querySelector('.cta-section__image'), container.querySelector('.cta-section__image-frame'), '--cta-image-');
  } else if (plugin === 'nav-bar' || plugin === 'footer') {
    const name = plugin === 'nav-bar' ? 'navbar' : 'footer';
    container.querySelectorAll<HTMLElement>(`.${name}__logo-image-frame`).forEach(frame => {
      add(frame.closest<HTMLElement>(`.${name}__logo`), frame, `--${name}-logo-image-`,
        () => ({
          image_scale: readData().logo_image_scale,
          image_focus_x: readData().logo_image_focus_x,
          image_focus_y: readData().logo_image_focus_y,
        }),
        geometry => save({ ...readData(),
          logo_image_scale: geometry.image_scale,
          logo_image_focus_x: geometry.image_focus_x,
          logo_image_focus_y: geometry.image_focus_y,
        }));
    });
  } else if (plugin === 'gallery') {
    container
      .querySelectorAll<HTMLElement>('[data-gallery-image-index] .gallery__image-frame')
      .forEach((frame) => {
        const owner = frame.closest<HTMLElement>('[data-gallery-image-index]');
        const index = Number(owner?.dataset.galleryImageIndex);
        if (!Number.isInteger(index) || !readData().images?.[index]) return;
        if (activeImageIndex !== undefined && index !== activeImageIndex) return;
        add(
          frame,
          frame,
          '--gallery-image-',
          () => readData().images?.[index] || {},
          (next) => {
            const data = readData();
            save({
              ...data,
              images: data.images.map((item: Record<string, any>, itemIndex: number) =>
                itemIndex === index ? next : item
              ),
            });
          },
          index
        );
      });
  } else if (plugin === 'feature-grid' || plugin === 'content-grid') {
    const feature = plugin === 'feature-grid';
    const collection = feature ? 'features' : 'items';
    const selector = feature ? '.feature-grid__item-image-wrap' : '.content-grid__image-wrap';
    container.querySelectorAll<HTMLElement>(selector).forEach(frame => {
      const owner = frame.closest<HTMLElement>(feature ? '.feature-grid__item[data-index]' : '[data-content-grid-image-index]');
      if (!owner) return;
      const index = Number(feature ? owner.dataset.index : owner.dataset.contentGridImageIndex);
      if (!Number.isInteger(index) || !readData()[collection]?.[index]) return;
      add(frame, frame, feature ? '--feature-image-' : '--cg-image-',
        () => readData()[collection]?.[index] || {},
        next => {
          const data = readData();
          save({ ...data, [collection]: data[collection].map((item: Record<string, any>, i: number) => i === index ? next : item) });
        }, index);
    });
  }
  if (plugin === 'card' || plugin === 'feature-grid') {
    const card = plugin === 'card';
    container.querySelectorAll<HTMLElement>(card ? '.card__icon-image-frame' : '.feature-grid__icon-image-frame').forEach(frame => {
      const index = card ? undefined : Number(frame.closest<HTMLElement>('.feature-grid__item[data-index]')?.dataset.index);
      if (!card && (!Number.isInteger(index) || !readData().features?.[index!])) return;
      const read = () => card ? readData() : readData().features[index!];
      add(frame, frame, card ? '--card-icon-image-' : '--feature-icon-image-',
        () => ({ image_scale: read().icon_image_scale, image_focus_x: read().icon_image_focus_x, image_focus_y: read().icon_image_focus_y }),
        geometry => {
          const next = { ...read(), icon_image_scale: geometry.image_scale,
            icon_image_focus_x: geometry.image_focus_x, icon_image_focus_y: geometry.image_focus_y };
          save(card ? next : { ...readData(), features: readData().features.map((item: Record<string, any>, i: number) => i === index ? next : item) });
        }, index, 'icon');
    });
  }
  if (['hero', 'cta-section', 'footer'].includes(plugin) && readData().background_type === 'image' && readData().background_image) {
    const root = container.querySelector<HTMLElement>(plugin === 'hero' ? '.hero' : plugin === 'footer' ? '.footer' : '.cta-section');
    if (root) cleanups.push(installBackgroundPositioning(root, plugin, readData, save, text));
  }
  return () => cleanups.forEach(cleanup => cleanup());
}

function installImageTarget(
  root: HTMLElement, frame: HTMLElement, prefix: string,
  readData: () => Record<string, any>, save: (data: Record<string, any>) => void,
  select: () => void, card: boolean, text: InterfaceText
): () => void {
  const image = frame.querySelector<HTMLImageElement>('img');
  const background = frame.classList.contains('card__background');
  if (!image && !(background && readData().image)) return () => {};
  const source = image || new Image();
  if (background) source.src = String(readData().image);
  if (image) image.draggable = false;
  frame.draggable = false;
  const preventNativeDrag = (event: DragEvent) => event.preventDefault();
  frame.addEventListener('dragstart', preventNativeDrag);

  const overlay = document.createElement('div');
  overlay.className = 'canvas-image-editor';
  if (background) overlay.classList.add('canvas-image-editor--background');
  overlay.setAttribute('aria-label', text("Drag image to reposition; drag a corner to resize"));
  overlay.title = text("Drag to reposition. Drag a corner to zoom first if the whole image is visible.");
  overlay.tabIndex = 0;
  for (const corner of ['nw', 'ne', 'sw', 'se'] as Corner[]) {
    const handle = document.createElement('span');
    handle.className = `canvas-image-editor__handle canvas-image-editor__handle--${corner}`;
    handle.dataset.corner = corner;
    handle.setAttribute('aria-label', text("Resize image from {corner} corner", { corner: text(corner) }));
    overlay.appendChild(handle);
  }
  (background ? root : frame).appendChild(overlay);

  const apply = (geometry: ImageGeometry) => {
    root.style.setProperty(`${prefix}scale`, String(geometry.image_scale / 100));
    root.style.setProperty(`${prefix}position-x`, `${geometry.image_focus_x}%`);
    root.style.setProperty(`${prefix}position-y`, `${geometry.image_focus_y}%`);
  };
  let active: { pointerId: number; x: number; y: number; dimensions: ImageDimensions; initial: ImageGeometry; current: ImageGeometry; corner?: Corner } | null = null;
  const start = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (!source.naturalWidth || !source.naturalHeight) return;
    select?.();
    const data = readData();
    const initial = {
      image_scale: clamp(Number(data.image_scale ?? 100), 100, 400),
      image_focus_x: clamp(Number(data.image_focus_x ?? 50), 0, 100),
      image_focus_y: clamp(Number(data.image_focus_y ?? 50), 0, 100),
    };
    const rect = (background ? root : frame).getBoundingClientRect();
    active = {
      pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      dimensions: {
        width: Math.max(rect.width, 1), height: Math.max(rect.height, 1),
        naturalWidth: source.naturalWidth, naturalHeight: source.naturalHeight,
        fit: (image && getComputedStyle(image).objectFit === 'contain')
          || (card && background && data.image_fit === 'contain')
          ? 'contain'
          : 'cover',
      },
      initial, current: initial,
      corner: (event.target as HTMLElement).dataset.corner as Corner | undefined,
    };
    if (event.isTrusted) overlay.setPointerCapture(event.pointerId);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };
  const move = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    active.current = imageGeometryAfterDrag(
      active.initial, event.clientX - active.x, event.clientY - active.y,
      active.dimensions, active.corner
    );
    apply(active.current);
  };
  const finish = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const { initial, current } = active;
    active = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    if (JSON.stringify(initial) !== JSON.stringify(current)) {
      const next: Record<string, any> = { ...readData(), ...current };
      // Retire offsets from the former translate-based editor.
      delete next.image_pan_x;
      delete next.image_pan_y;
      save(next);
    }
  };
  const stopClick = (event: MouseEvent) => { event.preventDefault(); event.stopPropagation(); };
  overlay.addEventListener('pointerdown', start);
  overlay.addEventListener('click', stopClick);
  return () => {
    overlay.removeEventListener('pointerdown', start);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    overlay.removeEventListener('click', stopClick);
    frame.removeEventListener('dragstart', preventNativeDrag);
    overlay.remove();
  };
}

function installBackgroundPositioning(
  root: HTMLElement, plugin: string, readData: () => Record<string, any>,
  save: (data: Record<string, any>) => void, text: InterfaceText
): () => void {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.canvasImageControl = 'background';
  button.textContent = text("Position background");
  button.style.cssText = 'position:absolute;top:4px;right:4px;z-index:30;background:white;color:#1e40af;border:1px solid #2563eb;border-radius:4px;padding:4px 8px;font:12px sans-serif;cursor:pointer';
  button.setAttribute('aria-pressed', 'false');
  const overlay = document.createElement('div');
  overlay.className = 'canvas-image-editor';
  overlay.style.display = 'none';
  overlay.title = text("Drag the background to reposition it, then choose Done.");
  const source = new Image();
  source.src = String(readData().background_image);
  root.append(overlay, button);
  const property = plugin === 'hero' ? '--hero-bg-position' : plugin === 'footer' ? '--footer-bg-position' : '--cta-bg-position';
  const setActive = (enabled: boolean) => {
    overlay.style.display = enabled ? '' : 'none';
    button.textContent = enabled ? text("Done") : text("Position background");
    button.setAttribute('aria-pressed', String(enabled));
  };
  button.onclick = event => {
    event.preventDefault(); event.stopPropagation();
    setActive(overlay.style.display === 'none');
  };
  button.onpointerdown = event => event.stopPropagation();
  overlay.onclick = event => event.stopPropagation();
  let active: { id: number; x: number; y: number; initial: ImageGeometry; current: ImageGeometry; dimensions: ImageDimensions } | null = null;
  const move = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.id) return;
    event.preventDefault(); event.stopPropagation();
    active.current = imageGeometryAfterDrag(active.initial, event.clientX - active.x, event.clientY - active.y, active.dimensions);
    root.style.setProperty(property, `${active.current.image_focus_x}% ${active.current.image_focus_y}%`);
  };
  const finish = (event: PointerEvent) => {
    if (!active || event.pointerId !== active.id) return;
    event.preventDefault(); event.stopPropagation();
    const { initial, current } = active;
    active = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    if (JSON.stringify(initial) !== JSON.stringify(current)) save({ ...readData(),
      background_focus_x: current.image_focus_x, background_focus_y: current.image_focus_y });
  };
  overlay.onpointerdown = event => {
    if (event.button !== 0 || !source.naturalWidth || !source.naturalHeight) return;
    event.preventDefault(); event.stopPropagation();
    const style = getComputedStyle(root);
    const position = style.backgroundPosition.split(' ').map(parseFloat);
    const data = readData();
    const initial = { image_scale: 100, image_focus_x: Number(data.background_focus_x ?? position[0] ?? 50),
      image_focus_y: Number(data.background_focus_y ?? position[1] ?? 50) };
    const rect = root.getBoundingClientRect();
    active = { id: event.pointerId, x: event.clientX, y: event.clientY, initial, current: initial,
      dimensions: { width: rect.width, height: rect.height, naturalWidth: source.naturalWidth, naturalHeight: source.naturalHeight,
        fit: style.backgroundSize === 'contain' ? 'contain' : style.backgroundSize === 'auto' ? 'auto' : 'cover' } };
    if (event.isTrusted) overlay.setPointerCapture(event.pointerId);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
  };
  return () => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    button.remove(); overlay.remove();
  };
}
