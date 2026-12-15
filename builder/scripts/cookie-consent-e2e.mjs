import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const targetUrl = process.env.COOKIE_E2E_URL || 'http://127.0.0.1:8080/';
const chromeBinary = process.env.CHROME_BIN || 'google-chrome';
const profile = mkdtempSync(join(tmpdir(), 'cms-cookie-e2e-'));
const chrome = spawn(chromeBinary, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-background-networking',
  '--remote-debugging-port=0',
  `--user-data-dir=${profile}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

const browserSocket = await new Promise((resolve, reject) => {
  const timeout = setTimeout(() => reject(new Error('Chrome DevTools endpoint did not start.')), 15000);
  chrome.once('error', reject);
  chrome.stderr.setEncoding('utf8');
  chrome.stderr.on('data', (chunk) => {
    const match = chunk.match(/DevTools listening on (ws:\/\/\S+)/);
    if (match) {
      clearTimeout(timeout);
      resolve(match[1]);
    }
  });
});

const port = new URL(browserSocket).port;
const target = await fetch(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(targetUrl)}`, {
  method: 'PUT',
}).then((response) => {
  if (!response.ok) throw new Error(`Could not create Chrome target: ${response.status}`);
  return response.json();
});

class CdpClient {
  constructor(url) {
    this.sequence = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.socket = new WebSocket(url);
  }

  async open() {
    if (this.socket.readyState === WebSocket.OPEN) return;
    await new Promise((resolve, reject) => {
      this.socket.addEventListener('open', resolve, { once: true });
      this.socket.addEventListener('error', reject, { once: true });
    });
  }

  send(method, params = {}) {
    const id = ++this.sequence;
    this.socket.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  on(method, listener) {
    const listeners = this.listeners.get(method) || [];
    listeners.push(listener);
    this.listeners.set(method, listeners);
  }

  once(method) {
    return new Promise((resolve) => {
      const listener = (params) => {
        this.listeners.set(method, (this.listeners.get(method) || []).filter((item) => item !== listener));
        resolve(params);
      };
      this.on(method, listener);
    });
  }

  handle(message) {
    const payload = JSON.parse(message.data);
    if (payload.id) {
      const pending = this.pending.get(payload.id);
      if (!pending) return;
      this.pending.delete(payload.id);
      if (payload.error) pending.reject(new Error(payload.error.message));
      else pending.resolve(payload.result);
      return;
    }
    for (const listener of this.listeners.get(payload.method) || []) listener(payload.params);
  }
}

const client = new CdpClient(target.webSocketDebuggerUrl);
client.socket.addEventListener('message', (message) => client.handle(message));

const evaluate = async (expression) => {
  const result = await client.send('Runtime.evaluate', {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
  return result.result.value;
};

const load = async () => {
  const loaded = client.once('Page.loadEventFired');
  await client.send('Page.navigate', { url: targetUrl });
  await loaded;
  await evaluate(`new Promise((resolve, reject) => {
    const started = Date.now();
    const check = () => {
      if (document.querySelector('#cms-cookie-consent')?.dataset.ready) resolve(true);
      else if (Date.now() - started > 5000) reject(new Error('Cookie banner did not initialize'));
      else setTimeout(check, 25);
    };
    check();
  })`);
};

const reload = async () => {
  const loaded = client.once('Page.loadEventFired');
  await client.send('Page.reload', { ignoreCache: true });
  await loaded;
};

const consent = () => evaluate(`(() => {
  const part = document.cookie.split('; ').find((value) => value.startsWith('cms_cookie_consent='));
  return part ? JSON.parse(decodeURIComponent(part.slice(part.indexOf('=') + 1))) : null;
})()`);

try {
  await client.open();
  await Promise.all([
    client.send('DOM.enable'),
    client.send('Page.enable'),
    client.send('Runtime.enable'),
    client.send('Network.enable'),
  ]);
  await client.send('Network.clearBrowserCookies');

  const requests = [];
  client.on('Network.requestWillBeSent', ({ request }) => requests.push(request.url));
  await load();

  assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').hidden`), false, 'first visit shows the banner');
  assert.equal(await evaluate(`window.__paletteExecuted`), undefined, 'legacy appearance markup never executes before consent');
  assert.equal(await evaluate(`!!document.getElementById('palette-escape')`), false, 'appearance CSS cannot create HTML elements');
  if (process.env.COOKIE_E2E_INHERITED_CONTRAST === '1') {
    assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').dataset.inheritTheme`), 'true');
    const checkContrast = async (label) => {
      const transitions = await evaluate(`Array.from(document.querySelectorAll('#cms-cookie-consent a, #cms-cookie-consent button.cms-consent__primary'), element => getComputedStyle(element).transitionProperty)`);
      assert(transitions.every(property => property === 'none'), `${label}: consent contrast updates must not inherit theme transitions: ${transitions}`);
      const ratios = await evaluate(`(() => {
        const root = document.querySelector('#cms-cookie-consent');
        const rgb = value => {
          const context = document.createElement('canvas').getContext('2d');
          context.fillStyle = value; context.fillRect(0, 0, 1, 1);
          return Array.from(context.getImageData(0, 0, 1, 1).data, channel => channel / 255);
        };
        const over = (color, base) => color.slice(0, 3).map((value, i) => value * color[3] + base[i] * (1 - color[3]));
        const luminance = color => color.map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4).reduce((sum, value, i) => sum + value * [.2126, .7152, .0722][i], 0);
        const ratio = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
        const surface = rgb(getComputedStyle(root.querySelector('.cms-consent__banner')).backgroundColor).slice(0, 3);
        return ['a', '[data-consent-action="accept"]', '[data-consent-action="save"]'].map(selector => {
          const style = getComputedStyle(root.querySelector(selector));
          const background = selector === 'a' ? surface : over(rgb(style.backgroundColor), surface);
          return ratio(over(rgb(style.color), background), background);
        });
      })()`);
      assert(ratios.every(value => value >= 4.5), `${label}: policy/Accept/Save contrast ${ratios}`);
    };
    await evaluate(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))`);
    await checkContrast('initial inherited short-hex palette');
    const previous = await evaluate(`({style:document.documentElement.getAttribute('style'),mode:document.documentElement.getAttribute('data-cms-appearance')})`);
    for (const [mode, primary, surface] of [
      ['light', '#fff', '#fff'], ['dark', '#000', '#000'],
      ['light', 'rgba(255,255,255,.5)', '#fff'], ['dark', 'rebeccapurple', '#000'],
    ]) {
      await evaluate(`new Promise(resolve => {
        document.documentElement.dataset.cmsAppearance = ${JSON.stringify(mode)};
        document.documentElement.style.setProperty('--theme-primary', ${JSON.stringify(primary)});
        document.documentElement.style.setProperty('--theme-surface-elevated', ${JSON.stringify(surface)});
        requestAnimationFrame(() => requestAnimationFrame(resolve));
      })`);
      await checkContrast(`appearance ${mode}, ${primary}`);
    }
    await evaluate(`new Promise(resolve => {
      const previous = ${JSON.stringify(previous)};
      for (const [name,value] of [['style',previous.style],['data-cms-appearance',previous.mode]]) {
        if (value === null) document.documentElement.removeAttribute(name); else document.documentElement.setAttribute(name,value);
      }
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    })`);
  }
  assert.deepEqual(
    await evaluate(`window.dataLayer?.filter((entry) => entry[0] === 'consent').map((entry) => Array.from(entry))`),
    [
      ['consent', 'default', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        wait_for_update: 500,
      }],
      ['consent', 'update', {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      }],
    ],
    'Consent Mode v2 defaults to denied before a choice',
  );
  await evaluate(`(() => {
    const script = document.createElement('script');
    script.type = 'text/plain';
    script.dataset.consentCategory = 'analytics';
    script.src = '/__consent-e2e-analytics.js';
    document.body.appendChild(script);
  })()`);
  assert.equal(requests.some((url) => url.includes('__consent-e2e-analytics.js')), false, 'optional script is inert before consent');

  await evaluate(`document.querySelector('[data-consent-action="accept"]').click()`);
  await new Promise((resolve) => setTimeout(resolve, 100));
  const accepted = await consent();
  assert.equal(accepted.schema, 1);
  assert.deepEqual(accepted.categories, {
    necessary: true,
    analytics: true,
    marketing: true,
    preferences: true,
  });
  assert.equal(requests.some((url) => url.includes('__consent-e2e-analytics.js')), true, 'optional script loads after consent');
  assert.equal(
    await evaluate(`Array.from(window.dataLayer.filter((entry) => entry[0] === 'consent').at(-1))[2].analytics_storage`),
    'granted',
    'accepting analytics updates Google Consent Mode',
  );
  assert.equal(
    await evaluate(`Array.from(window.dataLayer.filter((entry) => entry[0] === 'consent').at(-1))[2].ad_user_data`),
    'granted',
    'accepting marketing updates Consent Mode v2 advertising signals',
  );

  await reload();
  assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').hidden`), true, 'consent persists across reloads');

  await client.send('Network.clearBrowserCookies');
  await reload();
  assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').hidden`), false);
  await evaluate(`document.querySelector('[data-consent-action="reject"]').click()`);
  const rejected = await consent();
  assert.equal(rejected.categories.necessary, true);
  assert.equal(rejected.categories.analytics, false);
  assert.equal(rejected.categories.marketing, false);
  assert.equal(rejected.categories.preferences, false);
  assert.equal(
    await evaluate(`Array.from(window.dataLayer.filter((entry) => entry[0] === 'consent').at(-1))[2].analytics_storage`),
    'denied',
    'rejecting analytics updates Google Consent Mode',
  );

  await evaluate(`window.cmsConsent.open()`);
  assert.equal(await evaluate(`document.querySelector('.cms-consent__dialog').hidden`), false, 'public API reopens preferences');
  await evaluate(`(() => {
    document.querySelector('[data-consent-toggle="analytics"]').checked = true;
    document.querySelector('[data-consent-action="save"]').click();
  })()`);
  const granular = await consent();
  assert.equal(granular.categories.analytics, true);
  assert.equal(granular.categories.marketing, false);
  assert.equal(granular.categories.preferences, false);

  await evaluate(`(() => {
    document.cookie = '_ga=GA1.1.123.456; Path=/; SameSite=Lax';
    window.cmsConsent.open();
    document.querySelector('[data-consent-toggle="analytics"]').checked = false;
    document.querySelector('[data-consent-action="save"]').click();
  })()`);
  assert.equal(
    await evaluate(`document.cookie.split('; ').some((value) => value.startsWith('_ga='))`),
    false,
    'withdrawing analytics consent expires readable GA cookies',
  );
  assert.equal(
    await evaluate(`Array.from(window.dataLayer.filter((entry) => entry[0] === 'consent').at(-1))[2].analytics_storage`),
    'denied',
    'withdrawing analytics consent sends a denied Consent Mode update',
  );

  await evaluate(`(() => {
    const opener = document.createElement('button');
    opener.id = 'consent-e2e-opener';
    document.body.appendChild(opener);
    opener.focus();
    window.cmsConsent.open();
  })()`);
  assert.equal(
    await evaluate(`document.querySelector('.cms-consent__dialog').contains(document.activeElement)`),
    true,
    'opening preferences moves focus into the dialog',
  );
  await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  assert.equal(await evaluate(`document.querySelector('.cms-consent__dialog').hidden`), true, 'Escape closes preferences when allowed');
  assert.equal(await evaluate(`document.activeElement.id`), 'consent-e2e-opener', 'closing restores focus');

  await client.send('Network.clearBrowserCookies');
  await evaluate(`document.cookie = 'cms_cookie_consent=' + encodeURIComponent(JSON.stringify({
    schema: 1,
    version: Number(document.querySelector('#cms-cookie-consent').dataset.version),
    updatedAt: new Date(Date.now() - 800 * 86400000).toISOString(),
    categories: { necessary: true, analytics: true, marketing: true, preferences: true }
  })) + '; Path=/; SameSite=Lax'`);
  await reload();
  assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').hidden`), false, 'expired timestamp is reprompted');

  await evaluate(`document.cookie = 'cms_cookie_consent=' + encodeURIComponent(JSON.stringify({
    schema: 1,
    version: 0,
    updatedAt: new Date().toISOString(),
    categories: { necessary: true, analytics: true, marketing: true, preferences: true }
  })) + '; Path=/; SameSite=Lax'`);
  await reload();
  assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').hidden`), false, 'older consent version is reprompted');

  await evaluate(`document.cookie = 'cms_cookie_consent=%7Bmalformed; Path=/; SameSite=Lax'`);
  await reload();
  assert.equal(await evaluate(`document.querySelector('#cms-cookie-consent').hidden`), false, 'malformed consent is reprompted');

  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 375,
    height: 812,
    deviceScaleFactor: 1,
    mobile: true,
  });
  await reload();
  assert.equal(
    await evaluate(`getComputedStyle(document.querySelector('.cms-consent__actions')).display`),
    'grid',
    'mobile full-width actions use the stacked layout',
  );
  assert.equal(
    await evaluate(`(() => {
      const actions = document.querySelector('.cms-consent__actions');
      const button = actions.querySelector('button');
      return Math.abs(button.getBoundingClientRect().width - actions.getBoundingClientRect().width) < 1;
    })()`),
    true,
    'mobile action buttons fill the available width',
  );
  await client.send('Emulation.clearDeviceMetricsOverride');

  await client.send('Emulation.setScriptExecutionDisabled', { value: true });
  const noScriptLoaded = client.once('Page.loadEventFired');
  await client.send('Page.reload', { ignoreCache: true });
  await noScriptLoaded;
  const documentNode = await client.send('DOM.getDocument', { depth: -1, pierce: true });
  const noScriptNode = await client.send('DOM.querySelector', {
    nodeId: documentNode.root.nodeId,
    selector: '.cms-consent-noscript',
  });
  assert.notEqual(noScriptNode.nodeId, 0, 'no-JavaScript fallback is rendered');
  await client.send('Emulation.setScriptExecutionDisabled', { value: false });

  console.log('Cookie consent browser tests passed.');
} finally {
  if (chrome.exitCode === null) {
    let closeTimer;
    try {
      await Promise.race([
        client.send('Browser.close'),
        new Promise((_, reject) => {
          closeTimer = setTimeout(() => reject(new Error('Chrome did not close')), 5000);
        }),
      ]);
    } catch {
      chrome.kill('SIGTERM');
    } finally {
      clearTimeout(closeTimer);
    }
  }
  client.socket.close();
  if (chrome.exitCode === null) {
    let exitTimer;
    const exited = await Promise.race([
      new Promise((resolve) => chrome.once('exit', () => resolve(true))),
      new Promise((resolve) => {
        exitTimer = setTimeout(() => resolve(false), 5000);
      }),
    ]).finally(() => clearTimeout(exitTimer));
    if (!exited) {
      chrome.kill('SIGKILL');
      await new Promise((resolve) => chrome.once('exit', resolve));
    }
  }
  await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}
