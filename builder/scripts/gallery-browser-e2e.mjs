import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const galleryDir = join(rootDir, 'plugins', 'gallery');
const renderer = join(galleryDir, 'target', 'debug', 'examples', 'render_fixture');

const run = (file, args, options = {}) => {
  const result = spawnSync(file, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) {
    throw result.error || new Error(result.stderr || `${file} exited with ${result.status}`);
  }
  return result.stdout;
};

run('cargo', [
  'build',
  '--quiet',
  '--manifest-path',
  join(galleryDir, 'Cargo.toml'),
  '--example',
  'render_fixture',
]);

const css = readFileSync(
  join(rootDir, 'themes', 'default', 'plugin_styles', 'gallery.css'),
  'utf8'
);
const svg = (color, width, height, label) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="${color}"/><text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" font-size="48" fill="white">${label}</text></svg>`
  )}`;
const images = {
  red: svg('#dc2626', 800, 600, 'Red'),
  green: svg('#16a34a', 640, 900, 'Green'),
  blue: svg('#2563eb', 1000, 500, 'Blue'),
  amber: svg('#d97706', 720, 720, 'Amber'),
};
const render = (data) => run(renderer, [JSON.stringify(data)]);

const grid = render({
  images: [
    { url: images.red, alt: 'Red image', caption: 'Red caption' },
    { url: images.green, alt: 'Green image', caption: 'Green caption' },
    { url: images.blue, alt: 'Blue image', caption: 'Blue caption' },
    { url: images.amber, alt: 'Amber image', caption: 'Amber caption' },
  ],
  layout: 'grid',
  columns_desktop: 4,
  columns_tablet: 3,
  columns_mobile: 2,
  gap: 12,
  aspect_ratio: 'landscape',
  lightbox: true,
  lightbox_captions: true,
});
const masonry = render({
  images: [
    { url: images.red, alt: 'Masonry red' },
    { url: images.green, alt: 'Masonry green' },
    { url: images.blue, alt: 'Masonry blue' },
    { url: images.amber, alt: 'Masonry amber' },
  ],
  layout: 'masonry',
  columns_desktop: 4,
  columns_tablet: 3,
  columns_mobile: 2,
  gap: 10,
  aspect_ratio: 'natural',
  lightbox: false,
});
const isolated = render({
  images: [
    { url: images.amber, alt: 'Isolated amber', caption: 'Isolated caption' },
    { url: images.blue, alt: 'Isolated blue', caption: 'Second isolated caption' },
  ],
  columns_desktop: 2,
  columns_tablet: 2,
  columns_mobile: 1,
  show_captions: false,
  lightbox: true,
  lightbox_captions: true,
});
const single = render({
  images: [{ url: images.green, alt: 'Only image', caption: 'Only caption' }],
  lightbox: true,
});

for (const output of [grid, isolated, single]) {
  assert.match(
    output,
    /<script data-consent-category="necessary">/,
    'Lightbox script must be classified as necessary'
  );
}
assert.doesNotMatch(masonry, /<script/, 'A gallery without a lightbox needs no script');

const harness = String.raw`
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const results = {};
  await wait(80);

  const galleries = [...document.querySelectorAll('[data-gallery]')];
  const grid = galleries[0];
  const masonry = galleries[1];
  const isolated = galleries[2];
  const single = galleries[3];
  const expectedColumns = innerWidth <= 600 ? 2 : innerWidth <= 900 ? 3 : 4;
  const gridItems = grid.querySelector('.gallery__items');
  const gridStyle = getComputedStyle(gridItems);
  const gridColumns = gridStyle.gridTemplateColumns.split(' ').filter(Boolean);
  const gridRects = [...grid.querySelectorAll('.gallery__item')].map(item => item.getBoundingClientRect());
  results.realRendererInitialized = galleries.length === 4 && grid.dataset.galleryReady === '';
  results.gridLayout = gridStyle.display === 'grid' && gridColumns.length === expectedColumns;
  results.gridGap = Math.abs(parseFloat(gridStyle.gap) - 12) < 0.1;
  results.gridItemsShareWidth = gridRects.every(rect => Math.abs(rect.width - gridRects[0].width) < 1);
  results.responsiveGridColumns = gridColumns.length === expectedColumns;

  const masonryItems = masonry.querySelector('.gallery__items');
  const masonryStyle = getComputedStyle(masonryItems);
  results.masonryLayout = masonryStyle.display === 'block' && Number(masonryStyle.columnCount) === expectedColumns;
  results.masonryGap = Math.abs(parseFloat(masonryStyle.columnGap) - 10) < 0.1;
  results.masonryKeepsNaturalHeights = new Set(
    [...masonry.querySelectorAll('.gallery__image-frame')].map(frame => Math.round(frame.getBoundingClientRect().height))
  ).size > 1;
  results.noPageOverflow = document.documentElement.scrollWidth <= innerWidth;

  const firstTrigger = grid.querySelectorAll('[data-gallery-open]')[0];
  const gridDialog = grid.querySelector('[data-gallery-dialog]');
  const gridImage = grid.querySelector('[data-gallery-lightbox-image]');
  const gridCaption = grid.querySelector('[data-gallery-lightbox-caption]');
  const gridStatus = grid.querySelector('[data-gallery-status]');
  firstTrigger.focus();
  firstTrigger.click();
  await wait(20);
  results.lightboxOpens = !gridDialog.hidden && document.documentElement.classList.contains('gallery-lightbox-open');
  results.closeReceivesFocus = document.activeElement === grid.querySelector('.gallery__lightbox-close');
  results.initialImageAndCaption = gridImage.alt === 'Red image' && gridCaption.textContent === 'Red caption' && gridStatus.textContent === 'Image 1 of 4';

  grid.querySelector('[data-gallery-next]').click();
  results.nextNavigation = gridImage.alt === 'Green image' && gridCaption.textContent === 'Green caption' && gridStatus.textContent === 'Image 2 of 4';
  gridDialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  results.keyboardNavigation = gridImage.alt === 'Blue image' && gridCaption.textContent === 'Blue caption' && gridStatus.textContent === 'Image 3 of 4';
  gridDialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  results.keyboardPrevious = gridImage.alt === 'Green image' && gridCaption.textContent === 'Green caption';

  const closeButton = grid.querySelector('.gallery__lightbox-close');
  const nextButton = grid.querySelector('[data-gallery-next]');
  closeButton.focus();
  closeButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', shiftKey: true, bubbles: true }));
  const wrapsBackward = document.activeElement === nextButton;
  nextButton.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
  results.focusTrapWraps = wrapsBackward && document.activeElement === closeButton;

  gridDialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  results.escapeClosesAndRestoresFocus = gridDialog.hidden && document.activeElement === firstTrigger && !document.documentElement.classList.contains('gallery-lightbox-open');

  const isolatedTrigger = isolated.querySelector('[data-gallery-open]');
  const isolatedDialog = isolated.querySelector('[data-gallery-dialog]');
  isolatedTrigger.click();
  await wait(20);
  results.galleryIsolation = gridDialog.hidden && !isolatedDialog.hidden && isolated.querySelector('[data-gallery-lightbox-image]').alt === 'Isolated amber';
  results.hiddenGridCaptionStillInLightbox = isolated.querySelectorAll('.gallery__caption').length === 0 && isolated.querySelector('[data-gallery-lightbox-caption]').textContent === 'Isolated caption';
  isolated.querySelector('[data-gallery-close]').click();

  const singleTrigger = single.querySelector('[data-gallery-open]');
  singleTrigger.click();
  await wait(20);
  const singleDialog = single.querySelector('[data-gallery-dialog]');
  results.singleImageNavigationHidden = single.querySelector('[data-gallery-prev]').hidden && single.querySelector('[data-gallery-next]').hidden;
  results.singleImageStatus = single.querySelector('[data-gallery-status]').textContent === 'Image 1 of 1';
  singleDialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  results.singleEscapeRestoresFocus = singleDialog.hidden && document.activeElement === singleTrigger;

  document.body.dataset.galleryResults = JSON.stringify(results);
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  :root { --theme-primary:#2563eb; --theme-surface-elevated:#f1f5f9; --theme-text-muted:#64748b; --theme-font-body:system-ui,sans-serif; }
  html,body { margin:0; max-width:100%; overflow-x:clip; }
  body { padding:24px; box-sizing:border-box; }
  body > section { margin-bottom:32px; }
  ${css}
</style></head><body>${grid}${masonry}${isolated}${single}<script type="module">${harness}</script></body></html>`;
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-gallery-e2e-'));
const fixture = join(temporaryDir, 'gallery.html');
writeFileSync(fixture, html);

let assertionCount = 3;
for (const width of [1280, 768, 480]) {
  const output = run('/usr/bin/google-chrome', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--window-size=${width},1000`,
    '--virtual-time-budget=1200',
    '--dump-dom',
    `file://${fixture}`,
  ], { maxBuffer: 12 * 1024 * 1024 });
  const match = output.match(/data-gallery-results="([^"]+)"/);
  assert.ok(match, `Browser harness did not complete at ${width}px`);
  const results = JSON.parse(
    match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&')
  );
  if (Object.values(results).some((passed) => passed !== true)) {
    console.error(width, results);
  }
  for (const [name, passed] of Object.entries(results)) {
    assert.equal(passed, true, `${name} at ${width}px`);
    assertionCount += 1;
  }
}

console.log(`Gallery browser acceptance passed (${assertionCount} assertions)`);
