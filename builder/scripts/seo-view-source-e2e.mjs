import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pageUrl = process.env.SEO_E2E_URL;
assert.ok(pageUrl, 'SEO_E2E_URL must point to a configured public page');
const expectedCanonical = process.env.SEO_E2E_CANONICAL || pageUrl;
const chromeBinary = process.env.CHROME_BIN || 'google-chrome';
const profile = mkdtempSync(join(tmpdir(), 'cms-seo-e2e-'));
const chrome = spawn(chromeBinary, [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
  '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const browserSocket = await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Chrome DevTools endpoint did not start')), 15000);
  chrome.once('error', reject);
  chrome.stderr.setEncoding('utf8');
  chrome.stderr.on('data', (chunk) => {
    const match = chunk.match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) { clearTimeout(timeout); resolve(match[1]); }
  });
});

const target = await fetch(`http://127.0.0.1:${new URL(browserSocket).port}/json/new?${encodeURIComponent(pageUrl)}`, { method: 'PUT' }).then((response) => response.json());
const socket = new WebSocket(target.webSocketDebuggerUrl);
let sequence = 0;
const pending = new Map();
socket.addEventListener('message', ({ data }) => {
  const message = JSON.parse(data);
  const waiter = pending.get(message.id);
  if (waiter) { pending.delete(message.id); waiter(message); }
});
const send = (method, params = {}) => new Promise((resolve) => {
  const id = ++sequence;
  pending.set(id, resolve);
  socket.send(JSON.stringify({ id, method, params }));
});

try {
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  await send('Runtime.enable');
  await send('Page.enable');
  await send('Page.navigate', { url: pageUrl });
  await new Promise((resolve) => setTimeout(resolve, 250));
  const source = await fetch(pageUrl).then((response) => {
    assert.equal(response.status, 200);
    return response.text();
  });
  assert.equal((source.match(/rel="canonical"/g) || []).length, 1, 'source has one canonical');
  assert.ok(source.includes(`href="${expectedCanonical}"`), 'canonical is server-rendered');
  assert.equal((source.match(/property="og:url"/g) || []).length, 1, 'source has one og:url');
  const spoofedSource = await fetch(pageUrl, {
    headers: { Host: 'spoofed.example', 'X-Forwarded-Host': 'spoofed.example' },
  }).then((response) => response.text());
  assert.ok(spoofedSource.includes(`href="${expectedCanonical}"`), 'host headers cannot alter canonical output');
  assert.ok(!spoofedSource.includes('spoofed.example'), 'spoofed host is never reflected into metadata');

  const canonical = await send('Runtime.evaluate', {
    expression: `new Promise((resolve, reject) => {
      const started = Date.now();
      const check = () => {
        const value = document.querySelector('link[rel="canonical"]')?.href;
        if (value) resolve(value);
        else if (Date.now() - started > 5000) reject(new Error('canonical did not render'));
        else setTimeout(check, 25);
      };
      check();
    })`,
    awaitPromise: true,
    returnByValue: true,
  });
  assert.equal(canonical.result.result.value, expectedCanonical);

  const origin = new URL(pageUrl).origin;
  const robots = await fetch(`${origin}/robots.txt`);
  assert.equal(robots.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.ok(robots.headers.get('cache-control')?.includes('max-age=300'));
  assert.ok(robots.headers.get('etag'));
  const sitemap = await fetch(`${origin}/sitemap.xml`);
  assert.equal(sitemap.headers.get('content-type'), 'application/xml; charset=utf-8');
  assert.ok(sitemap.headers.get('etag'));
  const xml = await sitemap.text();
  assert.ok(xml.startsWith('<?xml version="1.0"'));
  assert.ok(xml.includes('<urlset') || xml.includes('<sitemapindex'));
  const parsedXml = await send('Runtime.evaluate', {
    expression: `new DOMParser().parseFromString(${JSON.stringify(xml)}, 'application/xml').querySelector('parsererror') === null`,
    returnByValue: true,
  });
  assert.equal(parsedXml.result.result.value, true, 'sitemap is valid XML');
  if (xml.includes('<sitemapindex')) {
    const shardUrls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    assert.ok(shardUrls.length > 1, 'sitemap index references multiple shards');
    for (const shardUrl of shardUrls) {
      const shard = await fetch(shardUrl);
      assert.equal(shard.status, 200);
      assert.ok(shard.headers.get('etag'));
      assert.ok((await shard.text()).includes('<urlset'));
    }
  }
} finally {
  socket.close();
  chrome.kill('SIGTERM');
  if (chrome.exitCode === null) {
    await new Promise((resolve) => chrome.once('exit', resolve));
  }
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
