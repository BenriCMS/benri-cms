import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const sliderDir = join(rootDir, 'plugins', 'slider');
const run = (file, args, options = {}) => {
  const result = spawnSync(file, args, { encoding: 'utf8', ...options });
  // Some restricted Linux environments deny pidfd cleanup after a child has
  // exited successfully. In that case Node reports EPERM alongside status 0.
  if (result.status !== 0) throw result.error || new Error(result.stderr);
  return result.stdout;
};
const css = [
  'themes/default/plugin_styles/image-block.css',
  'themes/default/plugin_styles/slider.css',
].map((path) => readFileSync(join(rootDir, path), 'utf8')).join('\n');
const imageUrl = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='800' height='600'%3E%3Crect width='100%25' height='100%25' fill='%2394a3b8'/%3E%3C/svg%3E";
const image = `<figure class="image-block" style="--img-size:60%;--img-radius:31px"><div class="image-block-wrapper"><img alt="Mountain" src="${imageUrl}"></div><figcaption class="image-block-caption">${'Long accessible caption. '.repeat(40)}</figcaption></figure>`;
const previewBlock = (id, plugin, html) => `<div data-block-id="${id}" data-plugin="${plugin}">${html}</div>`;
const data = JSON.stringify({
  preset: 'custom',
  height: 320,
  padding_horizontal: '2xl',
  slides_visible: 3,
  gap: 'none',
  border_radius: 24,
  show_arrows: true,
  arrow_icon_size: 32,
  show_dots: true,
  autoplay: true,
  autoplay_interval: 2,
  loop: false,
  pause_on_hover: true,
  _cell_html: [
    previewBlock('image', 'image-block', image),
    previewBlock('two', 'card', '<button type="button">Two</button>'),
    previewBlock('three', 'card', '<button type="button">Three</button>'),
    previewBlock('four', 'card', '<button type="button">Four</button>'),
  ],
});
const fixtureRenderer = join(sliderDir, 'target/debug/examples/render_fixture');
const rendered = run(fixtureRenderer, [data]);
const singleSlide = run(fixtureRenderer, [JSON.stringify({
  preset: 'classic', height: 320, seamless: true,
  _cell_html: [`<div class="image-block image-block--center" style="--img-size:60%;--img-radius:31px"><div class="image-block-wrapper"><img alt="Single" src="${imageUrl}"></div></div>`],
})]);
const besideSlides = run(fixtureRenderer, [JSON.stringify({
  ...JSON.parse(data), arrow_position: 'beside', autoplay: false, loop: true,
})]);

const harness = String.raw`
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const results = {};
  const slider = document.querySelector('[data-slider]');
  const dots = [...slider.querySelectorAll('[data-slider-dot]')];
  const current = () => dots.findIndex(dot => dot.getAttribute('aria-current') === 'true');
  const surface = slider.querySelector('.slider__surface');
  const caption = slider.querySelector('.image-block-caption');
  const viewport = slider.querySelector('.slider__viewport');
  const slides = [...slider.querySelectorAll('[data-slider-slide]')];
  const previousArrow = slider.querySelector('[data-slider-prev]');
  const nextArrow = slider.querySelector('[data-slider-next]');
  const imageFrame = slider.querySelector('.image-block');
  const previousRect = previousArrow.getBoundingClientRect();
  const imageRect = imageFrame.getBoundingClientRect();
  const viewportRect = viewport.getBoundingClientRect();
  results.overArrowIsOnImage = previousRect.left >= imageRect.left + 1 && previousRect.right <= imageRect.right - 1;
  results.overNextArrowIsOnSlides = nextArrow.getBoundingClientRect().right <= viewportRect.right - 1;
  results.iconSizeIsIndependentOfButton = getComputedStyle(previousArrow.querySelector('svg')).width === '32px' && getComputedStyle(previousArrow).width === '48px';
  const besideSlider = document.querySelectorAll('[data-slider]')[2];
  const besideViewport = besideSlider.querySelector('.slider__viewport').getBoundingClientRect();
  results.besideArrowsUseGutters = besideSlider.querySelector('[data-slider-prev]').getBoundingClientRect().right < besideViewport.left && besideSlider.querySelector('[data-slider-next]').getBoundingClientRect().left > besideViewport.right;
  // Simulate a stale renderer that lets intrinsic content size the flex item.
  // Theme CSS keyed by data-visible-slides must remain authoritative.
  slides.forEach(slide => {
    slide.style.flex = '0 1 auto';
    slide.style.width = 'auto';
    slide.style.minWidth = '0';
    slide.style.maxWidth = 'none';
  });
  await wait(50);
  slider.dataset.interval = '40';
  slider.dispatchEvent(new MouseEvent('mouseenter'));
  window.__reducedMotion = true;
  const besideDots = [...besideSlider.querySelectorAll('[data-slider-dot]')];
  besideSlider.querySelector('[data-slider-next]').click();
  besideSlider.querySelector('[data-slider-next]').click();
  results.loopWrapsOnlyFilledViews = besideDots.length === 2 && besideDots[0].getAttribute('aria-current') === 'true';
  const initialPageScroll = window.scrollY;

  slider.querySelector('[data-slider-next]').click();
  await wait(30);
  results.arrowMovesOne = current() === 1;
  results.sliderNavigationKeepsPagePosition = window.scrollY === initialPageScroll;
  slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  await wait(30);
  results.keyboardStopsAtLastFilledView = current() === 1;
  results.dotsOnlyRepresentFilledViews = dots.length === 2;
  results.lastDotAndDisabledArrow = current() === 1 && slider.querySelector('[data-slider-next]').disabled;
  results.lastViewHasNoEmptySlides = Math.abs(slides[1].getBoundingClientRect().left - viewport.getBoundingClientRect().left) < 2 && Math.abs(slides[3].getBoundingClientRect().right - viewport.getBoundingClientRect().right) < 2;

  dots[0].click();
  window.__reducedMotion = false;
  const pausedAt = current();
  await wait(100);
  results.pauseOnHover = current() === pausedAt;
  slider.dispatchEvent(new MouseEvent('mouseleave'));
  await wait(100);
  results.autoplayRestarts = current() > pausedAt;

  window.__reducedMotion = true;
  dots[0].click();
  slider.dispatchEvent(new MouseEvent('mouseleave'));
  await wait(100);
  results.reducedMotionStopsAutoplay = current() === 0;

  const nestedButton = slider.querySelector('button:not([data-slider-prev]):not([data-slider-next]):not([data-slider-dot])');
  nestedButton?.focus();
  results.focusRingVisible = getComputedStyle(nestedButton.closest('.slider__surface')).outlineStyle === 'solid';
  results.captionScrolls = caption.scrollHeight >= caption.clientHeight && getComputedStyle(caption).overflowY === 'auto';
  results.captionContained = caption.getBoundingClientRect().bottom <= surface.getBoundingClientRect().bottom + 1;
  const image = slider.querySelector('.image-block img');
  const imageFrameStyle = getComputedStyle(slider.querySelector('.image-block'));
  results.imageCoverAndCorners = getComputedStyle(image).objectFit === 'cover' && imageFrameStyle.overflow === 'hidden' && imageFrameStyle.borderBottomLeftRadius !== '0px' && imageFrameStyle.borderBottomRightRadius !== '0px';
  const single = document.querySelectorAll('[data-slider]')[1];
  const singleSurface = single.querySelector('.slider__surface');
  const singleFrame = single.querySelector('.image-block');
  const singleWrapper = single.querySelector('.image-block-wrapper');
  const singleImage = single.querySelector('img');
  results.singleImageFullWidth = Math.abs(singleFrame.getBoundingClientRect().width - singleSurface.clientWidth) < 2;
  results.singleImageAllCorners = ['borderTopLeftRadius','borderTopRightRadius','borderBottomLeftRadius','borderBottomRightRadius'].every(property => getComputedStyle(singleFrame)[property] === '31px') && getComputedStyle(singleWrapper).overflow === 'hidden';
  results.singleImageContained = singleImage.getBoundingClientRect().left >= singleWrapper.getBoundingClientRect().left - 1 && singleImage.getBoundingClientRect().right <= singleWrapper.getBoundingClientRect().right + 1 && singleImage.getBoundingClientRect().bottom <= singleWrapper.getBoundingClientRect().bottom + 1;

  const gap = parseFloat(getComputedStyle(slider.querySelector('.slider__track')).columnGap);
  const visibleCount = Number(slider.dataset.visibleSlides);
  const slideWidths = slides.map(slide => slide.getBoundingClientRect().width);
  results.allSlidesEqualWidth = slideWidths.every(width => Math.abs(width - slideWidths[0]) < 1);
  results.slideContentsFillSurface = slides.every(slide => {
    const surface = slide.querySelector('.slider__surface');
    const content = surface?.firstElementChild;
    return surface && content &&
      Math.abs(content.getBoundingClientRect().width - surface.clientWidth) < 2 &&
      Math.abs(content.getBoundingClientRect().height - surface.clientHeight) < 2;
  });
  const sizingDelta = Math.abs((slides[0].getBoundingClientRect().width * visibleCount + gap * (visibleCount - 1)) - viewport.clientWidth);
  results.responsiveSizing = sizingDelta < 2;
  results.noPageOverflow = document.documentElement.scrollWidth <= window.innerWidth;

  slider.removeAttribute('data-ready');
  results.noJsFallback = getComputedStyle(slider.querySelector('.slider__controls')).display === 'none' && surface.getBoundingClientRect().height > 0;
  document.body.dataset.sliderResults = JSON.stringify(results);
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;max-width:100%;overflow-x:clip}${css}</style><script>window.__reducedMotion=false;window.matchMedia=(query)=>({matches:query.includes('prefers-reduced-motion')&&window.__reducedMotion,media:query,addEventListener(){},removeEventListener(){}})</script></head><body><div style="height:1200px" aria-hidden="true"></div>${rendered}${singleSlide}${besideSlides}<script type="module">${harness}</script></body></html>`;
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-slider-e2e-'));
const fixture = join(temporaryDir, 'slider.html');
writeFileSync(fixture, html);
let assertionCount = 0;
for (const width of [1280, 768, 480]) {
  const output = run('/usr/bin/google-chrome', [
    '--headless=new', '--no-sandbox', '--disable-gpu', `--window-size=${width},900`,
    '--virtual-time-budget=1500', '--dump-dom', `file://${fixture}`,
  ], { maxBuffer: 10 * 1024 * 1024 });
  const match = output.match(/data-slider-results="([^"]+)"/);
  assert.ok(match, `Browser harness did not complete at ${width}px`);
  const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
  if (Object.values(results).some((passed) => passed !== true)) console.error(width, results);
  for (const [name, passed] of Object.entries(results)) {
    assert.equal(passed, true, `${name} at ${width}px`);
    assertionCount += 1;
  }
}
console.log(`Slider browser acceptance passed (${assertionCount} assertions)`);
