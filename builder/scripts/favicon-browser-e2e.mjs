import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { buildSync } = createRequire(require.resolve('vite'))('esbuild');
const builderDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const temporaryDir = mkdtempSync(join(tmpdir(), 'cms-favicon-e2e-'));
const output = buildSync({ entryPoints: [join(builderDir, 'scripts/fixtures/favicon.tsx')], bundle: true, format: 'iife', write: false, outdir: temporaryDir, define: { 'process.env.NODE_ENV': '"development"' } }).outputFiles;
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
try {
  const {targetId} = await send('Target.createTarget', {url:'about:blank'});
  ({sessionId} = await send('Target.attachToTarget', {targetId,flatten:true}));
  const click = label => evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.trim()===${JSON.stringify(label)});if(!b)throw Error('Missing button: '+${JSON.stringify(label)});b.click()})()`);
  const choose = async name => {
    await evaluate('document.querySelector(".media-picker__choose").click()');
    await waitFor('document.querySelectorAll(".media-picker__item").length===2');
    await evaluate(`document.querySelector('[title="${name}"]').click()`);
    await click('Use selected image');
    await waitFor('!document.querySelector(".media-picker-dialog")');
  };
  const setTitle = value => evaluate(`(()=>{const i=document.querySelector('input[maxlength="200"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`);
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Page.navigate', {url:'file://' + join(temporaryDir,'index.html')});
  await waitFor('document.querySelector("input")');
  await choose('wide.svg');
  check(await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent==="Save website identity").disabled===false'), 'Reselecting an existing source image enables conversion');
  await click('Save website identity');
  await waitFor('window.updates===1');
  check(await evaluate('window.generated.name === "favicon.ico" && window.generated.type === "image/x-icon"'), 'Uploads an actual ICO file');
  const details = await evaluate(`(async()=>{
    const bytes=new Uint8Array(window.generated.bytes), header=new DataView(bytes.buffer);
    const frames=[];
    for(let i=0;i<header.getUint16(4,true);i++){
      const entry=6+i*16, size=header.getUint8(entry), length=header.getUint32(entry+8,true), offset=header.getUint32(entry+12,true);
      const url=URL.createObjectURL(new Blob([bytes.slice(offset,offset+length)],{type:'image/png'}));
      const image=new Image();image.src=url;await image.decode();
      const c=document.createElement('canvas');c.width=c.height=size;const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
      frames.push({size,width:image.naturalWidth,height:image.naturalHeight,corner:ctx.getImageData(0,0,1,1).data[3],center:[...ctx.getImageData(size/2,size/2,1,1).data]});
      URL.revokeObjectURL(url);
    }
    const icoUrl=URL.createObjectURL(new Blob([bytes],{type:'image/x-icon'}));const icon=new Image();icon.src=icoUrl;await icon.decode();URL.revokeObjectURL(icoUrl);
    return {frames,iconWidth:icon.naturalWidth};
  })()`);
  check(JSON.stringify(details.frames.map(f=>f.size))==='[16,32,48]', 'Includes all favicon sizes');
  check(details.frames.every(f=>f.width===f.size && f.height===f.size && f.corner===0 && f.center[0]===255 && f.center[3]===255), 'Preserves proportions, color and transparent padding in real browser pixels');
  check(details.iconWidth===48, 'Browser decodes the ICO container');
  check(await evaluate('window.identity.favicon_url === "/uploads/generated-1.ico"'), 'Saves generated URL rather than source image');
  await evaluate('window.reloadSettings()');
  await waitFor('document.querySelector(".media-picker__preview img")?.getAttribute("src")==="/uploads/generated-1.ico"');
  check(true, 'Reload retains generated URL');
  await setTitle('Changed title');
  await click('Save website identity');
  await waitFor('window.updates===2');
  check(await evaluate('window.uploads===1 && window.identity.title==="Changed title"'), 'Title-only save preserves existing favicon without re-upload');
  await choose('broken.png');
  await click('Save website identity');
  await waitFor('document.querySelector("[role=alert]")?.textContent.includes("Could not create")');
  check(await evaluate('window.updates===2 && window.identity.favicon_url==="/uploads/generated-1.ico"'), 'Bad image keeps saved identity');
  await choose('wide.svg');
  await evaluate('window.failUpload=true');
  await click('Save website identity');
  await waitFor('document.querySelector("[role=alert]")?.textContent.includes("Could not create")');
  check(await evaluate('window.updates===2'), 'Upload failure does not save identity');
  await evaluate('document.querySelector(".media-picker__remove").click()');
  await click('Save website identity');
  await waitFor('window.updates===3');
  check(await evaluate('window.identity.favicon_url==="" && window.uploads===2'), 'Removing favicon works without conversion');
  const formats = await evaluate(`(async()=>{
    const canvas=document.createElement('canvas');canvas.width=80;canvas.height=120;
    const ctx=canvas.getContext('2d');ctx.fillStyle='blue';ctx.fillRect(0,0,80,120);
    const result=[];
    for(const type of ['image/png','image/jpeg','image/webp']){
      const file=await window.createFavicon(canvas.toDataURL(type));
      const bytes=new Uint8Array(await file.arrayBuffer());
      result.push({type,valid:bytes[2]===1 && bytes[4]===3 && file.type==='image/x-icon'});
    }
    const gif=await window.createFavicon('data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
    result.push({type:'image/gif',valid:gif.size>54});
    const ico=URL.createObjectURL(new Blob([new Uint8Array(window.generated.bytes)],{type:'image/x-icon'}));
    const converted=await window.createFavicon(ico);URL.revokeObjectURL(ico);
    result.push({type:'image/x-icon',valid:converted.size>54});
    return result;
  })()`);
  check(formats.every(format=>format.valid), 'Converts PNG, JPEG, WebP, GIF and existing ICO in addition to SVG');
  console.log(JSON.stringify({assertions,failures,frames:details.frames,formats},null,2));
  if(failures.length) process.exitCode=1;
} finally { chrome.kill(); }
