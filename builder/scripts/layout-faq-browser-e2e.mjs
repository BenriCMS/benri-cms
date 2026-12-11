import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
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
const rootDir = resolve(builderDir, '..');
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-layout-faq-e2e-'));
const faqDir = join(rootDir, 'plugins/faq');
const result = spawnSync('cargo', ['build', '--quiet', '--manifest-path', join(faqDir, 'Cargo.toml'), '--example', 'render_fixture'], { encoding: 'utf8' });
assert.equal(result.status, 0, result.stderr);
const render = data => {
  const result = spawnSync(join(faqDir, 'target/debug/examples/render_fixture'), [JSON.stringify(data)], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout;
};
const output = (await build({ entryPoints: [join(builderDir, 'scripts/fixtures/layout-faq-editing.tsx')], bundle: true, format: 'iife', write: false, outdir: temporaryDir, define: { 'process.env.NODE_ENV': '"development"' }, plugins:[{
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
const pluginCss = readFileSync(join(rootDir, 'themes/default/plugin_styles/faq.css'), 'utf8');
// Use local fixture files and CDP pipes without a listening socket.
const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', ['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-pipe','--user-data-dir='+join(temporaryDir,'profile'),'about:blank'], {stdio:['ignore','ignore','pipe','pipe','pipe']});
const failures=[];
let assertions=0;
const check=(condition,message)=>{assertions++;if(!condition)failures.push(message);};
let sequence=0, sessionId;
const pending=new Map();
let buffer='';
chrome.stdio[4].on('data', chunk=>{
  buffer+=String(chunk);
  let end;
  while((end=buffer.indexOf('\0'))>=0){
    const message=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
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
const delay = () => evaluate('new Promise(resolve=>setTimeout(resolve,250))');
const mouse = (type,x,y) => send('Input.dispatchMouseEvent', {type,x,y,button:type==='mouseMoved'?'none':'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
const rect = selector => evaluate(`(()=>{const r=getFaqShadow().querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}})()`);
const data = () => evaluate('currentRoot.children[0].data');
try {
  const {targetId} = await send('Target.createTarget', {url:'about:blank'});
  ({sessionId} = await send('Target.attachToTarget', {targetId,flatten:true}));
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {width:1400,height:1100,deviceScaleFactor:1,mobile:false});
  const fixture = { root: { id:'root', type:'container', flex:{flexDirection:'column'}, children:[{
    id:'faq', type:'block', plugin:'faq', data:{ heading:'FAQ regression', initial_state:'selected', allow_multiple:true,
      items:[{question:'First question', answer:'<p>First <strong>formatted</strong> answer.</p>', category:'', initially_open:true},
        {question:'Second question', answer:'<p>Second answer.</p>', initially_open:true}]
    }
  }] } };
  fixture.html = render(fixture.root.children[0].data);
  fixture.css = pluginCss;
  writeFileSync(join(temporaryDir,'app.js'), js);
  writeFileSync(join(temporaryDir,'index.html'), '<!doctype html><html><head><style>'+css+'body{margin:30px}#app{width:700px}</style></head><body><div id="app"></div><script>window.fixture='+JSON.stringify(fixture).replaceAll('<','\\u003c')+'</script><script src="app.js"></script></body></html>');
  await send('Page.navigate', {url:'file://' + join(temporaryDir,'index.html')});
  await waitFor('getFaqShadow()?.querySelector("[data-faq-edit=answer]")');
  const click = async selector => {
    const r = await rect(selector);
    await mouse('mousePressed',r.x+r.width/2,r.y+r.height/2);
    await mouse('mouseReleased',r.x+r.width/2,r.y+r.height/2);
    await evaluate('new Promise(resolve=>requestAnimationFrame(()=>resolve()))');
  };
  const answer = '[data-faq-item-index="0"] [data-faq-edit="answer"]';
  const question = '[data-faq-item-index="0"] [data-faq-edit="question"]';
  const key = key => send('Input.dispatchKeyEvent', {type:'keyDown', key});
  await click(question);
  // Selecting a block rebuilds its shadow DOM once; subsequent edits use that selected preview.
  await delay();
  await waitFor('getFaqShadow()?.querySelector("[data-faq-editor-control] [data-slot=button]")');
  check(await evaluate('[...getFaqShadow().querySelectorAll("[data-faq-editor-control] button")].every(button=>button.dataset.slot === "button")'), 'Canvas buttons use shared primitives');
  check(await evaluate('getFaqShadow().querySelector("[data-faq-editor-control] select").dataset.slot === "native-select"'), 'Category field uses shared select');
  await click(answer);
  await waitFor('getFaqShadow()?.querySelector("[data-faq-edit=answer]")?.isContentEditable');
  check(await evaluate('getFaqShadow().querySelectorAll(".faq__item[data-faq-item-index]").length === 2'), 'Editing keeps both FAQ items visible');
  check(await evaluate('!document.querySelector(".faq-canvas-answer-editor, .ql-editor")'), 'Editing does not replace FAQ with rich text field');
  await send('Input.insertText', {text:' Added'});
  await key('Enter');
  await delay();
  check((await data()).items[0].answer.includes(' Added'), 'Enter saves answer');
  check((await data()).items[0].answer.includes('<strong>formatted</strong>'), 'Existing answer formatting survives');
  check((await data()).items[1].answer === '<p>Second answer.</p>', 'Other answers survive');
  const saved = (await data()).items[0].answer;
  await click(answer);
  await send('Input.insertText', {text:' cancelled'});
  await key('Escape');
  await delay();
  check((await data()).items[0].answer === saved, 'Escape cancels answer changes');
  await click(answer);
  await send('Input.insertText', {text:' blur saved'});
  await click(question);
  await delay();
  check((await data()).items[0].answer.includes(' blur saved'), 'Blur saves answer');
  await click(question);
  await send('Input.insertText', {text:' edited'});
  await key('Enter');
  await delay();
  check((await data()).items[0].question.includes(' edited'), 'Question still edits in place');
  await click('[data-faq-item-index="0"] [data-faq-editor-action="edit-answer"]');
  check(await evaluate('getFaqShadow().querySelector("[data-faq-edit=answer]").isContentEditable'), 'Edit answer action uses inline editor');
  await key('Escape');
  await evaluate('setEditingEnabled(false)');
  await delay();
  await click(answer);
  check(await evaluate('!getFaqShadow().querySelector("[data-faq-edit=answer]").isContentEditable'), 'Preview mode cannot edit answers');
  await evaluate('setEditingEnabled(true)');
  await delay();
  await waitFor('document.querySelector("[role=tablist]")');
  await evaluate('document.querySelector("[data-key=elements]").click()');
  await delay();
  check(await evaluate('!!document.querySelector("[role=tabpanel] [data-slot=button]")'), 'Elements sidebar uses shared controls');
  assert.deepEqual(failures, []);
  console.log(`FAQ LayoutCanvas browser regression: ${assertions} assertions passed`);
} catch (error) {
  throw new Error(`${error.message}\n${chromeError}`, {cause:error});
} finally {
  chrome.kill('SIGTERM');
}
