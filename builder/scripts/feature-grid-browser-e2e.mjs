import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = fileURLToPath(new URL('../..', import.meta.url));
const temporary = mkdtempSync(join(tmpdir(), 'benri-feature-grid-'));
function run(file, args) {
  const result = spawnSync(file, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  if (result.status !== 0) throw result.error || new Error(result.stderr || `${file} exited ${result.status}`);
  return result.stdout;
}
const plugin = join(root, 'plugins/feature-grid');
run('cargo', ['build', '--quiet', '--manifest-path', join(plugin, 'Cargo.toml'), '--example', 'render_fixture']);
const data = {
  section_title: 'Features', section_subtitle: 'Eyebrow', section_description: 'Introduction',
  element_order: ['title', 'subtitle', 'description', 'feature:1', 'feature:0'],
  features: [
    { title: 'First', description: 'First description' },
    { title: 'Second', description: 'Second description', link_url: '/details', link_text: 'Read more', title_color: '#abcdef' },
  ],
};
const render = value => run(join(plugin, 'target/debug/examples/render_fixture'), [JSON.stringify(value)]);
const html = render(data);
const colorData = {
  section_title: 'Color heading', section_subtitle: 'Color eyebrow', section_description: 'Color description',
  features: [{ title: 'Color card', description: 'Color card description', link_url: '/colors', link_text: 'Color link' }],
};
const inheritedColors = render({ ...colorData, text_color: '#123456' });
const explicitColors = render({ ...colorData, text_color: '#123456',
  section_title_color: '#991122', section_subtitle_color: '#337744', section_description_color: '#556699',
  features: [{ ...colorData.features[0], title_color: '#abcdef', description_color: '#c026d3', link_color: '#0e7490' }],
});
const defaultColors = render(colorData);
const source = readFileSync(join(root, 'builder/src/components/editor/pageEditor/featureGridInlineEditing.ts'), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText.replace(/^export /gm, '');
const sessionSource = readFileSync(join(root, 'builder/src/components/editor/pageEditor/featureGridEditingSession.ts'), 'utf8');
const sessionCompiled = ts.transpileModule(sessionSource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 },
}).outputText.replace(/^export /gm, '');
const harness = `
  let data = ${JSON.stringify(data)};
  let saves = 0;
  const results = {};
  const textSelectors = ['.feature-grid__title', '.feature-grid__subtitle', '.feature-grid__description', '.feature-grid__item-title', '.feature-grid__item-description', '.feature-grid__item-link'];
  const readColors = root => textSelectors.map(selector => getComputedStyle(root.querySelector(selector)).color);
  const same = (actual, expected) => actual.every((value, index) => value === expected[index]);
  const themeDefaults = ['rgb(24, 40, 56)', 'rgb(68, 85, 102)', 'rgb(86, 102, 118)', 'rgb(24, 40, 56)', 'rgb(86, 102, 118)', 'rgb(68, 85, 102)'];
  const explicit = ['rgb(153, 17, 34)', 'rgb(51, 119, 68)', 'rgb(85, 102, 153)', 'rgb(171, 205, 239)', 'rgb(192, 38, 211)', 'rgb(14, 116, 144)'];
  for (const [mode, root] of [['public', document], ['shadow', (() => {
    const host = document.createElement('div'); document.body.appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = '<style>' + document.querySelector('#fixture-css').textContent + '</style>' + document.querySelector('#color-fixtures').outerHTML;
    return shadow;
  })()]]) {
    results[mode + 'DefaultTextColorsPreserved'] = same(readColors(root.querySelector('#default-colors')), themeDefaults);
    const inherited = root.querySelector('#inherited-colors');
    results[mode + 'GridTextColorApplies'] = readColors(inherited).every(color => color === 'rgb(18, 52, 86)');
    results[mode + 'ExplicitTextColorsWin'] = same(readColors(root.querySelector('#explicit-colors')), explicit);
    const grid = inherited.querySelector('.feature-grid');
    grid.style.setProperty('--fg-color', '#654321');
    results[mode + 'GridTextColorUpdates'] = readColors(inherited).every(color => color === 'rgb(101, 67, 33)');
    grid.style.removeProperty('--fg-color');
    results[mode + 'GridTextColorClearRestoresTheme'] = same(readColors(inherited), themeDefaults);
  }
  const container = document.querySelector('section');
  const select = [];
  container.querySelectorAll('[data-feature-grid-item-element-key]').forEach(e => e.draggable = true);
  const cleanup = FeatureGridEditing.installFeatureGridInlineEditing(container, () => data, next => { data = next; saves++; }, target => select.push(target), 'Double-click or press Enter to edit');
  const title = container.querySelector('.feature-grid__item-title');
  const begin = e => e.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true }));
  const key = (e, key, options = {}) => e.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...options }));
  results.reorderedFixture = title.textContent === 'Second';
  begin(title);
  results.editingStopsDrag = title.contentEditable === 'true' && !title.draggable;
  title.innerText = 'Drugi';
  data = { ...data, columns: '4' };
  key(title, 'Enter');
  results.correctCardAndLatestSettings = data.features[1].title === 'Drugi' && data.features[0].title === 'First' && data.features[1].title_color === '#abcdef' && data.columns === '4';
  results.dragRestored = title.draggable && title.contentEditable === 'false';
  const count = saves;
  begin(title); title.innerText = 'Discard'; key(title, 'Escape'); title.dispatchEvent(new Event('blur'));
  results.escapeDoesNotSave = title.textContent === 'Drugi' && data.features[1].title === 'Drugi' && saves === count;
  const heading = container.querySelector('.feature-grid__title');
  key(heading, 'F2'); heading.innerText = 'New heading'; heading.blur();
  results.sectionKeyboardAndBlur = data.section_title === 'New heading';
  const description = container.querySelector('.feature-grid__item-description');
  begin(description); description.innerText = 'Line one\\nLine two'; key(description, 'Enter', { shiftKey: true });
  results.shiftEnterKeepsEditing = description.contentEditable === 'true';
  description.blur();
  results.multilineSaved = data.features[1].description === 'Line one\\nLine two';
  const link = container.querySelector('.feature-grid__item-link');
  const label = link.querySelector('span');
  key(label, 'Enter'); label.innerText = 'Więcej'; key(label, 'Enter');
  results.linkLabelKeepsArrowAndDestination = data.features[1].link_text === 'Więcej' && data.features[1].link_url === '/details' && !!link.querySelector('svg');
  begin(title);
  title.innerText = '';
  key(title, 'Enter');
  results.canClearText = data.features[1].title === '';
  results.selectsCorrectCard = select.some(t => t.type === 'feature' && t.index === 1 && t.element === 'title');
  // Mirror the real shadow-root replacement caused by selecting an unselected grid.
  const host = document.createElement('div');
  document.body.appendChild(host);
  const shadow = host.attachShadow({ mode: 'open' });
  const originalMarkup = container.outerHTML;
  shadow.innerHTML = originalMarkup;
  let shadowContainer = shadow.querySelector('section');
  let cleanSession = FeatureGridEditing.installFeatureGridInlineEditing(shadowContainer, () => data, next => { data = next; }, () => {}, 'Edit');
  let shadowTitle = shadowContainer.querySelector('.feature-grid__item-title');
  key(shadowTitle, 'F2');
  shadowTitle.textContent = 'Keyboard draft';
  const resume = captureFeatureGridEditingSession(shadowContainer);
  cleanSession();
  shadow.innerHTML = originalMarkup;
  shadowContainer = shadow.querySelector('section');
  cleanSession = FeatureGridEditing.installFeatureGridInlineEditing(shadowContainer, () => data, next => { data = next; }, () => {}, 'Edit');
  resume?.(shadowContainer);
  shadowTitle = shadowContainer.querySelector('.feature-grid__item-title');
  results.selectionRebuildRestoresDraftAndFocus = !!resume && shadowTitle.contentEditable === 'true' && shadowTitle.textContent === 'Keyboard draft' && shadow.activeElement === shadowTitle;
  key(shadowTitle, 'Enter');
  results.selectionRebuildCanCommit = data.features[1].title === 'Keyboard draft';
  cleanSession();
  cleanup(); begin(title);
  results.cleanupRemovesEditing = title.contentEditable === 'false';
  document.body.dataset.featureGridResults = JSON.stringify(results);
`;
const css = readFileSync(join(root, 'themes/default/plugin_styles/feature-grid.css'), 'utf8');
const fixture = join(temporary, 'fixture.html');
writeFileSync(fixture, `<!doctype html><meta charset="utf-8"><style id="fixture-css">:root,:host{--theme-text:#182838;--theme-text-muted:#566676;--theme-primary:#445566}${css}*,*::before,*::after{transition:none!important;animation:none!important}</style><body>${html}<div id="color-fixtures"><div id="default-colors">${defaultColors}</div><div id="inherited-colors">${inheritedColors}</div><div id="explicit-colors">${explicitColors}</div></div><script>${compiled}\n${sessionCompiled}\nconst FeatureGridEditing = { installFeatureGridInlineEditing };\n${harness}</script></body>`);
const output = run('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--user-data-dir=${join(temporary, 'chrome')}`, '--virtual-time-budget=1000', '--dump-dom', `file://${fixture}`,
]);
const match = output.match(/data-feature-grid-results="([^"]+)"/);
assert.ok(match, 'Browser interaction harness did not finish');
const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
for (const [name, passed] of Object.entries(results)) assert.equal(passed, true, name);
console.log(`Feature Grid browser interactions passed (${Object.keys(results).length} assertions)`);
