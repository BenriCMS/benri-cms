import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-media-library-e2e-'));
const output = buildSync({ entryPoints: [join(builderDir, 'scripts/fixtures/media-library.tsx')], bundle: true, format: 'iife', write: false, outdir: temporaryDir, define: { 'process.env.NODE_ENV': '"development"' } }).outputFiles;
const js = output.find(file => file.path.endsWith('.js')).text;
const css = output.find(file => file.path.endsWith('.css')).text;
writeFileSync(join(temporaryDir, 'app.js'), js);
writeFileSync(join(temporaryDir, 'index.html'), '<!doctype html><html><head><style>'+css+'</style></head><body><div id="app"></div><script src="app.js"></script></body></html>');
// Use CDP pipes so the test server does not need a local port.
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
const delay=()=>evaluate('new Promise(resolve=>setTimeout(resolve,250))');
try{
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  ({sessionId}=await send('Target.attachToTarget',{targetId,flatten:true}));
  const click = label => evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b)throw Error('Missing button');b.click()})()`);
  const open = name => evaluate(`document.querySelector('[aria-label="Preview ${name}"]').click()`);
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width:1280,height:1000,deviceScaleFactor:1,mobile:false });
  await send('Page.navigate',{url: 'file://' + join(temporaryDir, 'index.html')});
  await waitFor('document.querySelectorAll(".media-library-card").length===4');
  check(await evaluate('document.body.textContent.includes("Usage locations: 1")'), 'Shows usage count on card');
  await open('used.svg');
  await waitFor('document.querySelector(".media-library-preview")?.naturalWidth===1200');
  check(await evaluate('document.querySelector(".media-library-preview").getBoundingClientRect().width > document.querySelector(".media-library-thumbnail").getBoundingClientRect().width'), 'Larger uncropped preview');
  check(await evaluate('document.querySelector(".media-library-usage").textContent.includes("Home (/)")'), 'Lists actual usage location');
  check(await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Delete image").disabled'), 'Used image cannot be deleted');
  await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await waitFor('!document.querySelector(".media-library-preview")');
  check(await evaluate('document.activeElement?.getAttribute("aria-label") === "Preview used.svg"'), 'Escape closes preview and restores focus');
  await open('unused.svg'); await waitFor('document.querySelector(".media-library-preview")');
  await click('Delete image'); await waitFor('document.querySelector(".media-library-delete-confirm")');
  await click('Cancel'); await waitFor('!document.querySelector(".media-library-delete-confirm")');
  check(await evaluate("window.deletes")===0, 'Cancel keeps image without DELETE request');
  await click('Delete image'); await delay(); await click('Delete permanently');
  await waitFor('document.querySelectorAll(".media-library-card").length===3 && !document.querySelector(".media-library-preview")');
  check(await evaluate("window.deletes")===1, 'Confirmed deletion removes gallery item');
  await open('changed.svg'); await waitFor('document.querySelector(".media-library-preview")');
  await click('Delete image'); await delay(); await click('Delete permanently');
  await waitFor('document.querySelector(".media-library-usage")?.textContent.includes("New page")');
  check(await evaluate('document.querySelector("[role=alert]").textContent.includes("in use")'), 'Concurrent reference shows conflict and refreshed usage');
  await click('Close'); await delay();
  await open('failure.svg'); await waitFor('document.querySelector(".media-library-preview")');
  await click('Delete image'); await delay(); await click('Delete permanently');
  await waitFor('document.querySelector("[role=alert]")?.textContent.includes("Could not delete")');
  check(await evaluate('document.querySelectorAll(".media-library-card").length===3'), 'Failed deletion preserves item');
  await click('Cancel'); await click('Close'); await delay();
  await send('Emulation.setDeviceMetricsOverride', { width:390,height:844,deviceScaleFactor:1,mobile:true });
  await open('used.svg'); await waitFor('document.querySelector(".media-library-preview")');
  check(await evaluate('document.documentElement.scrollWidth <= 390 && document.querySelector(".ui-modal").getBoundingClientRect().width <= 390'), 'Preview fits mobile viewport');
  console.log(JSON.stringify({ assertions, failures }, null, 2));
  if(failures.length) process.exitCode=1;
} finally { chrome.kill(); }
