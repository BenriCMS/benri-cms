import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

// Exercises the real loopback trial service and its isolated Builder instance.
// A reused artifacts directory also checks browser recovery after app restart.
const options = {artifacts: mkdtempSync(join(tmpdir(), 'benri-trial-browser-')), language: 'en'};
for (let index = 2; index < process.argv.length; index += 2) {
  const key = {'--artifacts':'artifacts', '--language':'language', '--max-open-ms':'maxOpenMs'}[process.argv[index]];
  assert.ok(key && process.argv[index + 1], 'Pass --artifacts PATH or --language en|pl');
  options[key] = process.argv[index + 1];
}
assert.ok(['en', 'pl'].includes(options.language));
mkdirSync(options.artifacts, {recursive:true});

const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-pipe',
  `--user-data-dir=${join(options.artifacts, 'browser-profile')}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
const pending = new Map();
const requests = new Map();
const responses = [];
let csrfToken = '';
let sequence = 0, sessionId, buffer = '', chromeError = '', stage = 'browser startup', dialogOpened = false;
const failPending = (error) => {
  for (const task of pending.values()) { clearTimeout(task.timer); task.reject(error); }
  pending.clear();
};
chrome.stderr.on('data', chunk => { chromeError += String(chunk); });
chrome.on('error', failPending);
chrome.on('exit', code => failPending(new Error(`Chrome exited (${code}): ${chromeError.slice(-800)}`)));
chrome.stdio[3].on('error', failPending);
chrome.stdio[4].on('error', failPending);
chrome.stdio[4].on('data', chunk => {
  buffer += String(chunk);
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
    const task = pending.get(message.id);
    if (task) {
      pending.delete(message.id); clearTimeout(task.timer);
      message.error ? task.reject(new Error(message.error.message || 'DevTools request failed')) : task.resolve(message.result);
    } else if (message.method === 'Network.requestWillBeSent') {
      requests.set(message.params.requestId, { method: message.params.request.method, url: message.params.request.url, started: message.params.timestamp });
    } else if (message.method === 'Network.responseReceived') {
      responses.push({ ...requests.get(message.params.requestId), status: message.params.response.status, elapsed: message.params.timestamp - requests.get(message.params.requestId)?.started });
    } else if (message.method === 'Page.javascriptDialogOpening') {
      dialogOpened = true;
      void send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    }
  }
});
const send = (method, params = {}) => new Promise((resolveCall, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 270000);
  pending.set(id, { resolve: resolveCall, reject, timer });
  chrome.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0');
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  // Avoid dumping expression/exceptionDetails: authentication expressions carry
  // secrets in memory, and DevTools may echo their source in an error object.
  if (result.exceptionDetails) throw new Error('Browser evaluation failed');
  return result.result.value;
};
const waitFor = async (condition, label, timeout = 30000) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try { if (await evaluate(`Boolean(${condition})`)) return; }
    catch { /* The direct flow crosses origins while opening the editor. */ }
    await new Promise(resolveCall => setTimeout(resolveCall, 75));
  }
  throw new Error(label);
};
const waitNetwork = async (condition, label) => {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    if (condition()) return;
    await new Promise(resolveCall => setTimeout(resolveCall, 75));
  }
  throw new Error(label);
};
const navigate = async url => {
  await send('Page.navigate', { url });
  const expected = new URL(url);
  await waitFor(`document.readyState === "complete" && location.origin === ${JSON.stringify(expected.origin)} && location.pathname === ${JSON.stringify(expected.pathname)}`, 'Requested document finishes loading');
};
const api = async (path, method = 'GET', body) => {
  const result = await evaluate(`(async()=>{const r=await fetch(${JSON.stringify(path)},{method:${JSON.stringify(method)},credentials:'same-origin',headers:{'Content-Type':'application/json','X-CSRF-Token':${JSON.stringify(csrfToken)}},${body === undefined ? '' : `body:JSON.stringify(${JSON.stringify(body)}),`}});return {ok:r.ok,status:r.status,data:r.ok?await r.json():null};})()`);
  assert.ok(result.ok, `${method} ${path} returns success (HTTP ${result.status})`);
  return result.data;
};
const screenshot = async path => {
  mkdirSync(dirname(path), { recursive: true });
  const result = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path, Buffer.from(result.data, 'base64'));
};
const editorReady = async () => {
  await waitFor('document.querySelector(".page-editor") && [...document.querySelectorAll("button")].some(b=>["Save Page","Zapisz stronę"].includes(b.textContent.trim())&&b.disabled)', 'Real Builder editor is ready');
  await waitFor('[...document.querySelectorAll(".block-content-shadow-host")].some(host=>host.shadowRoot?.querySelector(".hero"))', 'Editor canvas renders the homepage hero');
  assert.ok(await evaluate('[...document.querySelectorAll(".block-content-shadow-host")].some(host=>/benri|Build freely|Host your way/i.test(host.shadowRoot?.textContent||""))'), 'Editor canvas contains the BenriCMS homepage');
};
try {
  const { targetId } = await send('Target.createTarget', {url:'about:blank'});
  ({sessionId} = await send('Target.attachToTarget', {targetId, flatten:true}));
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', {source:`if(location.hostname==='app.benri.localhost')localStorage.setItem('benri.trial.language',${JSON.stringify(options.language)});`});
  await send('Emulation.setDeviceMetricsOverride', {width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  stage='direct demo editor entry';
  await send('Page.navigate',{url:'http://app.benri.localhost:8182/'});
  await waitFor('location.pathname.startsWith("/admin/pages/") && document.querySelector(".page-editor")', 'The demo opens directly in its editor',240000);
  await editorReady();
  const editorUrl=await evaluate('location.href');
  const status=await api('/api/auth/status');
  assert.ok(status.demo);
  assert.ok(await evaluate('document.querySelector(".demo-notice")?.textContent.includes('+JSON.stringify(options.language==='pl'?'nie zostaną zapisane':"won't be saved")+')'));
  assert.equal(await evaluate('document.querySelector(".demo-notice a").href'),'http://benri.localhost:8180/');
  const me=await api('/api/auth/me'); csrfToken=me.csrf_token;
  const pages=await api('/api/pages');
  const page=(Array.isArray(pages)?pages:pages.items).find(page=>page.path==='/');
  const before=await api('/api/pages/'+page.id);
  const elementsBefore=await api('/api/site-elements');
  stage='Cloud launch signup';
  assert.ok(await evaluate('document.querySelector(".demo-cloud-info").textContent.includes("BenriCMS Cloud")'));
  assert.ok(await evaluate('document.querySelector(".demo-notice strong").textContent.includes('+JSON.stringify(options.language==='pl'?'To jest demo':'This is a demo')+')'));
  await evaluate('document.querySelector(".demo-notice-actions button").click()');
  await waitFor('document.querySelector(".demo-launch-signup")','Launch mailing-list dialog opens');
  await waitFor('!document.querySelector(".ui-modal-overlay[data-entering]")','The signup dialog finishes opening');
  await screenshot(join(options.artifacts,'cloud-launch-signup.png'));
  const signupEmail='qa+launch-'+options.language+'@benri.invalid';
  await evaluate(`(()=>{const input=document.querySelector('#demo-launch-email');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(signupEmail)});input.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.demo-launch-consent input').click();})()`);
  await evaluate('document.querySelector(".demo-launch-signup").requestSubmit()');
  await waitFor('document.querySelector(".demo-launch-success")','A real cross-origin signup succeeds');
  await evaluate('document.querySelector(".demo-launch-success button").click()');
  await waitFor('!document.querySelector(".demo-launch-success")','The visitor can keep exploring the same demo');
  assert.deepEqual((await api('/api/pages/'+page.id)).layout,before.layout);
  stage='unsaved changes and popup preview';
  await waitFor('document.querySelector("#page-browser-title")', 'Page metadata is editable');
  const title=options.language==='pl'?'Mój niezapisany podgląd':'My unsaved preview';
  await evaluate(`(()=>{const input=document.querySelector('#page-browser-title');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(title)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  const start=responses.length;
  await evaluate(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'s',ctrlKey:true,bubbles:true,cancelable:true}))`);
  await evaluate(`[...document.querySelectorAll('.page-editor-header-right button')].find(button=>/Preview|Podgląd/.test(button.textContent)).click()`);
  await waitFor(`document.querySelector('.preview-modal-iframe')?.contentDocument?.title===${JSON.stringify(title)}`, 'Popup preview includes the current unsaved edit');
  assert.ok(await evaluate('!!document.querySelector(".preview-modal-actions button:disabled")'), 'Open in new tab is disabled');
  assert.equal(await evaluate('document.querySelectorAll(".preview-modal-actions a").length'),0);
  assert.equal(await evaluate('document.querySelector(".preview-modal-iframe").getAttribute("src")'),null);
  assert.ok(!responses.slice(start).some(r=>['PUT','POST','DELETE'].includes(r.method)&&/^\/api\/(pages|site-elements)/.test(new URL(r.url).pathname)), 'Preview and Save shortcut do not save anything');
  assert.deepEqual((await api('/api/pages/'+page.id)).layout,before.layout);
  assert.deepEqual(await api('/api/site-elements'),elementsBefore);
  assert.equal(dialogOpened,false);
  await screenshot(join(options.artifacts,'demo-popup-preview.png'));
  await evaluate(`document.querySelectorAll('.preview-modal-actions button')[1].click()`);

  stage='server save protection';
  const denied=await evaluate(`(async()=>{const r=await fetch('/api/pages/'+${JSON.stringify(page.id)},{method:'PUT',headers:{'Content-Type':'application/json','X-CSRF-Token':${JSON.stringify(csrfToken)}},body:JSON.stringify({layout:${JSON.stringify(before.layout)}})});return r.status;})()`);
  assert.equal(denied,403,'The demo backend rejects direct page saves');
  assert.equal(await evaluate(`(async()=>{const r=await fetch('/api/preview/'+${JSON.stringify(page.id)});return r.status;})()`),403,'A demo preview cannot be opened through a standalone URL');
  await send('Page.reload',{ignoreCache:true}); await editorReady();
  assert.equal(await evaluate('document.querySelector("#page-browser-title").value'),before.layout.browser_title||'','Refresh discards the unsaved edit');
  await screenshot(join(options.artifacts,'demo-editor-desktop.png'));
  await send('Emulation.setDeviceMetricsOverride',{width:390,height:1000,deviceScaleFactor:1,mobile:true});
  await send('Page.reload',{ignoreCache:true}); await editorReady();
  await waitFor(`(()=>{const box=document.querySelector('.demo-notice a').getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.height>0;})()`,'Back to BenriCMS remains visible on mobile');
  await waitFor(`(()=>{const box=[...document.querySelectorAll('.page-editor-header-right button')].find(button=>/Preview|Podgląd/.test(button.textContent)).getBoundingClientRect();return box.left>=0&&box.right<=innerWidth;})()`,'Popup Preview remains visible on mobile');
  await screenshot(join(options.artifacts,'demo-editor-mobile.png'));
  assert.equal(await evaluate('document.documentElement.scrollWidth>document.documentElement.clientWidth+2'),false);

  stage='demo appearance and admin preferences';
  await evaluate('document.querySelector(".page-editor-sidebar-icon-button").click()');
  await waitFor('document.querySelector(".settings--embedded .site-palette-row")','The demo exposes theme, colors and font controls');
  await screenshot(join(options.artifacts,'demo-appearance-controls.png'));
  await navigate(new URL(editorUrl).origin+'/admin/settings/admin?section=users');
  await waitFor('document.querySelector(".admin-choice-grid")','Demo admin settings show browser-local preferences');
  assert.equal(await evaluate('document.querySelectorAll(".admin-settings-navigation button").length'),1);
  assert.equal(await evaluate('!!document.querySelector(".user-table")'),false);
  await evaluate('document.querySelector(".admin-theme-preview--dark").closest("button").click()');
  await waitFor('document.documentElement.dataset.adminTheme === "dark"','Dark admin mode applies');
  await screenshot(join(options.artifacts,'demo-admin-dark.png'));
  await evaluate('document.querySelector(".admin-theme-preview--light").closest("button").click()');
  await waitFor('document.documentElement.dataset.adminTheme === "light"','Light admin mode applies');
  const usersBefore=await api('/api/auth/users');
  for (const [path,body] of [
    ['/api/auth/users',{email:'qa+blocked-user@benri.invalid',role:'editor'}],
    ['/api/auth/users/demo-fixture/invitation',{}],
  ]) {
    assert.equal(await evaluate(`(async()=>{const r=await fetch(${JSON.stringify(path)},{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':${JSON.stringify(csrfToken)}},body:JSON.stringify(${JSON.stringify(body)})});return r.status;})()`),403,'The demo backend rejects account creation and invitations');
  }
  assert.deepEqual(await api('/api/auth/users'),usersBefore,'Blocked invitations leave the user list unchanged');
  await screenshot(join(options.artifacts,'demo-admin-preferences.png'));
  await navigate(new URL(editorUrl).origin+'/admin/settings/admin?section=audit');
  await waitFor('document.querySelector(".admin-settings-page")','Admin Settings loads');
  assert.equal(await evaluate('/Audit log|Dziennik audytu|SMTP|Email delivery|Dostarczanie e-mail/.test(document.querySelector(".admin-settings-page").textContent)'),false);
  await navigate(new URL(editorUrl).origin+'/admin/settings/admin?section=email');
  await waitFor('document.querySelector(".admin-settings-page")','Removed email section falls back to preferences');
  assert.equal(await evaluate('!!document.querySelector(".email-delivery-settings,.audit-log-settings")'),false);
  await evaluate('document.querySelector(".demo-notice a").click()');
  await waitFor(`location.origin==='http://benri.localhost:8180' && document.querySelector('.hero')`,'Back to BenriCMS opens the product website');
  console.log(`Demo ${options.language}: Cloud launch signup, disabled Save, demo notice, unsaved popup preview, API save denial, page appearance controls, admin light/dark mode, API user/invitation protection, discarded edits and Back to BenriCMS passed. Artifacts: ${options.artifacts}`);
} catch(error) {
  console.error(`Demo acceptance failed during ${stage}: ${error.message}`);
  process.exitCode=1;
} finally { chrome.kill(); }
