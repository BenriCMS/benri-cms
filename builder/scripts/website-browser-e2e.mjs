import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

// Operates only on an explicitly configured local website installation. It
// creates the first administrator if needed, then exercises the real editor's
// save path without changing authored content. Credentials never reach stdout.
const options = {
  baseUrl: 'http://benri.localhost:8180',
  docsUrl: 'http://docs.benri.localhost:8181',
  artifacts: mkdtempSync(join(tmpdir(), 'benri-website-browser-')),
};
for (let index = 2; index < process.argv.length; index += 1) {
  const flag = process.argv[index];
  if (flag === '--skip-docs') options.skipDocs = true;
  else if (flag === '--capture-only') options.captureOnly = true;
  else {
    const key = {
      '--credentials': 'credentials', '--base-url': 'baseUrl',
      '--docs-url': 'docsUrl', '--artifacts': 'artifacts',
      '--capture-editor': 'captureEditor',
    }[flag];
    assert.ok(key && process.argv[index + 1], `Unknown or incomplete option: ${flag}`);
    options[key] = process.argv[++index];
  }
}
const localUrl = (value) => {
  const url = new URL(value);
  assert.ok(['http:', 'https:'].includes(url.protocol), 'Use HTTP(S) local URLs');
  assert.ok(url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname.endsWith('.localhost'), 'This fixture only operates on localhost');
  assert.ok(!url.username && !url.password && url.pathname === '/' && !url.search && !url.hash, 'Use an origin without credentials or a path');
  return url.origin;
};
options.baseUrl = localUrl(options.baseUrl);
options.docsUrl = localUrl(options.docsUrl);
assert.ok(!options.captureOnly || options.captureEditor, '--capture-only requires --capture-editor PATH');
assert.ok(typeof options.credentials === 'string' && isAbsolute(options.credentials), 'Pass --credentials with an absolute path to the private local admin JSON file');
const credentialInfo = lstatSync(options.credentials);
assert.ok(credentialInfo.isFile() && !credentialInfo.isSymbolicLink(), 'Credentials must be a regular file');
assert.equal(credentialInfo.mode & 0o077, 0, 'Credential file must be private (0600)');
const credentials = JSON.parse(readFileSync(options.credentials, 'utf8'));
assert.ok(typeof credentials.email === 'string' && credentials.email.includes('@'), 'Credential file needs an email');
assert.ok(typeof credentials.password === 'string' && credentials.password.length >= 12, 'Credential file needs a strong password');
mkdirSync(options.artifacts, { recursive: true });

const chrome = spawn(process.env.CHROME_BIN || '/usr/bin/google-chrome', [
  '--headless=new', '--no-sandbox', '--disable-gpu', '--remote-debugging-pipe',
  `--user-data-dir=${join(options.artifacts, 'browser-profile')}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
const pending = new Map();
const requests = new Map();
const responses = [];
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
      requests.set(message.params.requestId, { method: message.params.request.method, url: message.params.request.url });
    } else if (message.method === 'Network.responseReceived') {
      responses.push({ ...requests.get(message.params.requestId), status: message.params.response.status });
    } else if (message.method === 'Page.javascriptDialogOpening') {
      dialogOpened = true;
      void send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {});
    }
  }
});
const send = (method, params = {}) => new Promise((resolveCall, reject) => {
  const id = ++sequence;
  const timer = setTimeout(() => { pending.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 30000);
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
  const passed = await evaluate(`new Promise(resolve=>{const start=Date.now();const tick=()=>{try{if(${condition})return resolve(true);}catch{}if(Date.now()-start>${timeout})return resolve(false);setTimeout(tick,75);};tick();})`);
  assert.ok(passed, label);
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
  const result = await evaluate(`(async()=>{const r=await fetch(${JSON.stringify(path)},{method:${JSON.stringify(method)},credentials:'same-origin',headers:{'Content-Type':'application/json'},${body === undefined ? '' : `body:JSON.stringify(${JSON.stringify(body)}),`}});return {ok:r.ok,status:r.status,data:r.ok?await r.json():null};})()`);
  assert.ok(result.ok, `${method} ${path} returns success (HTTP ${result.status})`);
  return result.data;
};
const screenshot = async path => {
  mkdirSync(dirname(path), { recursive: true });
  const result = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path, Buffer.from(result.data, 'base64'));
};
const editorReady = async () => {
  await waitFor('document.querySelector(".page-editor") && [...document.querySelectorAll("button")].some(b=>b.textContent.trim()==="Save Page"&&!b.disabled)', 'Real Builder editor is ready');
  await waitFor('[...document.querySelectorAll(".block-content-shadow-host")].some(host=>host.shadowRoot?.querySelector(".hero"))', 'Editor canvas renders the homepage hero');
  assert.ok(await evaluate('[...document.querySelectorAll(".block-content-shadow-host")].some(host=>/benri|Build freely|Host your way/i.test(host.shadowRoot?.textContent||""))'), 'Editor canvas contains the BenriCMS homepage');
};
try {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  ({ sessionId } = await send('Target.attachToTarget', { targetId, flatten: true }));
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('cms.admin-preferences.v1',JSON.stringify({language:'en',colorMode:'light'}));localStorage.setItem('cms-sidebar-collapsed','false');` });
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  stage = 'local administrator authentication';
  await navigate(options.baseUrl + '/admin/');
  const status = await api('/api/auth/status');
  if (status.setup_required) {
    assert.ok(!options.captureOnly, 'Set up the local website before capturing its editor');
    assert.ok(credentials.setup_token, 'Initial setup requires the generated setup token');
    await api('/api/auth/setup', 'POST', credentials);
  } else {
    await api('/api/auth/login', 'POST', { email: credentials.email, password: credentials.password });
  }
  const me = await api('/api/auth/me');
  assert.equal(me.user.role, 'admin', 'The local fixture account is an administrator');
  const list = await api('/api/pages');
  const homepage = (Array.isArray(list) ? list : list.items).find(page => page.path === '/');
  assert.ok(homepage?.id, 'A saved homepage exists');
  const before = await api('/api/pages/' + encodeURIComponent(homepage.id));
  stage = 'real editor save and reload';
  await navigate(`${options.baseUrl}/admin/pages/${encodeURIComponent(homepage.id)}`);
  await editorReady();
  if (!options.captureOnly) {
    const start = responses.length;
    await evaluate('[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Save Page"&&!b.disabled).click()');
    await waitNetwork(() => responses.slice(start).some(response => response.method === 'PUT' && new URL(response.url).pathname === '/api/pages/' + homepage.id && response.status >= 200 && response.status < 300), 'Builder sends a successful page-save request');
    assert.equal(dialogOpened, false, 'Saving does not show an error dialog');
    const saved = await api('/api/pages/' + encodeURIComponent(homepage.id));
    assert.equal(saved.path, before.path, 'Save preserves the homepage address');
    assert.equal(saved.layout.title, before.layout.title, 'Save preserves its title');
    assert.deepEqual(saved.layout.root, before.layout.root, 'Save preserves all authored homepage blocks');
    await send('Page.reload', { ignoreCache: true });
    await editorReady();
    const reopened = await api('/api/pages/' + encodeURIComponent(homepage.id));
    assert.deepEqual(reopened.layout, saved.layout, 'Saved layout persists after editor reload');
  }
  if (options.captureEditor) {
    stage = 'product screenshot';
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 760, deviceScaleFactor: 1, mobile: false });
    // Capture the real editing controls, with the current saved homepage. A
    // rendered title alone is insufficient: unstyled demo HTML also has one.
    await waitFor(`(() => {
      const hosts = [...document.querySelectorAll('.block-content-shadow-host')];
      const hero = hosts.find(host => host.shadowRoot?.querySelector('.hero'));
      const title = hero?.shadowRoot.querySelector('.hero__title');
      const section = hero?.shadowRoot.querySelector('.hero');
      return title && section && parseFloat(getComputedStyle(title).fontSize) >= 30 &&
        getComputedStyle(section).display === 'flex';
    })()`, 'Homepage hero styles load before the product capture');
    await evaluate(`document.querySelector('.page-editor-sidebar-toggle--outside')?.click()`);
    await waitFor('document.querySelector(".page-editor-sidebar--open .layers-node-label")', 'Page layers are visible');
    await evaluate(`[...document.querySelectorAll('.layers-node-label')]
      .find(label => label.textContent.trim() === 'Hero Section').closest('.layers-node-row').click()`);
    await waitFor('document.querySelector(".page-editor-sidebar--open #hero-settings-panel")', 'Hero component settings are visible in the capture');
    await evaluate(`(async () => {
      await document.fonts.ready;
      await Promise.all([...document.querySelectorAll('.block-content-shadow-host')]
        .flatMap(host => [...(host.shadowRoot?.querySelectorAll('img') || [])])
        .map(img => img.decode().catch(() => {})));
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    })()`);
    assert.ok(await evaluate(`(() => {
      const hero = [...document.querySelectorAll('.block-content-shadow-host')]
        .find(host => host.shadowRoot?.querySelector('.hero'));
      const title = hero.shadowRoot.querySelector('.hero__title').getBoundingClientRect();
      return title.left >= 0 && title.right <= innerWidth && title.top >= 0 && title.bottom <= innerHeight;
    })()`), 'The complete hero heading fits in the capture');
  }
  // Redact the generated account email from the product screenshot only.
  await evaluate(`document.querySelectorAll('.admin-account-copy strong').forEach(e=>{e.dataset.captureVisibility=e.style.visibility;e.style.visibility='hidden';});`);
  await screenshot(join(options.artifacts, 'editor.png'));
  if (options.captureEditor) await screenshot(resolve(options.captureEditor));
  await evaluate(`document.querySelectorAll('[data-capture-visibility]').forEach(e=>{e.style.visibility=e.dataset.captureVisibility;delete e.dataset.captureVisibility;});`);
  if (options.captureOnly) {
    console.log(`Read-only product capture saved to ${resolve(options.captureEditor)}`);
    process.exitCode = 0;
  } else {
    console.log('Authenticated editor save/reload and screenshot passed.');

    for (const width of [1440, 390]) {
      stage = `published homepage at ${width}px`;
      await send('Emulation.setDeviceMetricsOverride', { width, height: 1000, deviceScaleFactor: 1, mobile: width < 600 });
      await navigate(options.baseUrl + '/');
      await waitFor('document.querySelector(".navbar__logo") && document.querySelector(".hero") && document.querySelector("[data-faq-trigger]")', 'Published navbar, hero and FAQ render');
      const state = await evaluate(`(()=>{const visible=e=>!!e&&e.getBoundingClientRect().width>0&&e.getBoundingClientRect().height>0&&getComputedStyle(e).display!=='none'&&getComputedStyle(e).visibility!=='hidden';return {logo:visible(document.querySelector('.navbar__logo')),toggle:visible(document.querySelector('.navbar__mobile-toggle')),links:[...document.querySelectorAll('a[href]')].map(e=>e.href),overflow:document.documentElement.scrollWidth>document.documentElement.clientWidth+2,heading:document.querySelector('h1')?.textContent||''};})()`);
      assert.ok(state.logo, 'Published logo is visible');
      assert.ok(state.heading.trim(), 'Published homepage has a heading');
      assert.equal(state.overflow, false, 'The viewport has no horizontal page overflow');
      assert.ok(state.links.some(link => link === options.docsUrl || link.startsWith(options.docsUrl + '/')), 'Navigation links to the running documentation');
      await screenshot(join(options.artifacts, `homepage-${width}.png`));
      if (width < 600) {
        assert.ok(state.toggle, 'Mobile navigation toggle is visible');
        await evaluate(`document.querySelector('.navbar__mobile-toggle').click()`);
        await waitFor(`document.querySelector('.navbar__mobile-menu')?.classList.contains('navbar__mobile-menu--open')`, 'Mobile menu opens');
        assert.ok(await evaluate(`document.querySelectorAll('.navbar__mobile-nav a').length>0`), 'Mobile menu contains links');
        await screenshot(join(options.artifacts, 'mobile-navigation.png'));
        await evaluate(`document.querySelector('.navbar__mobile-toggle').click()`);
      }
      await evaluate(`(()=>{const button=document.querySelector('[data-faq-trigger]');button.scrollIntoView({block:'center'});button.click();})()`);
      await waitFor(`document.querySelector('[data-faq-trigger]')?.getAttribute('aria-expanded')==='true'`, 'FAQ opens');
      assert.ok(await evaluate(`(()=>{const t=document.querySelector('[data-faq-trigger]');return !document.getElementById(t.getAttribute('aria-controls')).hidden;})()`), 'Expanded FAQ answer is visible');
      console.log(`Published ${width}px navigation, layout and FAQ passed.`);
    }

    if (!options.skipDocs) {
      stage = 'documentation search and mobile navigation';
      await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
      await navigate(options.docsUrl + '/');
      await waitFor('document.querySelector("#docs-search")', 'Documentation search loads');
      await evaluate(`(()=>{const input=document.querySelector('#docs-search');input.value='PostgreSQL';input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
      await waitFor('document.querySelectorAll("#search-results a").length>0', 'Documentation search returns guides');
      const result = await evaluate(`(async()=>{const link=document.querySelector('#search-results a');return {url:link.href,status:(await fetch(link.href)).status};})()`);
      assert.equal(new URL(result.url).origin, options.docsUrl, 'Search remains on the docs origin');
      assert.equal(result.status, 200, 'A search result opens a real article');
      await screenshot(join(options.artifacts, 'documentation-search.png'));
      await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 1000, deviceScaleFactor: 1, mobile: true });
      await navigate(options.docsUrl + '/');
      await waitFor('document.querySelector(".mobile-navigation") && !document.querySelector(".mobile-navigation").open', 'Mobile documentation navigation starts collapsed');
      await evaluate(`document.querySelector('.mobile-navigation summary').click()`);
      await waitFor('document.querySelector(".mobile-navigation").open', 'Mobile documentation navigation opens');
      await screenshot(join(options.artifacts, 'documentation-mobile.png'));
      console.log('Documentation search, article links and mobile navigation passed.');
    }
    console.log(`Website browser acceptance passed. Artifacts: ${options.artifacts}`);
  }
} catch (error) {
  console.error(`Website acceptance failed during ${stage}: ${error.message}`);
  process.exitCode = 1;
} finally {
  chrome.kill();
}
