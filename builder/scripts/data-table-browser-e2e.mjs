import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const pluginDir = join(rootDir, 'plugins', 'data-table');
const renderer = join(pluginDir, 'target', 'debug', 'examples', 'render_fixture');

const run = (file, args, options = {}) => {
  const result = spawnSync(file, args, { encoding: 'utf8', ...options });
  if (result.status !== 0) throw result.error || new Error(result.stderr || `${file} exited with ${result.status}`);
  return result.stdout;
};

run('cargo', ['build', '--quiet', '--manifest-path', join(pluginDir, 'Cargo.toml'), '--example', 'render_fixture']);
const css = readFileSync(join(rootDir, 'themes', 'default', 'plugin_styles', 'data-table.css'), 'utf8');
let renderId = 0;
const render = (data) => run(renderer, [JSON.stringify(data), JSON.stringify({ block_id: `fixture-${++renderId}` })]);

const plans = [
  { name: 'Starter', price: 'Free', price_condition: 'Forever', description: 'For getting started.', cta_label: 'Get started', cta_url: '/starter' },
  { name: 'Pro', price: '$29', price_condition: 'per month, billed monthly', description: 'For growing teams.', highlighted: true, highlight_label: 'Recommended', cta_label: 'Choose Pro', cta_url: '/pro' },
  { name: 'Business', price: '$79', price_condition: 'per month, billed annually', description: 'For established teams.', cta_label: 'Contact sales', cta_url: '/business' },
];
const features = [
  { label: 'Projects', group: 'Usage', values: [{ type: 'number', value: '3' }, { type: 'number', value: '20' }, { type: 'text', value: 'Unlimited' }] },
  { label: 'Storage', group: 'Usage', values: [{ type: 'price', value: '5 GB', condition: 'included' }, { type: 'price', value: '100 GB' }, { type: 'price', value: '1 TB' }] },
  { label: 'Team members', group: 'Usage', values: [{ type: 'number', value: '1' }, { type: 'number', value: '10' }, { type: 'text', value: 'Unlimited' }] },
  { label: 'Custom domains', group: 'Publishing', values: [{ type: 'boolean', included: false }, { type: 'boolean', included: true }, { type: 'boolean', included: true }] },
  { label: 'Email support', group: 'Support', values: [{ type: 'empty' }, { type: 'boolean', included: true, tooltip: 'Replies within one business day.' }, { type: 'boolean', included: true }] },
  { label: 'Priority onboarding', group: 'Support', values: [{ type: 'empty' }, { type: 'empty' }, { type: 'icon', icon: 'star', accessible_label: 'Includes priority onboarding' }] },
  { label: 'Analytics', group: 'Insights', values: [{ type: 'text', value: 'Basic' }, { type: 'text', value: 'Advanced' }, { type: 'text', value: 'Advanced' }] },
  { label: 'Export reports', group: 'Insights', values: [{ type: 'link', value: 'CSV export', url: '/docs/export' }, { type: 'boolean', included: true }, { type: 'boolean', included: true }] },
  { label: 'API access', group: 'Developer tools', values: [{ type: 'boolean', included: false }, { type: 'boolean', included: true }, { type: 'boolean', included: true }] },
  { label: 'Setup assistance', group: 'Support', values: [{ type: 'text', value: 'Self guided' }, { type: 'text', value: 'Guided' }, { type: 'text', value: 'Dedicated specialist' }] },
];
const primary = render({ title: 'Compare plans', subtitle: 'Find the right fit.', row_heading: 'Features', plans, features, footnotes: 'Prices exclude applicable taxes.', desktop_layout: 'table', tablet_layout: 'cards', mobile_layout: 'cards', sticky_header: true });
const scroll = render({ title: 'Scrollable comparison', plans, features, desktop_layout: 'table', tablet_layout: 'scroll', mobile_layout: 'scroll' });
const differences = render({ title: 'Differences only', plans: plans.slice(0, 2), show_differences_only: true, features: [
  { label: 'Same feature', values: [{ type: 'text', value: 'Included' }, { type: 'text', value: 'Included' }] },
  { label: 'Different feature', values: [{ type: 'text', value: 'Basic' }, { type: 'text', value: 'Advanced' }] },
] });
const generic = render({ title: 'Compare these cameras', row_heading: 'Camera specifications', plans: [
  { name: 'Northstar X', primary_value_label: 'Sensor', primary_value: 'Full frame', primary_value_note: '24 MP' },
  { name: 'Pocket 4', primary_value_label: 'Weight', primary_value: '340 g', primary_value_note: 'with battery' },
], features: [
  { label: 'Weather sealing', group: 'Build', values: [{ type: 'text', value: 'Yes' }, { type: 'text', value: 'No' }] },
  { label: 'Battery life', group: 'Power', values: [{ type: 'number', value: '800' }, { type: 'number', value: '1200' }] },
] });
const styled = render({ title: 'Styled comparison', row_heading: 'Specifications', plans: [
  { name: 'Choice', primary_value_label: 'From', primary_value: '$10', primary_value_note: 'once', description: 'A description', highlighted: true, highlight_label: 'Top pick', heading_elements: ['description', 'badge', 'value', 'name', 'value_label', 'value_note'] },
], heading_styles: {
  table_column_heading: { font_family: 'heading' },
  table_group: { font_family: 'mono' },
  table_row_label: { font_family: 'Georgia, serif' },
  table_value: { font_family: 'body' },
}, features: [{ label: 'Weight', group: 'Build', values: [{ type: 'text', value: 'Light' }] }] });

const hosting = ['en', 'pl'].map(language => {
  const template = JSON.parse(readFileSync(join(rootDir, 'themes', 'benri', 'templates', `home-${language}.json`), 'utf8'));
  const block = template.layout.root.children.find(block => block.id === 'hosting');
  assert.equal(block.plugin, 'data-table');
  assert.equal(block.data.plans.length, 2);
  assert.deepEqual(block.data.features, []);
  return render(block.data);
});
const hostingCss = readFileSync(join(rootDir, 'themes', 'benri', 'assets', 'css', 'site.css'), 'utf8');

const harness = String.raw`
  const results = {};
  const sections = [...document.querySelectorAll('.plan-comparison')];
  const primary = sections[0], scroll = sections[1], differences = sections[2], generic = sections[3], styled = sections[4];
  const table = primary.querySelector('table');
  const headers = [...table.querySelectorAll('thead th[scope="col"]')];
  const featureRows = [...table.querySelectorAll('tbody tr.plan-comparison__feature-row')];
  const cardList = primary.querySelector('.plan-comparison__cards');
  results.rendersAllScenarios = sections.length === 7;
  results.semanticHeaders = headers.length === 4 && headers[0].textContent.includes('Features') && featureRows.every(row => row.querySelector('th[scope="row"]'));
  results.captionAndHeading = Boolean(table.querySelector('caption')?.textContent.includes('Compare plans') && primary.getAttribute('aria-labelledby') === primary.querySelector('h2')?.id);
  results.instanceIdsAreUnique = new Set([...document.querySelectorAll('.plan-comparison h2[id]')].map(element => element.id)).size === sections.length;
  results.planInformationAtTop = headers[2].textContent.includes('Pro') && headers[2].textContent.includes('$29') && headers[2].textContent.includes('per month, billed monthly') && headers[2].textContent.includes('For growing teams.') && headers[2].querySelector('a[href="/pro"]')?.textContent === 'Choose Pro';
  results.recommendedPlanDistinct = headers[2].classList.contains('plan-comparison__plan--highlighted') && headers[2].querySelector('.plan-comparison__badge')?.textContent === 'Recommended';
  results.featureGroups = [...table.querySelectorAll('.plan-comparison__group-row')].map(row => row.textContent.trim()).join('|').includes('Usage') && [...table.querySelectorAll('.plan-comparison__group-row')].some(row => row.textContent.includes('Support'));
  results.booleanHasAccessibleText = table.querySelector('[aria-label="Not included"]')?.textContent.includes('Not included') && table.querySelector('[aria-label="Included"]')?.textContent.includes('Included');
  results.iconHasAccessibleText = table.querySelector('.plan-comparison__icon-value')?.textContent.includes('Includes priority onboarding');
  results.emptyHasFallback = table.querySelector('[data-feature="4"][data-plan="0"]')?.textContent.includes('Not available');
  results.priceConditionVisible = headers[3].textContent.includes('per month, billed annually');
  results.longComparison = featureRows.length === 10 && table.querySelectorAll('tbody').length >= 4;
  results.stickyHeaderEnabled = primary.classList.contains('plan-comparison--sticky') && getComputedStyle(table.querySelector('thead th')).position === 'sticky';
  const tooltipHost = innerWidth < 1024 ? cardList : table;
  const tooltip = tooltipHost.querySelector('.plan-comparison__tooltip');
  const tooltipTrigger = tooltip?.querySelector('summary');
  tooltipTrigger?.click();
  results.tooltipOpensByPointer = tooltip?.open === true && tooltip.querySelector('div')?.textContent.includes('Replies within one business day.');
  tooltip.open = false;
  tooltipTrigger?.focus();
  tooltipTrigger?.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
  tooltipTrigger?.click();
  results.tooltipIsKeyboardReachable = document.activeElement === tooltipTrigger && tooltipTrigger?.tabIndex === 0;
  results.planCtasReachable = [...table.querySelectorAll('.plan-comparison__cta')].length === 3 && Boolean(table.querySelector('.plan-comparison__cta')?.getAttribute('href'));
  results.differencesFilter = differences.querySelector('table').textContent.includes('Different feature') && !differences.querySelector('table').textContent.includes('Same feature');
  const genericTable = generic.querySelector('table');
  results.arbitraryComparisonLabels = generic.querySelector('h2')?.textContent === 'Compare these cameras' && genericTable.querySelector('thead th')?.textContent === 'Camera specifications' && genericTable.textContent.includes('Weather sealing') && genericTable.textContent.includes('Battery life');
  results.customHeadlineValues = genericTable.textContent.includes('Sensor Full frame') && genericTable.textContent.includes('Weight 340 g') && genericTable.textContent.includes('24 MP') && genericTable.textContent.includes('with battery');
  const expectedHeadingOrder = ['option_description', 'option_badge', 'option_value', 'option_name', 'option_value_label', 'option_value_note'];
  const tableHeadingOrder = [...styled.querySelector('.plan-comparison__plan').querySelectorAll('[data-comparison-edit]')].map(element => element.dataset.comparisonEdit);
  const cardHeadingOrder = [...styled.querySelector('.plan-comparison__card-heading').querySelectorAll('[data-comparison-edit]')].map(element => element.dataset.comparisonEdit);
  results.savedHeadingOrder = JSON.stringify(tableHeadingOrder) === JSON.stringify(expectedHeadingOrder) && JSON.stringify(cardHeadingOrder) === JSON.stringify(expectedHeadingOrder);
  results.tableTextFonts = getComputedStyle(styled.querySelector('[data-comparison-edit="row_heading"]')).fontFamily.includes('Georgia') && getComputedStyle(styled.querySelector('[data-comparison-edit="row_group"]')).fontFamily.includes('Courier New') && getComputedStyle(styled.querySelector('[data-comparison-edit="row_label"]')).fontFamily.includes('Georgia') && getComputedStyle(styled.querySelector('.plan-comparison__value-content')).fontFamily.includes('system-ui');
  const editFields = new Set([...primary.querySelectorAll('[data-comparison-edit]')].map(element => element.dataset.comparisonEdit));
  results.allVisibleCopyHasCanvasEditTargets = ['title', 'subtitle', 'row_heading', 'footnotes', 'option_name', 'option_value', 'option_value_note', 'option_description', 'option_badge', 'option_cta', 'row_group', 'row_label', 'cell_value', 'cell_condition', 'cell_tooltip', 'cell_tooltip_label', 'cell_accessible_label', 'cell_included_label', 'cell_excluded_label', 'cell_fallback_label'].every(field => editFields.has(field)) && generic.querySelector('[data-comparison-edit="option_value_label"]') !== null;
  results.scrollControlsHaveKeyboardAccess = scroll.querySelector('.plan-comparison__table-wrap')?.tabIndex === 0;
  const stickyWrap = scroll.querySelector('.plan-comparison__table-wrap');
  const stickyHeader = stickyWrap.querySelector('thead th');
  stickyWrap.scrollTop = 160;
  results.stickyHeaderStaysVisible = getComputedStyle(stickyHeader).position === 'sticky' && Math.abs(stickyHeader.getBoundingClientRect().top - stickyWrap.getBoundingClientRect().top) < 2;
  if (innerWidth >= 1024) {
    results.desktopTableLayout = getComputedStyle(primary.querySelector('.plan-comparison__table-wrap')).display !== 'none' && getComputedStyle(cardList).display === 'none';
    results.scrollTableVisible = getComputedStyle(scroll.querySelector('.plan-comparison__table-wrap')).display !== 'none';
  } else if (innerWidth > 640) {
    results.tabletCardsSelected = getComputedStyle(primary.querySelector('.plan-comparison__table-wrap')).display === 'none' && getComputedStyle(cardList).display === 'grid';
    results.tabletScrollSelected = getComputedStyle(scroll.querySelector('.plan-comparison__table-wrap')).display !== 'none';
    results.planCardsPreserveFeatureRelationship = cardList.querySelector('.plan-comparison__card-feature dt')?.textContent === 'Projects' && cardList.querySelector('.plan-comparison__card-feature dd')?.textContent.includes('3');
  } else {
    results.mobileCardsSelected = getComputedStyle(primary.querySelector('.plan-comparison__table-wrap')).display === 'none' && getComputedStyle(cardList).display === 'grid';
    results.mobileScrollSelected = getComputedStyle(scroll.querySelector('.plan-comparison__table-wrap')).display !== 'none' && scroll.scrollWidth >= scroll.clientWidth;
    results.mobileCardsStack = getComputedStyle(cardList).gridTemplateColumns.split(' ').length === 1;
  }
  const hostingSections = sections.slice(5);
  results.hostingIndependentLists = hostingSections.every(section => {
    const cards = [...section.querySelectorAll('.plan-comparison__card')];
    return cards.length === 2 && cards.every(card => card.querySelectorAll('.plan-comparison__list li').length === 4 && card.querySelector('[data-comparison-edit="option_note"]')) && cards[0].querySelector('a[href="https://docs.benri.com/self-hosting/"]') && !cards[1].querySelector('a');
  });
  results.hostingLayout = hostingSections.every(section => {
    const list = section.querySelector('.plan-comparison__cards');
    const cards = [...list.children];
    return getComputedStyle(section.querySelector('.plan-comparison__table-wrap')).display === 'none' && getComputedStyle(list).display === 'grid' && (innerWidth > 640 ? Math.abs(cards[0].getBoundingClientRect().top - cards[1].getBoundingClientRect().top) < 2 : cards[1].getBoundingClientRect().top > cards[0].getBoundingClientRect().bottom);
  });
  results.hostingBadgeSpace = hostingSections.every(section => {
    const cards = [...section.querySelectorAll('.plan-comparison__card')];
    const spacer = cards[0].querySelector('.plan-comparison__badge--spacer');
    const badge = cards[1].querySelector('.plan-comparison__badge');
    if (!spacer || !badge || spacer.getAttribute('aria-hidden') !== 'true' || spacer.querySelector('[data-comparison-edit]')) return false;
    if (innerWidth <= 640) return getComputedStyle(spacer).display === 'none';
    const valueTop = card => card.querySelector('[data-comparison-edit="option_value"]').getBoundingClientRect().top;
    return getComputedStyle(spacer).visibility === 'hidden' &&
      Math.abs(spacer.getBoundingClientRect().height - badge.getBoundingClientRect().height) < 1 &&
      Math.abs(valueTop(cards[0]) - valueTop(cards[1])) < 2 &&
      Math.abs(cards[0].getBoundingClientRect().height - cards[1].getBoundingClientRect().height) < 1;
  });
  results.noPageOverflow = document.documentElement.scrollWidth <= innerWidth;
  const contrast = (foreground, background) => {
    const channel = (value) => { value /= 255; return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4; };
    const rgb = (color) => (color.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    const luminance = (color) => { const [r, g, b] = rgb(color).map(channel); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const [a, b] = [luminance(foreground), luminance(background)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  };
  const cta = table.querySelector('.plan-comparison__cta');
  results.ctaContrastMeetsAA = contrast(getComputedStyle(cta).color, getComputedStyle(cta).backgroundColor) >= 4.5;
  const badge = table.querySelector('.plan-comparison__badge');
  results.recommendedBadgeContrastMeetsAA = contrast(getComputedStyle(badge).color, getComputedStyle(badge).backgroundColor) >= 4.5;
  document.body.dataset.comparisonResults = JSON.stringify(results);
`;

const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  :root { --theme-primary:#1d4ed8; --theme-background:#fff; --theme-surface:#f1f5f9; --theme-surface-elevated:#fff; --theme-text:#172554; --theme-text-muted:#475569; --theme-border:#cbd5e1; --theme-font-body:system-ui,sans-serif; --theme-font-heading:Georgia,serif; --theme-font-mono:'Courier New',monospace; }
  html,body { margin:0; max-width:100%; overflow-x:clip; }
  body { padding:24px; box-sizing:border-box; }
  body > section { margin-bottom:40px; }
  ${hostingCss}
  ${css}
</style></head><body>${primary}${scroll}${differences}${generic}${styled}${hosting.join('')}<script>${harness}</script></body></html>`;
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-plan-comparison-e2e-'));
const fixture = join(temporaryDir, 'comparison.html');
writeFileSync(fixture, html);

let assertionCount = 0;
for (const width of [1280, 768, 480]) {
  const output = run('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', `--window-size=${width},1000`, '--virtual-time-budget=500', '--dump-dom', `file://${fixture}`], { maxBuffer: 12 * 1024 * 1024 });
  const match = output.match(/data-comparison-results="([^"]+)"/);
  assert.ok(match, `Browser harness did not complete at ${width}px`);
  const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
  if (Object.values(results).some((passed) => passed !== true)) console.error(width, results);
  for (const [name, passed] of Object.entries(results)) {
    assert.equal(passed, true, `${name} at ${width}px`);
    assertionCount += 1;
  }
}
console.log(`Plan comparison browser acceptance passed (${assertionCount} assertions)`);
