import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const faqDir = join(rootDir, 'plugins', 'faq');
const renderer = join(faqDir, 'target', 'debug', 'examples', 'render_fixture');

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
  join(faqDir, 'Cargo.toml'),
  '--example',
  'render_fixture',
]);

const css = readFileSync(
  join(rootDir, 'themes', 'default', 'plugin_styles', 'faq.css'),
  'utf8'
);
const render = (data, blockId) => run(renderer, [JSON.stringify(data), JSON.stringify({ block_id: blockId })]);
const items = [
  { question: 'First question', answer: '<p>First answer with <a href="#answer-link">a link</a>.</p>', category: 'Shipping', initially_open: true },
  { question: 'Second question', answer: '<p>Second answer.</p>', category: 'Shipping', initially_open: true },
  { question: 'Third question', answer: '<p>Third answer.</p>' },
];
const single = render({ items, allow_multiple: false, icon_style: 'chevron', layout: 'centered' }, 'single-instance');
const multiple = render({ items, allow_multiple: true, icon_style: 'plus', icon_position: 'left' }, 'multiple-instance');
const selected = render({ items, allow_multiple: true, initial_state: 'selected', layout: 'two_column', heading: 'Shipping FAQ', section_label: 'Help', description: 'Answers for customers', show_categories: true, categories: [{ name: 'Shipping' }] }, 'selected-instance');
const fullWidth = render({ items, layout: 'full_width', container_width: 'full' }, 'full-width-instance');
const numbered = render({ items, layout: 'numbered' }, 'numbered-instance');
const iconOnly = render({ items, click_area: 'icon', animation_enabled: false }, 'icon-only-instance');
const defaultDesign = render({
  items: [
    { question: 'Default question', answer: '<p>Default answer</p>' },
    { question: 'Another question', answer: '<p>Another answer</p>' },
  ],
}, 'default-design');

for (const output of [single, multiple]) {
  assert.match(output, /<script data-consent-category="necessary">/, 'FAQ script must be classified as necessary');
}

const harness = String.raw`
  const results = {};
  await new Promise(resolve => setTimeout(resolve, 60));
  const faqs = [...document.querySelectorAll('[data-faq]')];
  const single = faqs[0];
  const multiple = faqs[1];
  const selected = faqs[2];
  const defaultDesign = faqs[6];
  const singleTriggers = [...single.querySelectorAll('[data-faq-trigger]')];
  const multipleTriggers = [...multiple.querySelectorAll('[data-faq-trigger]')];
  const expanded = trigger => trigger.getAttribute('aria-expanded') === 'true';
  const controlledPanel = trigger => document.getElementById(trigger.getAttribute('aria-controls'));

  const allIds = [...document.querySelectorAll('[id]')].map(element => element.id);
  results.instancesInitialize = faqs.length === 7 && faqs.every(faq => faq.dataset.faqReady === '');
  results.idsAreUnique = new Set(allIds).size === allIds.length;
  results.idReferencesResolve = [...singleTriggers, ...multipleTriggers].every(trigger => {
    const panel = controlledPanel(trigger);
    return panel && panel.getAttribute('aria-labelledby') === trigger.id;
  });
  results.initialAriaMatchesVisibility = [...singleTriggers, ...multipleTriggers].every(trigger => expanded(trigger) === !controlledPanel(trigger).hidden);
  results.singleAnswersClosedInitially = singleTriggers.every(trigger => !expanded(trigger) && controlledPanel(trigger).hidden);
  results.multipleAnswersClosedInitially = multipleTriggers.every(trigger => !expanded(trigger) && controlledPanel(trigger).hidden);
  const selectedTriggers = [...selected.querySelectorAll('[data-faq-trigger]')];
  results.selectedInitialState = expanded(selectedTriggers[0]) && expanded(selectedTriggers[1]) && !expanded(selectedTriggers[2]);
  results.layoutVariant = selected.classList.contains('faq--layout-two_column');
  results.centeredAndFullWidthLayouts = single.classList.contains('faq--layout-centered') && faqs[3].classList.contains('faq--layout-full_width') && faqs[3].classList.contains('faq--width-full');
  results.numberedLayout = faqs[4].classList.contains('faq--layout-numbered') && faqs[4].querySelector('.faq__number')?.textContent === '01';
  const iconOnlyTrigger = faqs[5].querySelector('[data-faq-trigger]');
  iconOnlyTrigger.querySelector('.faq__question-text').dispatchEvent(new MouseEvent('click', { bubbles:true, detail:1 }));
  results.iconOnlyClickArea = !expanded(iconOnlyTrigger);
  iconOnlyTrigger.querySelector('.faq__icon').dispatchEvent(new MouseEvent('click', { bubbles:true, detail:1 }));
  results.iconOnlyOpensFromIcon = expanded(iconOnlyTrigger) && faqs[5].dataset.faqAnimation === 'false';
  results.sectionContent = selected.querySelector('.faq__title')?.textContent === 'Shipping FAQ' && selected.querySelector('.faq__label')?.textContent === 'Help' && selected.querySelector('.faq__description')?.textContent === 'Answers for customers';
  results.categoryOrderingAndGrouping = selected.querySelector('.faq__category-title')?.textContent === 'Shipping' && selected.querySelector('.faq__category [data-faq-item-index="0"]') !== null;

  const defaultHeading = defaultDesign.querySelector('.faq__title');
  const defaultLabel = defaultDesign.querySelector('.faq__label');
  const defaultContent = defaultDesign.querySelector('.faq__content');
  const defaultItems = [...defaultDesign.querySelectorAll('.faq__item')];
  const defaultItem = defaultDesign.querySelector('.faq__item');
  const defaultTrigger = defaultDesign.querySelector('[data-faq-trigger]');
  const defaultIcon = defaultTrigger.querySelector('.faq__icon');
  results.defaultSectionCopyAndAlignment = defaultLabel?.textContent === 'FAQs' && defaultHeading?.textContent === 'Questions & Answers' && getComputedStyle(defaultHeading).textAlign === 'left';
  results.defaultColorsInheritPageTheme = getComputedStyle(defaultDesign).backgroundColor === 'rgb(255, 255, 255)' && getComputedStyle(defaultLabel).color === 'rgb(180, 35, 24)' && getComputedStyle(defaultHeading).color === 'rgb(23, 37, 84)' && getComputedStyle(defaultTrigger.querySelector('.faq__question-text')).color === 'rgb(23, 37, 84)' && getComputedStyle(defaultIcon).color === 'rgb(180, 35, 24)';
  results.defaultLayoutAndContainer = defaultDesign.classList.contains('faq--layout-full_width') && defaultDesign.classList.contains('faq--width-wide') && getComputedStyle(defaultContent).width !== '0px' && Number.parseFloat(getComputedStyle(defaultContent).width) <= 1120 && getComputedStyle(defaultDesign).backgroundColor === 'rgb(255, 255, 255)';
  results.defaultCardAppearance = defaultDesign.classList.contains('faq--item-bg-gray') && defaultDesign.classList.contains('faq--border-none') && getComputedStyle(defaultItem).backgroundColor === 'rgb(241, 245, 249)' && getComputedStyle(defaultItem).borderRadius === '12px' && getComputedStyle(defaultDesign.querySelector('.faq__items')).rowGap === (innerWidth > 720 ? '16px' : '12px');
  results.defaultLayoutIsSingleColumn = defaultItems.length === 2 && defaultItems[0].getBoundingClientRect().left === defaultItems[1].getBoundingClientRect().left && defaultItems[1].getBoundingClientRect().top >= defaultItems[0].getBoundingClientRect().bottom;
  results.defaultQuestionAndPlusIcon = getComputedStyle(defaultTrigger).fontWeight === '400' && getComputedStyle(defaultTrigger.querySelector('.faq__question-text')).textAlign === 'left' && defaultIcon.querySelector('.faq__icon-closed').textContent === '+' && defaultIcon.getAttribute('aria-hidden') === 'true' && defaultTrigger.getAttribute('aria-expanded') === 'false';
  results.defaultAnswersStartClosed = !expanded(defaultTrigger) && controlledPanel(defaultTrigger).hidden && defaultTrigger.querySelector('.faq__icon-open').textContent === '−';
  defaultTrigger.click();
  results.defaultAccordionOpensAnswer = expanded(defaultTrigger) && !controlledPanel(defaultTrigger).hidden && controlledPanel(defaultTrigger).textContent.includes('Default answer') && getComputedStyle(defaultTrigger.querySelector('.faq__icon-closed')).display === 'none' && getComputedStyle(defaultTrigger.querySelector('.faq__icon-open')).display !== 'none';

  singleTriggers[1].click();
  results.singleOpensOneAndClosesPeer = !expanded(singleTriggers[0]) && expanded(singleTriggers[1]);
  results.focusStaysOnActivatedTrigger = (() => { singleTriggers[1].focus(); singleTriggers[1].click(); return document.activeElement === singleTriggers[1] && !expanded(singleTriggers[1]); })();

  multipleTriggers[0].click();
  multipleTriggers[1].click();
  results.multipleTogglesIndependently = expanded(multipleTriggers[0]) && expanded(multipleTriggers[1]);
  results.instanceIsolation = !expanded(singleTriggers[0]) && !expanded(singleTriggers[1]);

  singleTriggers[0].focus();
  singleTriggers[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const arrowDown = document.activeElement === singleTriggers[1];
  singleTriggers[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
  const end = document.activeElement === singleTriggers[2];
  singleTriggers[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  const wraps = document.activeElement === singleTriggers[0];
  singleTriggers[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
  const arrowUpWraps = document.activeElement === singleTriggers[2];
  singleTriggers[2].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
  results.headerKeyboardNavigation = arrowDown && end && wraps && arrowUpWraps && document.activeElement === singleTriggers[0];
  results.navigationDoesNotToggle = !expanded(singleTriggers[0]) && !expanded(singleTriggers[1]);

  const plusClosed = multipleTriggers[0].querySelector('.faq__icon-closed');
  const plusOpen = multipleTriggers[0].querySelector('.faq__icon-open');
  results.iconIsDecorative = multipleTriggers[0].querySelector('.faq__icon').getAttribute('aria-hidden') === 'true';
  results.iconReflectsState = getComputedStyle(plusClosed).display === 'none' && getComputedStyle(plusOpen).display !== 'none';
  results.focusIsVisible = getComputedStyle(singleTriggers[0]).outlineStyle !== 'none';
  results.richAnswerLinkPresent = controlledPanel(singleTriggers[0]).querySelector('a')?.textContent === 'a link';
  results.noPageOverflow = document.documentElement.scrollWidth <= innerWidth;
  results.defaultMobileSpacing = innerWidth > 720 ? getComputedStyle(defaultDesign).paddingTop === '48px' && getComputedStyle(defaultDesign.querySelector('.faq__items')).rowGap === '16px' : getComputedStyle(defaultDesign).paddingTop === '36px' && getComputedStyle(defaultDesign.querySelector('.faq__items')).rowGap === '12px';
  results.responsiveTwoColumnRule = [...document.styleSheets].some(sheet => {
    try { return [...sheet.cssRules].some(rule => rule.cssText.includes('faq--layout-two_column') && rule.cssText.includes('max-width: 720px')); }
    catch { return false; }
  });

  document.body.dataset.faqResults = JSON.stringify(results);
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  :root { --theme-primary:#b42318; --theme-background:#fff; --theme-surface:#f1f5f9; --theme-surface-elevated:#fff; --theme-text:#172554; --theme-text-muted:#64748b; --theme-border:#cbd5e1; --theme-font-body:system-ui,sans-serif; }
  html,body { margin:0; max-width:100%; overflow-x:clip; }
  body { padding:24px; box-sizing:border-box; }
  body > section { margin-bottom:32px; }
  ${css}
</style></head><body>${single}${multiple}${selected}${fullWidth}${numbered}${iconOnly}${defaultDesign}<script type="module">${harness}</script></body></html>`;
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-faq-e2e-'));
const fixture = join(temporaryDir, 'faq.html');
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
  const match = output.match(/data-faq-results="([^"]+)"/);
  assert.ok(match, `Browser harness did not complete at ${width}px`);
  const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
  if (Object.values(results).some((passed) => passed !== true)) console.error(width, results);
  for (const [name, passed] of Object.entries(results)) {
    assert.equal(passed, true, `${name} at ${width}px`);
    assertionCount += 1;
  }
}

console.log(`FAQ browser acceptance passed (${assertionCount} assertions)`);
