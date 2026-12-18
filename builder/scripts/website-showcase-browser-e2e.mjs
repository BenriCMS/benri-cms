import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Read-only check of the rendered product screenshot. --css previews a local
// stylesheet in this browser only; it does not update the configured website.
const options = { url: 'http://benri.localhost:8180/', artifacts: mkdtempSync(join(tmpdir(), 'benri-showcase-')) };
for (let index = 2; index < process.argv.length; index += 2) {
  const key = { '--url': 'url', '--css': 'css', '--artifacts': 'artifacts' }[process.argv[index]];
  assert.ok(key && process.argv[index + 1], 'Use --url URL, --css PATH or --artifacts PATH');
  options[key] = process.argv[index + 1];
}
assert.ok(['http:', 'https:'].includes(new URL(options.url).protocol));
mkdirSync(options.artifacts, { recursive: true });
const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-pipe',
  `--user-data-dir=${join(options.artifacts, 'browser-profile')}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
let sequence = 0, sessionId, buffer = '', stderr = '';
const pending = new Map();
const fail = error => {
  for (const task of pending.values()) { clearTimeout(task.timer); task.reject(error); }
  pending.clear();
};
chrome.stderr.on('data', chunk => { stderr += String(chunk); });
chrome.on('error', fail);
chrome.on('exit', code => fail(new Error(`Chrome exited (${code}): ${stderr.slice(-500)}`)));
chrome.stdio[3].on('error', fail);
chrome.stdio[4].on('error', fail);
chrome.stdio[4].on('data', chunk => {
  buffer += String(chunk);
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const message = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    const task = pending.get(message.id);
    if (!task) continue;
    pending.delete(message.id); clearTimeout(task.timer);
    message.error ? task.reject(new Error(message.error.message)) : task.resolve(message.result);
  }
});
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`Timeout: ${method}`)); }, 30000);
  pending.set(id, { resolve, reject, timer });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  assert.ok(!result.exceptionDetails, 'Browser evaluation succeeds');
  return result.result.value;
};
const results = [];
try {
  const target = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await send('Target.attachToTarget', { targetId: target.targetId, flatten: true }));
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: options.url });
  assert.ok(await evaluate(`new Promise(resolve => {
    const start = Date.now(); const tick = () => {
      if (document.readyState === 'complete' && document.querySelector('img[src*="builder-preview.png"]')) return resolve(true);
      if (Date.now() - start > 25000) return resolve(false); setTimeout(tick, 100);
    }; tick();
  })`), 'Homepage screenshot loads');
  if (options.css) {
    await evaluate(`(() => { const style = document.createElement('style'); style.textContent = ${JSON.stringify(readFileSync(options.css, 'utf8'))}; document.head.append(style); })()`);
  }
  // Keep the real rendered document for the saved card; use its theme styles
  // for both starter Raw HTML variants, which predate the editable image card.
  const head = await evaluate('document.head.innerHTML');
  for (const variant of ['saved', 'en', 'pl']) {
    if (variant !== 'saved') {
      const template = JSON.parse(readFileSync(new URL(`../../themes/benri/templates/home-${variant}.json`, import.meta.url), 'utf8'));
      const node = template.layout.root.children.find(child => child.data?.html?.includes('builder-preview.png'));
      assert.ok(node, 'Starter includes the Builder screenshot');
      const frame = await send('Page.getFrameTree');
      await send('Page.setDocumentContent', { frameId: frame.frameTree.frame.id, html: `<!doctype html><html><head><base href="${new URL(options.url).origin}/">${head}</head><body><main id="benri-site">${node.data.html}</main></body></html>` });
    }
    for (const appearance of ['light', 'dark']) {
      for (const width of [1440, 1280, 1024, 820, 768, 390]) {
        await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: false });
        await evaluate(`document.documentElement.dataset.cmsAppearance = '${appearance}'; document.querySelector('img[src*="builder-preview.png"]').scrollIntoView({block:'center'});`);
        assert.ok(await evaluate(`new Promise(resolve => { const image = document.querySelector('img[src*="builder-preview.png"]'); if (image.complete) return resolve(image.naturalWidth > 0); image.onload = () => resolve(true); image.onerror = () => resolve(false); setTimeout(() => resolve(false), 10000); })`), 'Screenshot image decodes');
        const metrics = await evaluate(`(() => {
          const image = document.querySelector('img[src*="builder-preview.png"]');
          const rect = image.getBoundingClientRect(); const link = image.closest('a');
          const ratio = image.naturalWidth / image.naturalHeight;
          return { width: rect.width, height: rect.height, ratio,
            paintedWidth: Math.min(rect.width, rect.height * ratio),
            linkWidth: link.getBoundingClientRect().width, href: link.href,
            overflow: document.documentElement.scrollWidth > innerWidth,
            clipped: rect.left < -1 || rect.right > innerWidth + 1 };
        })()`);
        const result = { variant, appearance, viewport: width, ...metrics };
        results.push(result);
        writeFileSync(join(options.artifacts, 'measurements.json'), JSON.stringify(results, null, 2));
        if (appearance === 'light' && [1440, 1280, 820, 390].includes(width)) {
          const screenshot = await send('Page.captureScreenshot', { format: 'png' });
          writeFileSync(join(options.artifacts, `${variant}-${width}.png`), Buffer.from(screenshot.data, 'base64'));
        }
        assert.ok(metrics.paintedWidth >= metrics.linkWidth - 4, `${variant}/${appearance}/${width}: screenshot fills its link (${JSON.stringify(metrics)})`);
        assert.ok(Math.abs(metrics.width / metrics.height - metrics.ratio) < 0.02, 'Screenshot retains its proportions');
        assert.ok(!metrics.overflow && !metrics.clipped, 'Screenshot fits the viewport without horizontal overflow');
        assert.ok(new URL(metrics.href).hostname.startsWith('app.'), 'Screenshot still links to the demo');
      }
    }
  }
  console.log(`Passed ${results.length} screenshot checks (saved page and EN/PL starters, light/dark). Artifacts: ${options.artifacts}`);
} finally {
  chrome.kill();
}
