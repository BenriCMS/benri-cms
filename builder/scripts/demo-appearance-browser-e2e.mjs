import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const viteRequire = createRequire(require.resolve('vite'));
const { build } = viteRequire('esbuild');
const postcss = viteRequire('postcss');
const tailwind = require('tailwindcss');
const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-demo-appearance-e2e-'));
const output = (await build({ entryPoints: [join(builderDir, 'scripts/fixtures/demo-appearance.tsx')], bundle: true, format: 'iife', write: false, outdir: temporaryDir, define: { 'process.env.NODE_ENV': '"development"' }, plugins:[{
  name:'inline-css',
  setup(build) {
    build.onResolve({filter:/\.css\?inline$/}, args => ({path:resolve(args.resolveDir,args.path.split('?')[0]), namespace:'inline-css'}));
    build.onLoad({filter:/.*/,namespace:'inline-css'}, args => ({contents:readFileSync(args.path,'utf8'),loader:'text'}));
  },
}] })).outputFiles;
const js = output.find(file => file.path.endsWith('.js')).text;
const tailwindConfig = (await import(join(builderDir, 'tailwind.config.js'))).default;
const css = (await postcss([tailwind({...tailwindConfig, content:[join(builderDir,'src/**/*.{ts,tsx}')]})])
  .process(output.find(file => file.path.endsWith('.css')).text, {from:undefined})).css;

// Use local fixture files and CDP pipes without a listening socket.
const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', ['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-pipe','--user-data-dir='+join(temporaryDir,'profile'),'about:blank'], {stdio:['ignore','ignore','pipe','pipe','pipe']});
let sequence=0, sessionId;
const pending=new Map();
let buffer='';
chrome.stdio[4].on('data', chunk=>{
  buffer+=String(chunk);
  let end;
  while((end=buffer.indexOf('\0'))>=0){
    const message=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
    if(message.method==='Runtime.exceptionThrown') process.stderr.write(JSON.stringify(message.params)+'\n');
    if(pending.has(message.id)){
      const task=pending.get(message.id);pending.delete(message.id);
      clearTimeout(task.timer);
      if(message.error)task.reject(new Error(JSON.stringify(message.error)));else task.resolve(message.result);
    }
  }
});
let chromeError = '';
chrome.stderr.on('data', chunk => { chromeError += String(chunk); });
const failPending = error => {
  for (const task of pending.values()) { clearTimeout(task.timer); task.reject(error); }
  pending.clear();
};
chrome.on('error', failPending);
chrome.on('exit', code => failPending(new Error(`Chrome exited (${code}): ${chromeError}`)));
chrome.stdio[3].on('error', failPending);
chrome.stdio[4].on('error', failPending);
const send=(method,params={})=>new Promise((resolve,reject)=>{
  const id=++sequence;
  const timer=setTimeout(()=>{pending.delete(id);reject(Error('CDP timeout: '+method));},15000);
  pending.set(id,{resolve,reject,timer});
  chrome.stdio[3].write(JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})})+'\0');
});
const evaluate=async expression=>{
  const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
  if(result.exceptionDetails)throw Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
};
const waitFor=expression=>evaluate(`new Promise((resolve,reject)=>{const start=Date.now();const check=()=>(${expression})?resolve(true):Date.now()-start>5000?reject(Error('Timed out: '+${JSON.stringify(expression)})):setTimeout(check,20);check();})`);
try {
 const {targetId} = await send('Target.createTarget',{url:'about:blank'});
 ({sessionId} = await send('Target.attachToTarget',{targetId,flatten:true}));
 await send('Page.enable'); await send('Runtime.enable');
 if (process.env.DEMO_ADMIN_COLOR_MODE) {
  assert.ok(['light','dark'].includes(process.env.DEMO_ADMIN_COLOR_MODE));
  await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-color-scheme',value:process.env.DEMO_ADMIN_COLOR_MODE}]});
 }
 await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
 writeFileSync(join(temporaryDir,'app.js'),js);
 writeFileSync(join(temporaryDir,'index.html'),'<!doctype html><html><head><style>'+css+'</style></head><body><div id="app"></div><script src="app.js"></script></body></html>');
 await send('Page.navigate',{url:'file://'+join(temporaryDir,'index.html')});
 const probe = 'document.querySelector(".block-content-shadow-host")?.shadowRoot?.querySelector(".probe")';
 const authored = 'document.querySelector(".block-content-shadow-host")?.shadowRoot?.querySelector(".authored")';
 const computed = property => evaluate(`getComputedStyle(${probe}).${property}`);
 await waitFor(probe);
 const initialAdminTheme = await evaluate('document.documentElement.dataset.adminTheme');
 if (process.env.DEMO_ADMIN_COLOR_MODE) assert.equal(initialAdminTheme,process.env.DEMO_ADMIN_COLOR_MODE);
 assert.equal(await computed('color'),'rgb(37, 99, 235)');
 assert.equal(await evaluate(`getComputedStyle(${authored}).color`),'rgb(101, 67, 33)');
 await evaluate(`document.querySelectorAll('.theme-card')[1].click()`);
 await waitFor(`${probe} && getComputedStyle(${probe}).color==='rgb(96, 165, 250)'`);
 assert.equal(await computed('backgroundColor'),'rgb(30, 41, 59)');
 assert.equal(await evaluate(`getComputedStyle(${authored}).color`),'rgb(248, 250, 252)');
 await evaluate(`document.querySelector('.site-font-dropdown-trigger').click()`);
 await waitFor(`document.querySelector('.site-font-option')`);
 await evaluate(`[...document.querySelectorAll('.site-font-option')].find(el=>el.textContent.includes('Inter')).click()`);
 await waitFor(`${probe} && getComputedStyle(${probe}).fontFamily.includes('Inter')`);
 await evaluate(`document.querySelectorAll('.theme-card')[0].click()`);
 await waitFor(`${probe} && getComputedStyle(${probe}).color==='rgb(37, 99, 235)'`);
 assert.equal(await evaluate(`getComputedStyle(${authored}).color`),'rgb(15, 23, 42)');
 await evaluate(`document.querySelector('[aria-label="Open color picker"]').click()`);
 await waitFor(`document.querySelector('[aria-label="Choose a custom color"]')`);
 await evaluate(`document.querySelector('[aria-label="Choose a custom color"]').click()`);
 await waitFor(`document.querySelector('[aria-label="Hex color"]')`);
 await evaluate(`(()=>{const input=document.querySelector('[aria-label="Hex color"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'AABBCC');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));input.blur();})()`);
 await waitFor(`${probe} && getComputedStyle(${probe}).color==='rgb(170, 187, 204)'`);
 await evaluate(`document.body.click();[...document.querySelectorAll('#navigation-controls button')].find(el=>el.textContent.includes('Dark')).click()`);
 await waitFor(`${probe} && getComputedStyle(${probe}).backgroundColor==='rgb(30, 41, 59)'`);
 assert.equal(await computed('color'),'rgb(96, 165, 250)');
 await evaluate(`[...document.querySelectorAll('#navigation-controls button')].find(el=>el.textContent.includes('Light')).click()`);
 await waitFor(`${probe} && getComputedStyle(${probe}).color==='rgb(170, 187, 204)'`);
 assert.equal(await computed('backgroundColor'),'rgb(248, 250, 252)');
 assert.deepEqual(await evaluate('window.writes'),[]);
 assert.equal(await evaluate('window.originalRequest.layout.root.children[0].data.title_color'),'#654321');
 assert.equal(await evaluate('document.documentElement.dataset.adminTheme'),initialAdminTheme);
 console.log('Demo appearance isolated browser fixture: theme activation, custom color, font, navigation dark/light computed styles and zero API writes passed. Artifacts: '+temporaryDir);
} catch(error) {
 try { process.stderr.write(await evaluate('document.body.innerText')+'\n'); } catch { /* Chrome may have closed before diagnostics. */ }
 throw new Error(error.message+'\n'+chromeError,{cause:error});
} finally { chrome.kill('SIGTERM'); }
