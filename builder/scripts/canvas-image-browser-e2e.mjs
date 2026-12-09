import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';

const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-image-crop-e2e-'));
const run = (file, args) => {
  const result = spawnSync(file, args, { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
  if (result.status !== 0) throw result.error || new Error(result.stderr);
  return result.stdout;
};
run('cargo', ['build', '--quiet', '--manifest-path', join(rootDir, 'core/Cargo.toml'), '--example', 'render_image_fixture']);
for (const plugin of ['card', 'hero', 'cta-section', 'feature-grid', 'content-grid', 'nav-bar', 'footer']) {
  run('cargo', ['build', '--quiet', '--manifest-path', join(rootDir, 'plugins', plugin, 'Cargo.toml'), '--example', 'render_fixture']);
}
const render = (plugin, data) => run(
  plugin === 'image-block'
    ? join(rootDir, 'core/target/debug/examples/render_image_fixture')
    : join(rootDir, 'plugins', plugin, 'target/debug/examples/render_fixture'),
  [JSON.stringify(data)]
);
const bundle = buildSync({
  entryPoints: [join(builderDir, 'src/components/editor/pageEditor/canvasImageEditing.ts')],
  bundle: true, format: 'iife', globalName: 'CropEditing', write: false,
}).outputFiles[0].text;
const css = ['card.css', 'image-block.css', 'hero.css', 'cta-section.css', 'feature-grid.css', 'content-grid.css', 'nav-bar.css', 'footer.css']
  .map((file) => readFileSync(join(rootDir, 'themes/default/plugin_styles', file), 'utf8')).join('\n');
const source = (portrait) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${portrait ? 300 : 900}" height="${portrait ? 900 : 300}">${['#ff0000', '#00ff00', '#0000ff'].map((fill, i) => `<rect x="${portrait ? 0 : i * 300}" y="${portrait ? i * 300 : 0}" width="300" height="300" fill="${fill}"/>`).join('')}</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
};
let fixture;
const documentHtml = () => `<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0}#stage{margin:250px 450px;width:300px}</style></head><body><div id="stage"></div><script>${bundle}</script><script>
  window.ready = false;
  window.data = ${JSON.stringify(fixture.data)};
  window.saves = 0;
  const shadow = document.getElementById('stage').attachShadow({mode:'open'});
  shadow.innerHTML = '<style>' + ${JSON.stringify(css)} + '.card--image-background{height:300px}.hero--bg-image,.cta-section--bg-image,.footer--bg-image{min-height:300px}' + '</style>' + ${JSON.stringify(render(fixture.plugin, fixture.data)).replaceAll('<', '\\u003c')};
  const source = new Image();
  source.src = window.data.image || window.data.url || window.data.logo_image_url || window.data.icon || window.data.background_image || window.data.image_url || window.data.split_image || window.data.features?.find(item => item.image || item.icon)?.image || window.data.features?.find(item => item.icon)?.icon || window.data.items?.find(item => item.image)?.image;
  source.decode().then(async () => {
    await Promise.all([...shadow.querySelectorAll('img')].map(image => image.decode()));
    if (${fixture.editing}) {
      const style = document.createElement('style');
      style.textContent = CropEditing.CANVAS_IMAGE_EDITOR_CSS;
      shadow.appendChild(style);
      CropEditing.installCanvasImageEditing(shadow, ${JSON.stringify(fixture.plugin)}, () => window.data, next => {
        window.data = JSON.parse(JSON.stringify(next));
        window.saves++;
      });
    }
    window.root = shadow;
    window.frame = shadow.querySelector(${JSON.stringify(fixture.frame || (fixture.background ? '.card' : fixture.plugin === 'card' ? '.card__image-wrap' : '.image-block-wrapper'))});
    window.ready = true;
  });
</script></body></html>`;
const server = createServer((_request, response) => {
  response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
  response.end(documentHtml());
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
  '--remote-debugging-port=0', `--user-data-dir=${join(temporaryDir, 'profile')}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
let assertions = 0;
const check = (value, message) => { assert.ok(value, message); assertions++; };
try {
  const browserSocket = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Chrome did not start')), 15000);
    chrome.once('error', reject);
    chrome.stderr.on('data', chunk => {
      const match = String(chunk).match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
  });
  const target = await fetch(`http://127.0.0.1:${new URL(browserSocket).port}/json/new?about:blank`, { method: 'PUT' }).then(r => r.json());
  socket = new WebSocket(target.webSocketDebuggerUrl);
  let sequence = 0;
  const pending = new Map();
  socket.addEventListener('message', ({ data }) => {
    const message = JSON.parse(data);
    if (pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
  });
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  };
  const paint = () => evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const ready = () => evaluate(`new Promise((resolve,reject) => {
    const start = Date.now();
    const check = () => window.ready ? resolve(true) : Date.now() - start > 5000 ? reject(new Error('Image did not load')) : setTimeout(check, 20);
    check();
  })`);
  const rect = () => evaluate('({x:frame.getBoundingClientRect().x,y:frame.getBoundingClientRect().y,width:frame.getBoundingClientRect().width,height:frame.getBoundingClientRect().height})');
  const mouse = (type, x, y) => send('Input.dispatchMouseEvent', {
    type, x, y, button: type === 'mouseMoved' ? 'none' : 'left',
    buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1,
  });
  const drag = async (dx, dy, during, corner = false) => {
    const r = await rect();
    const x = r.x + (corner ? r.width - 7 : r.width / 2);
    const y = r.y + (corner ? r.height - 7 : r.height / 2);
    await mouse('mousePressed', x, y);
    await mouse('mouseMoved', x + dx, y + dy);
    await paint();
    if (during) await during();
    await mouse('mouseReleased', x + dx, y + dy);
    await paint();
  };
  const screenshot = async name => {
    await paint();
    const clip = await rect();
    const { data } = await send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale: 1 } });
    if (name) writeFileSync(join(temporaryDir, `${name}.png`), Buffer.from(data, 'base64'));
    return evaluate(`new Promise((resolve,reject) => {
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = image.width; canvas.height = image.height;
        const context = canvas.getContext('2d'); context.drawImage(image, 0, 0);
        resolve([0.1,0.5,0.9].flatMap(y => [0.1,0.5,0.9].map(x => [...context.getImageData(Math.round(x*image.width),Math.round(y*image.height),1,1).data].slice(0,3))));
      };
      image.onerror = reject;
      image.src = 'data:image/png;base64,${data}';
    })`);
  };
  const solid = (pixels, color) => pixels.every(pixel => pixel.every((channel, i) => Math.abs(channel - color[i]) < 3));
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 2400, height: 2200, deviceScaleFactor: 1, mobile: false });
  for (const test of [
    { name: 'card-wide', plugin: 'card' },
    { name: 'card-portrait', plugin: 'card', portrait: true },
    { name: 'card-contain', plugin: 'card', contain: true },
    { name: 'card-background', plugin: 'card', background: true },
    { name: 'image-block', plugin: 'image-block' },
  ]) {
    const image = source(test.portrait);
    fixture = { ...test, editing: true, data: test.plugin === 'card'
      ? { image, image_height: 300, image_position: test.background ? 'background' : 'top', image_fit: test.contain ? 'contain' : 'cover', disable_hover: true, border_radius: 'none' }
      : { url: image, width: 300, height: 300, border_radius: 0 } };
    await send('Page.navigate', { url: `${url}/${test.name}` });
    await ready();
    const originalRect = await rect();
    if (test.contain) {
      await drag(0, 10);
      check(await evaluate("data.image_fit === 'cover'"), 'contain image: switching to frame cropping persists even on an axis without overflow');
      await evaluate('window.saves = 0');
    }
    check(solid(await screenshot(`${test.name}-before`), [0, 255, 0]), `${test.name}: starts with the center stripe; both edge stripes are hidden`);
    const amount = test.portrait ? [0, -300] : [-300, 0];
    await drag(...amount, async () => {
      check(await evaluate('saves === 0'), `${test.name}: preview does not save mid-gesture`);
      check(solid(await screenshot(`${test.name}-live`), [0, 0, 255]), `${test.name}: dragging reveals the previously hidden blue source stripe`);
      check(JSON.stringify(await rect()) === JSON.stringify(originalRect), `${test.name}: frame stays fixed`);
    });
    check(await evaluate(`data.${test.portrait ? 'image_focus_y' : 'image_focus_x'} === 100`), `${test.name}: drag saves the Visible Area slider value`);
    await drag(...(test.portrait ? [0, 1500] : [1500, 0]));
    check(solid(await screenshot(`${test.name}-opposite`), [255, 0, 0]), `${test.name}: opposite edge becomes visible and excessive drag exposes no blank area`);
    // Zoom then move through the extra crop space. Scale stays proportional.
    await drag(150, 150, null, true);
    check(await evaluate('data.image_scale === 150'), `${test.name}: corner scales the image`);
    check(JSON.stringify(await rect()) === JSON.stringify(originalRect), `${test.name}: resizing preserves the frame dimensions`);
    const beforePan = await evaluate('({...data})');
    await drag(-17, 0);
    const afterHorizontal = await evaluate('({...data})');
    check(afterHorizontal.image_focus_x > beforePan.image_focus_x && afterHorizontal.image_focus_y === beforePan.image_focus_y, `${test.name}: zoomed photo moves horizontally`);
    await drag(0, -23);
    const afterVertical = await evaluate('({...data})');
    check(afterVertical.image_focus_y > afterHorizontal.image_focus_y && afterVertical.image_focus_x === afterHorizontal.image_focus_x, `${test.name}: zoomed photo moves vertically`);
    const saved = await evaluate('JSON.parse(JSON.stringify(data))');
    check(saved.image_focus_x > 0 && saved.image_focus_y > 0, `${test.name}: zoom allows cropping on both axes`);
    const editedPixels = await screenshot(`${test.name}-edited`);
    fixture = { ...fixture, data: saved, editing: false };
    await send('Page.reload', { ignoreCache: true });
    await ready();
    check(JSON.stringify(await screenshot(`${test.name}-published`)) === JSON.stringify(editedPixels), `${test.name}: serialized crop matches fresh Rust published rendering`);
    // Rendering a slider focus value must produce the same previously hidden edge.
    fixture = { ...fixture, data: { ...saved, image_scale: 100, image_focus_x: 100, image_focus_y: 100 } };
    await send('Page.reload', { ignoreCache: true });
    await ready();
    check(solid(await screenshot(), [0, 0, 255]), `${test.name}: slider focus and dragging render the same crop`);
  }
  for (const test of [
    { plugin: 'image-block', frame: '.image-block-wrapper', data: { url: source(false), caption: 'Caption stays outside crop', image_scale: 200 } },
    { plugin: 'nav-bar', frame: '.navbar__logo-image-frame', prefix: 'logo_', data: { logo_type: 'image', logo_image_url: source(false), logo_image_scale: 200 } },
    { plugin: 'footer', frame: '.footer__logo-image-frame', prefix: 'logo_', data: { logo_type: 'image', logo_image_url: source(false), logo_image_scale: 200 } },
    { plugin: 'card', name: 'card-icon', frame: '.card__icon-image-frame', prefix: 'icon_', data: { icon_type: 'image', icon: source(false), icon_image_scale: 400, disable_hover: true } },
    { plugin: 'feature-grid', name: 'feature-icon', frame: '.feature-grid__icon-image-frame', prefix: 'icon_', collection: 'features', index: 1,
      data: { features: [{ title: 'No icon' }, { icon_type: 'image', icon: source(false), icon_image_scale: 400 }, { title: 'Other item' }] } },
    { plugin: 'hero', frame: '.hero__image-wrap', data: { image_url: source(false), image_scale: 200 } },
    { plugin: 'cta-section', frame: '.cta-section__image-frame', data: { layout: 'split', split_image: source(false), image_scale: 200 } },
    { plugin: 'feature-grid', frame: '.feature-grid__item-image-wrap', collection: 'features', index: 1,
      data: { features: [{ title: 'No image' }, { image: source(false), image_scale: 200 }, { image: source(true), image_focus_x: 23 }] } },
    { plugin: 'content-grid', frame: '.content-grid__image-wrap', collection: 'items', index: 1,
      data: { items: [{ cell_type: 'text', text: 'No image' }, { cell_type: 'image', image: source(false), image_scale: 200 }, { cell_type: 'image', image: source(true), image_focus_x: 23 }] } },
  ]) {
    fixture = { ...test, editing: true };
    await send('Page.navigate', { url: `${url}/${test.plugin}-natural` });
    await ready();
    const original = await rect();
    const originalData = JSON.parse(JSON.stringify(test.data));
    check(await evaluate('!!frame.querySelector(".canvas-image-editor")'), `${test.plugin}: image gets drag controls`);
    await drag(-25, -15);
    const saved = await evaluate('JSON.parse(JSON.stringify(data))');
    const geometry = test.collection ? saved[test.collection][test.index] : saved;
    check(geometry[`${test.prefix || ''}image_focus_x`] > 50 && geometry[`${test.prefix || ''}image_focus_y`] > 50, `${test.plugin}: zoomed natural image repositions on both axes`);
    await mouse('mouseMoved', 0, 0);
    await paint();
    check(JSON.stringify(await rect()) === JSON.stringify(original), `${test.plugin}: original frame dimensions stay fixed`);
    if (test.collection) {
      check(JSON.stringify(saved[test.collection][0]) === JSON.stringify(originalData[test.collection][0]), `${test.plugin}: nonimage sibling preserved`);
      check(JSON.stringify(saved[test.collection][2]) === JSON.stringify(originalData[test.collection][2]), `${test.plugin}: other image crop preserved`);
    }
    await evaluate('root.querySelectorAll(".canvas-image-editor").forEach(overlay => overlay.style.visibility = "hidden")');
    const edited = await screenshot(`${test.name || test.plugin}-natural-edited`);
    fixture = { ...fixture, data: saved, editing: false };
    await send('Page.reload', { ignoreCache: true });
    await ready();
    check(JSON.stringify(await screenshot(`${test.name || test.plugin}-natural-published`)) === JSON.stringify(edited), `${test.plugin}: saved crop matches published renderer`);
    check(await evaluate('!root.querySelector(".canvas-image-editor")'), `${test.plugin}: published markup has no editor handles`);
  }
  for (const plugin of ['hero', 'cta-section', 'footer']) {
    fixture = { plugin, frame: plugin === 'hero' ? '.hero' : plugin === 'footer' ? '.footer' : '.cta-section', editing: true,
      data: { background_type: 'image', background_image: source(false), background_focus_x: 50, background_focus_y: 50 } };
    await send('Page.navigate', { url: `${url}/${plugin}-background` });
    await ready();
    const original = await rect();
    await evaluate(`frame.querySelector('button[aria-pressed]').click()`);
    await drag(-25, -20);
    const saved = await evaluate('JSON.parse(JSON.stringify(data))');
    check(saved.background_focus_x !== 50 || saved.background_focus_y !== 50, `${plugin}: background drag saves position`);
    check(JSON.stringify(await rect()) === JSON.stringify(original), `${plugin}: background drag keeps the section fixed`);
    const position = await evaluate('getComputedStyle(frame).backgroundPosition');
    fixture = { ...fixture, data: saved, editing: false };
    await send('Page.reload', { ignoreCache: true });
    await ready();
    check(await evaluate('getComputedStyle(frame).backgroundPosition') === position, `${plugin}: background position survives published rendering`);
  }
  console.log(`Canvas crop browser checks passed (${assertions} assertions, real mouse gestures and screenshot pixels). Artifacts: ${temporaryDir}`);
} finally {
  socket?.close();
  chrome.kill('SIGTERM');
  await new Promise(resolve => server.close(resolve));
}
