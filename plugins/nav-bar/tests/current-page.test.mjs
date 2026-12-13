import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const runtime = readFileSync(new URL('../src/current-page.js', import.meta.url), 'utf8');

function run(hrefs, href = 'https://example.com/aktywne-zbiorki') {
  const links = hrefs.map(href => ({
    attributes: new Map([['href', href]]),
    getAttribute(key) { return this.attributes.get(key); },
    setAttribute(key, value) { this.attributes.set(key, value); },
    removeAttribute(key) { this.attributes.delete(key); },
  }));
  const listeners = new Map();
  const location = { href };
  vm.runInNewContext(runtime, {
    URL,
    document: {
      baseURI: href,
      querySelectorAll(selector) {
        for (const name of ['menu-link', 'submenu-link', 'mobile-link', 'mobile-sublink']) {
          assert.ok(selector.includes(`.navbar__${name}`));
        }
        return links;
      },
    },
    window: { location, addEventListener(name, callback) { listeners.set(name, callback); } },
  });
  return { links, listeners, location, active: () => links.map(link => link.getAttribute('aria-current') === 'page') };
}

test('marks matching desktop/mobile links for the current page, regardless of query or trailing slash', () => {
  const result = run(['/aktywne-zbiorki', '/aktywne-zbiorki/', 'https://example.com/aktywne-zbiorki?filter=open', '/aktywne-zbiorki']);
  assert.deepEqual(result.active(), [true, true, true, true]);
});

test('does not highlight home, parent paths, other origins, placeholders or section links', () => {
  const result = run(['/', '/aktywne', '/aktywne-zbiorki-old', 'https://external.com/aktywne-zbiorki', '#', '', ' ', '/aktywne-zbiorki#section', 'mailto:info@example.com', 'http://[invalid']);
  assert.ok(result.active().every(value => !value));
});

test('clears stale current-page state after history navigation', () => {
  const result = run(['/aktywne-zbiorki', '/adoptuj']);
  result.location.href = 'https://example.com/adoptuj?source=nav';
  result.listeners.get('popstate')();
  assert.deepEqual(result.active(), [false, true]);
});

test('handles the home page and percent-encoded Polish paths', () => {
  assert.deepEqual(run(['/', '/adoptuj'], 'https://example.com/?utm=nav').active(), [true, false]);
  assert.deepEqual(run(['/zbiórki'], 'https://example.com/zbi%C3%B3rki').active(), [true]);
});
