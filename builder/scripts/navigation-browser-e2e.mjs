import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const plugin = join(root, 'plugins/nav-bar');
const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout;
};
run('cargo', ['build', '--quiet', '--manifest-path', join(plugin, 'Cargo.toml'), '--example', 'render_fixture', '--locked']);
const navigation = run(join(plugin, 'target/debug/examples/render_fixture'), [JSON.stringify({
  menu_items: [{ label: 'Features', url: '#features', submenu: [{ label: 'Details', url: '#details' }] }],
})]);
const harness = String.raw`
  await new Promise(resolve => setTimeout(resolve, 30));
  const toggle = document.querySelector('.navbar__mobile-toggle');
  const menu = document.querySelector('.navbar__mobile-menu');
  const results = {};
  const closed = () => toggle.getAttribute('aria-expanded') === 'false'
    && menu.getAttribute('aria-hidden') === 'true'
    && !menu.classList.contains('navbar__mobile-menu--open')
    && !document.body.classList.contains('navbar-mobile-open');
  toggle.click();
  results.opens = toggle.getAttribute('aria-expanded') === 'true' && document.body.classList.contains('navbar-mobile-open');
  document.querySelector('.navbar__mobile-submenu-toggle').click();
  results.submenuStaysOpen = toggle.getAttribute('aria-expanded') === 'true';
  document.querySelector('.navbar__mobile-sublink').click();
  results.submenuLinkCloses = closed() && location.hash === '#details';
  toggle.click();
  const link = document.querySelector('.navbar__mobile-link');
  const child = document.createElement('span');
  child.textContent = link.textContent;
  link.replaceChildren(child);
  child.click();
  results.nestedLinkCloses = closed() && location.hash === '#features';
  toggle.click();
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  results.escapeStillCloses = closed();
  document.body.dataset.navigationResults = JSON.stringify(results);
`;
const dir = mkdtempSync(join(tmpdir(), 'benri-navigation-e2e-'));
const fixture = join(dir, 'navigation.html');
writeFileSync(fixture, `<!doctype html><html><head><meta charset="utf-8"></head><body>${navigation}<div style="height:1500px"></div><section id="features">Features</section><section id="details">Details</section><script type="module">${harness}</script></body></html>`);
const output = run('/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--window-size=480,900',
  `--user-data-dir=${join(dir, 'browser-profile')}`, '--virtual-time-budget=1000', '--dump-dom', `file://${fixture}`,
]);
const match = output.match(/data-navigation-results="([^"]+)"/);
assert.ok(match, 'Browser harness did not complete');
const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
for (const [name, passed] of Object.entries(results)) assert.equal(passed, true, name);
console.log(`Navigation browser fixture passed (${Object.keys(results).length} assertions)`);
