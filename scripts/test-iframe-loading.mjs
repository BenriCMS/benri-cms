import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Isolated browser/network fixture using the production Rust enhancement.
const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const directory = mkdtempSync(join(tmpdir(), 'benri-iframe-loading-'));
let browser;
let server;
try {
  const built = spawnSync('cargo', ['build', '--offline', '--quiet', '--manifest-path', join(root, 'core/Cargo.toml'), '--example', 'render_iframe_fixture'], { encoding: 'utf8' });
  if (built.status !== 0) throw built.error || new Error(built.stderr);
  const source = `<!doctype html><meta charset="utf-8"><title>Iframe loading fixture</title>
    <iframe id="hero" src="/frame/hero" width="300" height="100"></iframe>
    <div style="height:20000px"></div>
    <iframe id="automatic" src="/frame/automatic" width="300" height="100"></iframe>
    <iframe id="eager" src="/frame/eager" loading="eager" width="300" height="100"></iframe>
    <pre id="result">pending</pre>
    <script>
    (async () => {
      const loaded = frame => new Promise(resolve => {
        if (frame.contentDocument?.body?.textContent === 'loaded') resolve();
        else frame.addEventListener('load', resolve, {once:true});
      });
      try {
        await Promise.all(['hero','eager'].map(id => loaded(document.getElementById(id))));
        await new Promise(resolve => setTimeout(resolve, 200));
        const before = await (await fetch('/counts')).json();
        const frame = document.getElementById('automatic');
        const complete = loaded(frame);
        frame.scrollIntoView();
        await complete;
        const after = await (await fetch('/counts')).json();
        document.getElementById('result').textContent = JSON.stringify({before,after,loading:frame.loading});
      } catch (error) { document.getElementById('result').textContent = JSON.stringify({error:String(error)}); }
    })();
    </script>`;
  const input = join(directory, 'input.html');
  writeFileSync(input, source);
  const target = process.env.CARGO_TARGET_DIR
    ? resolve(process.env.CARGO_TARGET_DIR)
    : join(root, 'core/target');
  const rendered = spawnSync(join(target, 'debug/examples/render_iframe_fixture'), [input], { encoding: 'utf8' });
  if (rendered.status !== 0) throw rendered.error || new Error(rendered.stderr);
  assert.match(rendered.stdout, /id="automatic"[^>]+loading="lazy"/);
  const requests = {};
  server = createServer((request, response) => {
    if (request.url.startsWith('/frame/')) {
      const name = request.url.slice('/frame/'.length);
      requests[name] = (requests[name] || 0) + 1;
      response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
      response.end('<!doctype html><body>loaded</body>');
    } else if (request.url === '/counts') {
      response.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(requests));
    } else if (request.url === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
      response.end(rendered.stdout);
    } else { response.writeHead(404); response.end(); }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const output = await new Promise((resolve, reject) => {
    browser = spawn(process.env.CHROME_PATH || '/usr/bin/google-chrome', [
      '--headless', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      '--no-first-run', '--no-default-browser-check', `--user-data-dir=${join(directory, 'profile')}`,
      '--window-size=1280,720', '--virtual-time-budget=15000', '--dump-dom',
      `http://127.0.0.1:${server.address().port}/`,
    ]);
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { browser.kill(); reject(new Error('Browser fixture timed out')); }, 30000);
    browser.stdout.on('data', data => { stdout += data; });
    browser.stderr.on('data', data => { stderr += data; });
    browser.once('error', error => { clearTimeout(timer); reject(error); });
    browser.once('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(stderr || `Chrome exited ${code}`));
      else resolve(stdout);
    });
  });
  const match = output.match(/<pre id="result">([^<]+)<\/pre>/);
  assert.ok(match, 'browser result is present');
  const report = JSON.parse(match[1]);
  assert.equal(report.before.hero, 1, 'visible default frame loaded');
  assert.equal(report.before.eager, 1, 'offscreen explicitly eager frame loaded');
  assert.equal(report.before.automatic || 0, 0, 'offscreen default frame made no request');
  assert.equal(report.after.automatic, 1, 'scrolling near the frame loaded it');
  assert.equal(report.loading, 'lazy');
  console.log('Iframe browser fixture passed: visible frame loaded; explicit eager honored; offscreen request deferred until scrolling.');
} finally {
  browser?.kill();
  if (server?.listening) {
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  rmSync(directory, { recursive: true, force: true });
}
