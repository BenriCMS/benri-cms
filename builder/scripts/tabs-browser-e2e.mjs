import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const tabsDir = join(rootDir, 'plugins', 'tabs');
const renderer = join(tabsDir, 'target', 'debug', 'examples', 'render_fixture');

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
  join(tabsDir, 'Cargo.toml'),
  '--example',
  'render_fixture',
]);

const css = readFileSync(
  join(rootDir, 'themes', 'default', 'plugin_styles', 'tabs.css'),
  'utf8'
);
const render = (data, blockId) =>
  run(renderer, [JSON.stringify(data), JSON.stringify({ block_id: blockId })]);
const items = [
  { label: 'Overview', content: '<p>Overview with <a href="#details">a link</a>.</p>', media_type: 'image', image_url: 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2216%22%20height%3D%229%22%3E%3Crect%20width%3D%2216%22%20height%3D%229%22%20fill%3D%22blue%22%2F%3E%3C%2Fsvg%3E', image_alt: 'Example image' },
  { label: 'Details', content: '<p>Detailed content.</p>', media_type: 'video', video_url: '/media/example.mp4', video_title: 'Example video', media_position: 'below' },
  { label: 'Support', content: '<p>Support content.</p>' },
];
const horizontal = render(
  { items, default_tab: 1, orientation: 'horizontal', style: 'underline', tab_width: 'auto', tab_alignment: 'center', tab_padding_x: 20, tab_padding_y: 10, content_border: false, content_background: false },
  'horizontal-instance'
);
const vertical = render(
  { items, default_tab: 0, orientation: 'vertical', style: 'pills' },
  'vertical-instance'
);
const equalWidth = render(
  { items: items.slice(0, 2), orientation: 'horizontal', style: 'underline' },
  'equal-width-instance'
);

for (const output of [horizontal, vertical]) {
  assert.match(output, /<script data-consent-category="necessary">/);
}

const harness = String.raw`
  const results = {};
  await new Promise(resolve => setTimeout(resolve, 80));
  const roots = [...document.querySelectorAll('[data-tabs]')];
  const horizontal = roots[0];
  const vertical = roots[1];
  const equalWidth = roots[2];
  const tabs = root => [...root.querySelectorAll('[data-tab-trigger]')];
  const accordions = root => [...root.querySelectorAll('[data-tabs-accordion-trigger]')];
  const panels = root => [...root.querySelectorAll('[data-tab-panel]')];
  const selected = root => tabs(root).findIndex(tab => tab.getAttribute('aria-selected') === 'true');
  const visiblePanels = root => panels(root).filter(panel => !panel.hidden);
  const isMobile = innerWidth <= 720;

  const allIds = [...document.querySelectorAll('[id]')].map(element => element.id);
  results.instancesInitialize = roots.length === 3 && roots.every(root => root.dataset.tabsReady === '');
  results.idsAreUnique = new Set(allIds).size === allIds.length;
  results.referencesResolve = roots.every(root => tabs(root).every((tab, index) => {
    const panel = root.querySelector('#' + CSS.escape(tab.getAttribute('aria-controls')));
    return panel === panels(root)[index];
  }));
  results.defaultSelection = selected(horizontal) === 1 && visiblePanels(horizontal).length === 1;
  results.richContentIsPresent = panels(horizontal)[0].querySelector('a')?.textContent === 'a link';
  results.orientationClasses = horizontal.classList.contains('tabs--horizontal') && vertical.classList.contains('tabs--vertical');
  results.visualOptions = horizontal.classList.contains('tabs--width-auto') && horizontal.classList.contains('tabs--align-center') && equalWidth.classList.contains('tabs--width-equal') && !horizontal.classList.contains('tabs--content-border') && !horizontal.classList.contains('tabs--content-background') && horizontal.style.getPropertyValue('--tabs-tab-padding-x') === '20px' && horizontal.style.getPropertyValue('--tabs-tab-padding-y') === '10px';
  results.mediaRenders = Boolean(panels(horizontal)[0].querySelector('img')?.alt === 'Example image' && panels(horizontal)[1].querySelector('video')?.title === 'Example video' && panels(horizontal)[1].querySelector('.tabs__panel-inner')?.lastElementChild?.matches('[data-tabs-media]'));
  results.imageLoads = panels(horizontal)[0].querySelector('img')?.complete === true && panels(horizontal)[0].querySelector('img')?.naturalWidth === 16;

  if (!isMobile) {
    const tabStyle = getComputedStyle(tabs(horizontal)[0]);
    const panelStyle = getComputedStyle(panels(horizontal)[0]);
    const equalTabs = tabs(equalWidth);
    const equalList = equalWidth.querySelector('[data-tabs-list]');
    const equalListRect = equalList.getBoundingClientRect();
    const equalListContentRight = equalListRect.left + equalList.clientWidth;
    const firstEqualRect = equalTabs[0].getBoundingClientRect();
    const lastEqualRect = equalTabs[equalTabs.length - 1].getBoundingClientRect();
    results.computedVisualOptions = getComputedStyle(horizontal.querySelector('[data-tabs-list]')).justifyContent.includes('center') && tabStyle.paddingLeft === '20px' && tabStyle.paddingTop === '10px' && panelStyle.borderTopWidth === '0px' && panelStyle.backgroundColor === 'rgba(0, 0, 0, 0)';
    results.equalWidthTabs = equalTabs.length === 2 && Math.abs(firstEqualRect.width - lastEqualRect.width) < 1 && Math.abs(firstEqualRect.left - equalListRect.left) < 1 && Math.abs(lastEqualRect.right - equalListContentRight) < 1;
    results.desktopMode = !horizontal.querySelector('[data-tabs-list]').hidden && accordions(horizontal).every(button => button.hidden);
    tabs(horizontal)[2].click();
    results.clickActivatesTab = selected(horizontal) === 2 && visiblePanels(horizontal)[0] === panels(horizontal)[2];
    tabs(horizontal)[2].focus();
    tabs(horizontal)[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    const horizontalWraps = selected(horizontal) === 0 && document.activeElement === tabs(horizontal)[0];
    tabs(horizontal)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    results.horizontalKeyboard = horizontalWraps && selected(horizontal) === 2 && document.activeElement === tabs(horizontal)[2];
    tabs(vertical)[0].focus();
    tabs(vertical)[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const downWorks = selected(vertical) === 1 && document.activeElement === tabs(vertical)[1];
    tabs(vertical)[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    results.verticalKeyboard = downWorks && selected(vertical) === 0 && document.activeElement === tabs(vertical)[0];
    results.instanceIsolation = selected(horizontal) === 2 && selected(vertical) === 0;
    results.desktopPanelSemantics = panels(horizontal).every((panel, index) => panel.getAttribute('role') === 'tabpanel' && panel.getAttribute('aria-labelledby') === tabs(horizontal)[index].id);
    results.focusIsVisible = [...document.styleSheets].some(sheet => {
      try {
        return [...sheet.cssRules].some(rule =>
          rule.cssText.includes('.tabs__tab:focus-visible') &&
          rule.cssText.includes('outline: 3px')
        );
      } catch {
        return false;
      }
    });
  } else {
    results.mobileMode = horizontal.querySelector('[data-tabs-list]').hidden && accordions(horizontal).every(button => !button.hidden);
    results.mobilePanelSemantics = panels(horizontal).every((panel, index) => !panel.hasAttribute('role') && panel.getAttribute('aria-labelledby') === accordions(horizontal)[index].id);
    accordions(horizontal)[2].click();
    results.accordionActivatesOne = accordions(horizontal)[2].getAttribute('aria-expanded') === 'true' && visiblePanels(horizontal).length === 1 && visiblePanels(horizontal)[0] === panels(horizontal)[2];
    accordions(horizontal)[2].click();
    results.accordionCanCollapse = accordions(horizontal).every(button => button.getAttribute('aria-expanded') === 'false') && visiblePanels(horizontal).length === 0;
    accordions(vertical)[1].click();
    results.mobileInstanceIsolation = selected(horizontal) === 2 && selected(vertical) === 1;
    results.mobileControlsMeetTouchTarget = accordions(horizontal).every(button => button.getBoundingClientRect().height >= 44);
  }
  results.noPageOverflow = document.documentElement.scrollWidth <= innerWidth;
  document.body.dataset.tabsResults = JSON.stringify(results);
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  :root { --theme-primary:#2563eb; --theme-background:#fff; --theme-surface:#f1f5f9; --theme-surface-elevated:#fff; --theme-text:#172554; --theme-text-muted:#64748b; --theme-border:#cbd5e1; --theme-font-body:system-ui,sans-serif; }
  html,body { margin:0; max-width:100%; overflow-x:clip; }
  body { padding:24px; box-sizing:border-box; }
  body > section { margin-bottom:32px; }
  ${css}
</style></head><body>${horizontal}${vertical}${equalWidth}<script type="module">${harness}</script></body></html>`;
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-tabs-e2e-'));
const fixture = join(temporaryDir, 'tabs.html');
writeFileSync(fixture, html);

let assertionCount = 2;
for (const width of [1280, 768, 480]) {
  const output = run('/usr/bin/google-chrome', [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--window-size=${width},900`,
    '--virtual-time-budget=1000',
    '--dump-dom',
    `file://${fixture}`,
  ], { maxBuffer: 12 * 1024 * 1024 });
  const match = output.match(/data-tabs-results="([^"]+)"/);
  assert.ok(match, `Browser harness did not complete at ${width}px`);
  const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
  if (Object.values(results).some((passed) => passed !== true)) console.error(width, results);
  for (const [name, passed] of Object.entries(results)) {
    assert.equal(passed, true, `${name} at ${width}px`);
    assertionCount += 1;
  }
}

console.log(`Tabs browser acceptance passed (${assertionCount} assertions)`);
