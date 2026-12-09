import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const rootDir = resolve(builderDir, '..');
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-layout-image-e2e-'));
const result = spawnSync('cargo', ['build', '--quiet', '--manifest-path', join(rootDir, 'core/Cargo.toml'), '--example', 'render_image_fixture'], { encoding: 'utf8' });
assert.equal(result.status, 0, result.stderr);
const render = data => {
  const result = spawnSync(join(rootDir, 'core/target/debug/examples/render_image_fixture'), [JSON.stringify(data)], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const output = buildSync({ entryPoints: [join(builderDir, 'scripts/fixtures/layout-image-editing.tsx')], bundle: true, format: 'iife', write: false, outdir: temporaryDir, define: { 'process.env.NODE_ENV': '"development"' } }).outputFiles;
const js = output.find(file => file.path.endsWith('.js')).text;
const css = output.find(file => file.path.endsWith('.css')).text;
const pluginCss = ['image-block', 'slider'].map(name => readFileSync(join(rootDir, 'themes/default/plugin_styles', name + '.css'), 'utf8')).join('\n');
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300"><rect width="300" height="300" fill="red"/><rect x="300" width="300" height="300" fill="lime"/><rect x="600" width="300" height="300" fill="blue"/></svg>';
const imageData = { url: 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64'), height: 240 };
let fixture;
let freezeRender = false;
let previousHtml = '';
const server = createServer(async (request, response) => {
  response.setHeader('Cache-Control', 'no-store');
  if (request.url.startsWith('/api/page/plugin-css')) { response.end(pluginCss); return; }
  if (request.url === '/api/render-block') {
    let body = ''; for await (const chunk of request) body += chunk;
    const data = JSON.parse(body).block.data;
    const html = freezeRender ? previousHtml : '<div data-block-id="image" data-plugin="image-block">' + render(data) + '</div>';
    previousHtml = html;
    // Ensure React really enters its loading state before the response arrives.
    setTimeout(() => response.end(html), 80);
    return;
  }
  if (request.url === '/app.js') { response.setHeader('Content-Type', 'application/javascript'); response.end(js); return; }
  response.setHeader('Content-Type', 'text/html');
  response.end('<!doctype html><html><head><style>' + css + 'body{margin:30px}#app{width:700px}</style></head><body><div id="app"></div><script>window.fixture=' + JSON.stringify(fixture).replaceAll('<', '\\u003c') + '</script><script src="/app.js"></script></body></html>');
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const url = 'http://127.0.0.1:' + server.address().port;
const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', ['--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-port=0', '--user-data-dir=' + join(temporaryDir, 'profile'), 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
let socket;
const failures = [];
let assertions = 0;
const check = (condition, message) => { assertions++; if (!condition) failures.push(message); };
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
    const message = JSON.parse(data); if(message.method === 'Runtime.exceptionThrown') console.error(message.params.exceptionDetails.exception?.description?.split('\n')[0]);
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
  const waitFor = expression => evaluate(`new Promise((resolve,reject) => { const start=Date.now(); const check=()=> (${expression}) ? resolve(true) : Date.now()-start>5000 ? reject(new Error('Timed out: '+${JSON.stringify(expression)})) : setTimeout(check,20);check();})`);
  const delay = () => evaluate('new Promise(resolve=>setTimeout(resolve,250))');
  const mouse = (type,x,y) => send('Input.dispatchMouseEvent', { type,x,y,button:type==='mouseMoved'?'none':'left',buttons:type==='mouseReleased'?0:1,clickCount:1 });
  const rect = selector => evaluate(`(()=>{const r=getImageShadow().querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`);
  const data = () => evaluate('currentRoot.children[0].plugin === "slider" ? currentRoot.children[0].children[0].data : currentRoot.children[0].data');
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width:1400,height:1100,deviceScaleFactor:1,mobile:false });
  for (const slider of [false,true]) {
    freezeRender = false;
    const image = { id:'image',type:'block',plugin:'image-block',data: slider ? {...imageData, height:undefined, url:'data:image/svg+xml;base64,' + Buffer.from(svg.replace('width="900" height="300"', 'width="300" height="900"')).toString('base64')} : imageData };
    fixture = { root:{id:'root',type:'container',flex:{flexDirection:'column'},children:[slider ? {id:'slider',type:'block',plugin:'slider',data:{height:300,slides_visible:1},children:[image]} : image]} };
    const label = slider ? 'Slider Image' : 'standalone Image';
    await send('Page.navigate',{url});
    await waitFor('window.getImageShadow?.()?.querySelector("img")?.naturalWidth');
    if (slider) { const sizes = await evaluate('(()=>{const f=getImageShadow().querySelector(".image-block-wrapper").getBoundingClientRect();const s=document.querySelector(".layout-slider-slide").getBoundingClientRect();return {frame:f.height,slide:s.height}})()'); console.log('Slider sizes',sizes); check(sizes.frame <= sizes.slide + 1, 'Slider image frame fits slide'); }
    let r = await rect('img');
    await mouse('mousePressed',r.x+r.width/2,r.y+r.height/2);
    await mouse('mouseReleased',r.x+r.width/2,r.y+r.height/2);
    await waitFor('getImageShadow()?.querySelector(".canvas-image-editor")');
    check(await evaluate('selected === "image"'), label+' selects actual image block');
    r = await rect('.canvas-image-editor__handle--se');
    await mouse('mousePressed',r.x+r.width/2,r.y+r.height/2);
    await mouse('mouseMoved',r.x+r.width/2+100,r.y+r.height/2+80);
    await mouse('mouseReleased',r.x+r.width/2+100,r.y+r.height/2+80);
    await delay();
    check((await data()).image_scale > 100,label+' corner drag saves zoom');
    check(await evaluate('!!getImageShadow()?.querySelector(".canvas-image-editor")'),label+' controls survive zoom rerender');
    if (await evaluate('!!getImageShadow()?.querySelector(".canvas-image-editor")')) {
      r = await rect('.canvas-image-editor');
      await mouse('mousePressed',r.x+r.width/2,r.y+r.height/2);
      await mouse('mouseMoved',r.x+r.width/2-45,r.y+r.height/2-20);
      await mouse('mouseReleased',r.x+r.width/2-45,r.y+r.height/2-20);
      await delay();
      const next = await data();
      check(next.image_focus_x !== 50 || next.image_focus_y !== 50,label+' drag saves focus');
      check(await evaluate('!!getImageShadow()?.querySelector(".canvas-image-editor")'),label+' controls survive positioning rerender');
    }
    freezeRender = true;
    await evaluate('updateImage({...'+JSON.stringify(await data())+', unused_fixture_field:true})');
    await delay();
    check(await evaluate('!!getImageShadow()?.querySelector(".canvas-image-editor")'),label+' unchanged HTML response preserves image and controls');
  }
  console.log(JSON.stringify({ assertions, failures }, null, 2));
  if (failures.length) process.exitCode = 1;
} finally {
  socket?.close(); chrome.kill(); server.close();
}
