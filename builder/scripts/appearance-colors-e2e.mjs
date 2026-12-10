import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)));
const run = (command, args) => {
  const result = spawnSync(command, args, { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  assert.equal(result.status, 0, result.stderr || result.error?.message);
  return result.stdout;
};
function render(plugin, data) {
  const directory = join(root, 'plugins', plugin);
  run('cargo', ['build', '--quiet', '--manifest-path', join(directory, 'Cargo.toml'), '--example', 'render_fixture', '--locked']);
  return run(join(directory, 'target/debug/examples/render_fixture'), [JSON.stringify(data)]);
}
const navigation = render('nav-bar', { appearance: { enabled: true }, cta_enabled: true, cta_text: 'Action', cta_color: '#ffffff', cta_text_color: '#172b24' });
const cta = render('cta-section', { headline: 'CTA', background_type: 'color', background_color: '#f8fafc', text_color: 'auto', buttons: [
  { text: 'Neutral', variant: 'primary', color: '#ffffff', text_color: '#172b24' },
  { text: 'Brand', variant: 'primary', color: '#146c4c', text_color: '#ffffff' },
  { text: 'Theme', variant: 'primary', text_color: '#ffffff' },
] });
const grid = render('feature-grid', { background_type: 'gradient', background_gradient: 'linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)', card_background_color: '#ffffff', card_style: 'bordered', features: [{ title: 'Feature' }] });
const legacyNavyGrid = render('feature-grid', { background_type: 'color', background_color: '#0f172a', features: [] });
const legacyPinkGrid = render('feature-grid', { background_type: 'color', background_color: '#fce7f3', features: [] });
const css = ['nav-bar', 'cta-section', 'feature-grid'].map(plugin => readFileSync(join(root, 'themes/default/plugin_styles', `${plugin}.css`), 'utf8')).join('\n');
const adaptiveAppearance = readFileSync(join(root, 'core/src/site_appearance.rs'), 'utf8').match(/const APPEARANCE_CSS: &str = r#"([\s\S]*?)"#;/)[1];
const darkColors = { ...JSON.parse(readFileSync(join(root, 'themes/default/theme.json'), 'utf8')).colors, ...JSON.parse(readFileSync(join(root, 'themes/dark-theme/theme.json'), 'utf8')).colors };
const appearance = 'html[data-cms-appearance="dark"]{' + Object.entries(darkColors).map(([name,value]) => '--theme-' + name.replaceAll('_','-') + ':' + value + ';').join('') + '}' + adaptiveAppearance;
const runtime = readFileSync(join(root, 'core/src/site_appearance.js'), 'utf8');
const harness = String.raw`
addEventListener('DOMContentLoaded', () => {
  const results = {};
  const style = selector => getComputedStyle(document.querySelector(selector));
  const color = variable => {
    const probe = document.createElement('span'); probe.style.background = 'var(' + variable + ')';
    document.body.appendChild(probe); const result = getComputedStyle(probe).backgroundColor; probe.remove(); return result;
  };
  const button = index => '.cta-section__button:nth-child(' + index + ')';
  results.lightSection = style('.cta-section').backgroundColor === 'rgb(248, 250, 252)';
  results.lightCard = style('.feature-grid__item').backgroundColor === 'rgb(255, 255, 255)';
  results.lightNavyGridUsesThemeSurface = style('#navy .feature-grid').backgroundColor === color('--theme-surface-elevated');
  results.lightPinkGridUsesThemeSurface = style('#pink .feature-grid').backgroundColor === color('--theme-surface-elevated');
  document.querySelector('button[data-cms-appearance]').click();
  results.darkSection = style('.cta-section').backgroundColor === color('--theme-surface');
  results.darkCard = style('.feature-grid__item').backgroundColor === color('--theme-surface-elevated');
  results.darkGradient = !style('#neutral .feature-grid').backgroundImage.includes('rgb(255, 255, 255)');
  results.darkButton = style(button(1)).backgroundColor === color('--theme-surface-elevated');
  results.darkButtonText = style(button(1)).color === color('--theme-text');
  results.darkThemeButtonText = style(button(3)).color === color('--theme-background');
  results.darkNavbarCta = style('.navbar__cta--primary').backgroundColor === color('--theme-surface-elevated');
  results.brandButtonPreserved = style(button(2)).backgroundColor === 'rgb(20, 108, 76)' && style(button(2)).color === 'rgb(255, 255, 255)';
  results.darkNavyGridUsesThemeSurface = style('#navy .feature-grid').backgroundColor === color('--theme-surface-elevated');
  results.darkPinkGridUsesThemeSurface = style('#pink .feature-grid').backgroundColor === color('--theme-surface-elevated');
  document.querySelector('button[data-cms-appearance]').click();
  results.lightRestored = style('.cta-section').backgroundColor === 'rgb(248, 250, 252)' && style('.feature-grid__item').backgroundColor === 'rgb(255, 255, 255)';
  results.lightNavyGridRestored = style('#navy .feature-grid').backgroundColor === color('--theme-surface-elevated');
  results.lightPinkGridRestored = style('#pink .feature-grid').backgroundColor === color('--theme-surface-elevated');
  document.querySelector('#results').textContent = JSON.stringify(results);
});`;
const verificationDirectory = join(root, '.local/verification');
mkdirSync(verificationDirectory, { recursive: true });
const directory = mkdtempSync(join(verificationDirectory, 'appearance-colors-'));
const fixture = join(directory, 'index.html');
writeFileSync(fixture, `<!doctype html><html><head><meta charset="utf-8"><style>:root{--theme-background:#fafbf7;--theme-surface:#f0f3eb;--theme-surface-elevated:#ffffff;--theme-text:#172b24;--theme-primary:#146c4c;--theme-border:#dce4d8}${css}${appearance}*,*::before,*::after{transition:none!important;animation:none!important}</style></head><body>${navigation}${cta}<div id="neutral">${grid}</div><div id="navy">${legacyNavyGrid}</div><div id="pink">${legacyPinkGrid}</div><pre id="results"></pre><script>var cmsAppearanceDefault='light';${runtime}\n${harness}</script></body></html>`);
const output = run('/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', `--user-data-dir=${join(directory, 'profile')}`, '--virtual-time-budget=1000', '--dump-dom', `file://${fixture}`]);
const match = output.match(/<pre id="results">([^<]+)<\/pre>/);
assert.ok(match, 'Color harness did not complete');
const results = JSON.parse(match[1].replaceAll('&quot;', '"').replaceAll('&amp;', '&'));
for (const [name, passed] of Object.entries(results)) assert.equal(passed, true, name);
console.log(`Appearance color fixture passed (${Object.keys(results).length} checks)`);
