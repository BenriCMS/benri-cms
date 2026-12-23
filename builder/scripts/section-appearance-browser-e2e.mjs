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
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-section-appearance-e2e-'));
const output = (await build({ entryPoints: [join(builderDir, 'scripts/fixtures/section-appearance.tsx')], bundle: true, format: 'iife', write: false, outdir: temporaryDir, define: { 'process.env.NODE_ENV': '"development"' }, plugins:[{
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
 await send('Emulation.setDeviceMetricsOverride',{width:1400,height:1000,deviceScaleFactor:1,mobile:false});
 writeFileSync(join(temporaryDir,'app.js'),js);
 writeFileSync(join(temporaryDir,'index.html'),'<!doctype html><html><head><style>'+css+'</style></head><body><div id="app"></div><script src="app.js"></script></body></html>');
 await send('Page.navigate',{url:'file://'+join(temporaryDir,'index.html')});
 const probe = 'document.querySelector(".block-content-shadow-host")?.shadowRoot?.querySelector(".probe")';
 const computed = property => evaluate(`getComputedStyle(${probe}).${property}`);
 await waitFor(probe);
 const background = () => computed('backgroundColor');
 assert.equal(await background(),'rgb(255, 255, 255)');
 assert.equal(await evaluate('document.querySelectorAll("#controls [role=tab]").length'),0);
 await evaluate('document.querySelector("#switch-menu").click()');
 await waitFor('document.querySelectorAll("#controls [role=tab]").length===2');
 const tab = async name => {
   await evaluate(`[...document.querySelectorAll('#controls [role=tab]')].find(el=>el.textContent==='${name}').click()`);
   // Shared tabs animate their colors for 150ms. Check settled visual selection,
   // alongside ARIA state, before judging a screenshot or moving to the next action.
   await waitFor(`(()=>{const tabs=[...document.querySelectorAll('#controls [role=tab]')];const active=tabs.find(el=>el.textContent==='${name}');return active?.getAttribute('aria-selected')==='true' && getComputedStyle(active).color==='rgb(37, 99, 235)' && tabs.filter(el=>el!==active).every(el=>el.getAttribute('aria-selected')==='false' && getComputedStyle(el).backgroundColor==='rgba(0, 0, 0, 0)')})()`);
 };
 const setColor = async value => {
   await evaluate(`document.querySelector('[aria-label="Open color picker"]').click()`);
   await waitFor(`document.querySelector('[aria-label="Choose a custom color"]')`);
   await evaluate(`document.querySelector('[aria-label="Choose a custom color"]').click()`);
   await waitFor(`document.querySelector('[aria-label="Hex color"]')`);
   await evaluate(`(()=>{const input=document.querySelector('[aria-label="Hex color"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'${value}');input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
   await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`);
 };
 await setColor('FF0000');
 await waitFor(`getComputedStyle(${probe}).backgroundColor==='rgb(255, 0, 0)'`);
 await tab('Dark');
 await waitFor(`getComputedStyle(${probe}).backgroundColor==='rgb(30, 41, 59)'`);
 await evaluate(`(()=>{const select=document.querySelector('#controls select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(select,'custom');select.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 await setColor('123456');
 await waitFor(`getComputedStyle(${probe}).backgroundColor==='rgb(18, 52, 86)'`);
 await tab('Light');
 await setColor('00FF00');
 await waitFor(`getComputedStyle(${probe}).backgroundColor==='rgb(0, 255, 0)'`);
 await tab('Dark');
 await waitFor(`getComputedStyle(${probe}).backgroundColor==='rgb(18, 52, 86)'`);
 assert.equal(await evaluate('window.fixtureData._dark_colors.background_color'),'#123456');
 await evaluate('document.querySelector("#switch-menu").click()');
 await waitFor('document.querySelectorAll("#controls [role=tab]").length===0');
 await waitFor(`getComputedStyle(${probe}).backgroundColor==='rgb(0, 255, 0)'`);
 await evaluate('document.querySelector("#switch-menu").click();document.querySelector("#polish").click()');
 await waitFor(`[...document.querySelectorAll('#controls [role=tab]')].some(el=>el.textContent==='Ciemny')`);
 await send('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
 assert.equal(await evaluate(`document.querySelector('#controls').getBoundingClientRect().width<=320`),true);
 assert.equal(await evaluate(`document.querySelector('#controls select').textContent.includes('Użyj kolorów ciemnego motywu')`),true);
 // Exercise the product starter's legacy dark rules with independent field overrides.
 const benriCss = readFileSync(join(builderDir,'../themes/benri/assets/css/site.css'),'utf8');
 const componentCss = ['nav-bar','hero','feature-grid','faq','footer'].map(id=>readFileSync(join(builderDir,'../themes/default/plugin_styles',id+'.css'),'utf8')).join('\n');
 const starterHtml = `<!doctype html><html data-cms-appearance="dark"><head><style>
 html{color-scheme:dark;--theme-background:#0f172a;--theme-surface:#1e293b;--theme-surface-elevated:#334155;--theme-text:#f8fafc;--theme-text-muted:#94a3b8;--theme-primary:#60a5fa;--theme-border:#475569}
 ${componentCss}\n${benriCss}</style></head><body>
 <nav class="navbar" style="--navbar-bg-color: light-dark(#fff,#123456); --navbar-logo-color: light-dark(#111,#ff0000)"><span class="navbar__logo-text">Logo</span><a class="navbar__menu-link">Menu</a></nav>
 <section class="benri-hero hero" style="--hero-title-color: light-dark(#111,#00ff00)"><h1 class="hero__title">Title</h1><p class="hero__description">Description</p></section>
 <section class="benri-features feature-grid feature-grid--bg-color feature-grid--custom-appearance" style="--fg-bg-color: light-dark(#fff,#123456)"><div class="feature-grid__item" style="background: light-dark(#fff,#654321); border-color: light-dark(#000,#abcdef)"><h3 class="feature-grid__item-title" style="color: light-dark(#000,#00ff00)">Feature</h3><p class="feature-grid__item-description">Description</p></div></section>
 <section class="benri-faq faq" style="--faq-heading-color: light-dark(#111,#ff0000)">FAQ</section>
 <footer class="footer" style="--footer-bg: light-dark(#fff,#123456)">Footer</footer>
 </body></html>`;
 await send('Page.setDocumentContent',{frameId:(await send('Page.getFrameTree')).frameTree.frame.id,html:starterHtml});
 const starterStyle = (selector,property)=>evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(selector)})).getPropertyValue(${JSON.stringify(property)}).trim()`);
 assert.equal(await starterStyle('.navbar','background-color'),'rgb(18, 52, 86)');
 assert.equal(await starterStyle('.navbar__logo-text','color'),'rgb(255, 0, 0)');
 assert.equal(await starterStyle('.navbar__menu-link','color'),'rgb(248, 250, 252)');
 assert.equal(await starterStyle('.hero__title','color'),'rgb(0, 255, 0)');
 assert.equal(await starterStyle('.hero__description','color'),'rgb(148, 163, 184)');
 assert.equal(await starterStyle('.feature-grid','background-color'),'rgb(18, 52, 86)');
 assert.equal(await starterStyle('.feature-grid__item','background-color'),'rgb(101, 67, 33)');
 assert.equal(await starterStyle('.feature-grid__item','border-top-color'),'rgb(171, 205, 239)');
 assert.equal(await starterStyle('.feature-grid__item-title','color'),'rgb(0, 255, 0)');
 assert.equal(await starterStyle('.feature-grid__item-description','color'),'rgb(148, 163, 184)');
 assert.equal(await starterStyle('.benri-faq','--faq-heading-color'),'light-dark(#111,#ff0000)');
 assert.equal(await starterStyle('.footer','background-color'),'rgb(18, 52, 86)');
 // Missing light colors must retain their original CSS/inheritance in light mode.
 const onlyDark = color => `var(--cms-only-dark, revert-layer) var(--cms-only-light, ${color})`;
 const toggleHtml = `<!doctype html><html><head><style>
 html{color-scheme:light;--cms-only-light: ;--cms-only-dark:initial;--theme-surface:#1e293b;--theme-surface-elevated:#334155;--theme-text:#f8fafc;--theme-background:#0f172a;--cms-appearance-text:var(--theme-text);--cms-appearance-surface:var(--theme-surface)}
 html[data-cms-appearance="dark"]{color-scheme:dark;--cms-only-light:initial;--cms-only-dark: }
 ${componentCss}\n${benriCss}
 .table-option{color:var(--theme-text);background:#abcdef}.faq-probe{background:var(--faq-item-background,var(--theme-background))}
 </style></head><body>
 <section class="benri-workflow">
 <article id="workflow-legacy" class="feature-grid__item">Legacy</article>
 <article id="workflow-chosen-white" class="feature-grid__item feature-grid__item--explicit-light-background" style="background:light-dark(#ffffff,#123456)">Chosen white</article>
 <article id="workflow-chosen-white-no-switch" class="feature-grid__item feature-grid__item--explicit-light-background" style="background:white">Chosen white without dark override</article>
 <article id="workflow-white" class="feature-grid__item" style="--fg-appearance-background:light-dark(#ffffff,#123456);background:light-dark(#ffffff,#123456)">Projected white</article>
 <article id="workflow-explicit" class="feature-grid__item feature-grid__item--explicit-light-background" style="background:light-dark(#112233,#445566)">Explicit</article>
 <article id="workflow-dark-only" class="feature-grid__item" style="--fg-appearance-background:${onlyDark('#123456')};background:${onlyDark('#123456')}">Dark only</article>
 </section>
 <div id="empty-container" style="background-color:${onlyDark('#123456')}">Container</div>
 <article class="table-option" style="--theme-text:${onlyDark('var(--cms-appearance-text)')};background:${onlyDark('#123456')}">Option</article>
 <section class="benri-faq" style="--faq-item-background:${onlyDark('#123456')}"><div class="faq-probe">FAQ</div></section>
 <section class="benri-features feature-grid feature-grid--bg-color feature-grid--custom-appearance" style="--fg-bg-color:${onlyDark('#123456')}">Grid</section>
 </body></html>`;
 await send('Page.setDocumentContent',{frameId:(await send('Page.getFrameTree')).frameTree.frame.id,html:toggleHtml});
 assert.equal(await starterStyle('#workflow-legacy','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#workflow-white','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#workflow-chosen-white','background-color'),'rgb(255, 255, 255)');
 assert.equal(await starterStyle('#workflow-chosen-white-no-switch','background-color'),'rgb(255, 255, 255)');
 assert.equal(await starterStyle('#workflow-explicit','background-color'),'rgb(17, 34, 51)');
 assert.equal(await starterStyle('#workflow-dark-only','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#empty-container','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('.table-option','background-color'),'rgb(171, 205, 239)');
 assert.equal(await starterStyle('.table-option','color'),'rgb(248, 250, 252)');
 assert.equal(await starterStyle('.faq-probe','background-color'),'rgb(15, 23, 42)');
 assert.equal(await starterStyle('.feature-grid','background-color'),'rgb(51, 65, 85)');
 await evaluate(`document.documentElement.dataset.cmsAppearance='dark'`);
 for (const selector of ['#empty-container','.table-option','.faq-probe','.feature-grid']) {
   assert.equal(await starterStyle(selector,'background-color'),'rgb(18, 52, 86)',selector);
 }
 assert.equal(await starterStyle('.table-option','color'),'rgb(248, 250, 252)');
 assert.equal(await starterStyle('#workflow-legacy','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#workflow-white','background-color'),'rgb(18, 52, 86)');
 assert.equal(await starterStyle('#workflow-chosen-white','background-color'),'rgb(18, 52, 86)');
 assert.equal(await starterStyle('#workflow-explicit','background-color'),'rgb(68, 85, 102)');
 assert.equal(await starterStyle('#workflow-dark-only','background-color'),'rgb(18, 52, 86)');
 await evaluate(`delete document.documentElement.dataset.cmsAppearance`);
 assert.equal(await starterStyle('#workflow-legacy','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#workflow-white','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#workflow-chosen-white','background-color'),'rgb(255, 255, 255)');
 assert.equal(await starterStyle('#workflow-chosen-white-no-switch','background-color'),'rgb(255, 255, 255)');
 assert.equal(await starterStyle('#workflow-explicit','background-color'),'rgb(17, 34, 51)');
 assert.equal(await starterStyle('#workflow-dark-only','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('#empty-container','background-color'),'rgba(0, 0, 0, 0)');
 assert.equal(await starterStyle('.faq-probe','background-color'),'rgb(15, 23, 42)');
 console.log('Section appearance isolated browser fixture passed: switch gating, actual canvas computed colors, theme/custom dark, independent light edits, switch removal, EN/PL, narrow sidebar and Benri starter per-field override precedence. Mock render transport; no live storage proof. Artifacts: '+temporaryDir);
} catch(error) {
 process.stderr.write(await evaluate('document.body.innerText')+'\n');
 throw new Error(error.message+'\n'+chromeError,{cause:error});
} finally { chrome.kill('SIGTERM'); }
