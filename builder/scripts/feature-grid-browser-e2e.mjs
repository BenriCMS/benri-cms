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
const html = run(join(plugin, 'target/debug/examples/render_fixture'), [JSON.stringify(data)]);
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
writeFileSync(fixture, `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${html}<script>${compiled}\n${sessionCompiled}\nconst FeatureGridEditing = { installFeatureGridInlineEditing };\n${harness}</script></body>`);
const output = run('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--user-data-dir=${join(temporary, 'chrome')}`, '--virtual-time-budget=1000', '--dump-dom', `file://${fixture}`,
]);
const match = output.match(/data-feature-grid-results="([^"]+)"/);
assert.ok(match, 'Browser interaction harness did not finish');
const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
for (const [name, passed] of Object.entries(results)) assert.equal(passed, true, name);
console.log(`Feature Grid browser interactions passed (${Object.keys(results).length} assertions)`);
