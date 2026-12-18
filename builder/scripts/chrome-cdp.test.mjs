import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { launchChrome } from './chrome-cdp.mjs';

async function fixture(source, run) {
  const directory = await mkdtemp(join(tmpdir(), 'cms-chrome-test-'));
  const binary = join(directory, 'chrome.mjs');
  const capture = join(directory, 'args.json');
  try {
    await writeFile(binary, `#!/usr/bin/env node\nimport {writeFileSync} from 'node:fs';\nwriteFileSync(${JSON.stringify(capture)}, JSON.stringify(process.argv.slice(2)));\n${source}`, { mode: 0o755 });
    await run({ binary, capture, profileParent: directory, shutdownTimeoutMs: 100 });
    const args = JSON.parse(await readFile(capture, 'utf8'));
    assert(args.includes('--remote-debugging-pipe'));
    assert(args.includes('--no-first-run'));
    assert(!args.some(value => value.startsWith('--remote-debugging-port')));
    assert.deepEqual((await readdir(directory)).filter(value => value.startsWith('cms-cookie-e2e-')), [], 'profiles are removed on success and startup failure');
  } finally { await rm(directory, { recursive: true, force: true }); }
}

const delayedProtocol = ({ version = 0, target = 0, attach = 0 } = {}) => `
import {createReadStream, createWriteStream} from 'node:fs';
const input = createReadStream(null, {fd:3}), output = createWriteStream(null, {fd:4});
input.setEncoding('utf8'); let buffer = '';
input.on('data', chunk => {
  buffer += chunk; let end;
  while ((end = buffer.indexOf('\\0')) !== -1) {
    const message = JSON.parse(buffer.slice(0, end)); buffer = buffer.slice(end + 1);
    const result = message.method === 'Target.createTarget' ? {targetId:'page'} : message.method === 'Target.attachToTarget' ? {sessionId:'session'} : {};
    const delay = {'Browser.getVersion':${version}, 'Target.createTarget':${target}, 'Target.attachToTarget':${attach}}[message.method] || 0;
    setTimeout(() => {
      output.write(JSON.stringify({id:message.id, result}) + '\\0');
      if (message.method === 'Browser.close') process.exit(0);
    }, delay);
  }
});`;

test('cold startup can exceed the old 15-second deadline', { timeout: 25000 }, async () => {
  await fixture(delayedProtocol({ version: 16000 }), async options => {
    const client = await launchChrome(options);
    await client.close();
  });
});

test('startup budget spans version, target creation and attachment', async () => {
  await fixture(delayedProtocol({ version: 400, target: 400, attach: 400 }), async options => {
    await assert.rejects(launchChrome({ ...options, startupTimeoutMs: 1000 }), error =>
      /timeout: Target.attachToTarget/.test(error.message) && error.message.includes('budget 1000ms'));
  });
});

test('a responsive browser cannot leave target creation hanging indefinitely', async () => {
  await fixture(delayedProtocol({ target: 3000 }), async options => {
    await assert.rejects(launchChrome({ ...options, startupTimeoutMs: 1000 }), /timeout: Target.createTarget/);
  });
});

test('slow startup does not extend normal request deadlines', async () => {
  await fixture(delayedProtocol({ version: 250 }), async options => {
    const client = await launchChrome({ ...options, startupTimeoutMs: 2000, requestTimeoutMs: 100 });
    try { await assert.rejects(client.send('Browser.getVersion'), /timeout: Browser.getVersion/); }
    finally { await client.close(); }
  });
});

test('early Chrome exit reports its status and stderr and cleans startup resources', async () => {
  await fixture(`process.stderr.write('simulated Chrome startup failure\\n'); process.exit(17);`, async options => {
    await assert.rejects(launchChrome(options), error => error.message.includes('code=17') && error.message.includes('simulated Chrome startup failure'));
  });
});

test('unresponsive Chrome startup times out and terminates the child', async () => {
  await fixture(`setInterval(() => {}, 1000);`, async options => {
    // Give Node enough time to start, without using the production startup deadline.
    await assert.rejects(launchChrome({ ...options, startupTimeoutMs: 1000 }), /Chrome DevTools timeout: Browser.getVersion/);
  });
});

test('pipe handshake, command routing, events and normal shutdown work without a log banner', async () => {
  await fixture(`
import {createReadStream, createWriteStream} from 'node:fs';
const input=createReadStream(null,{fd:3}), output=createWriteStream(null,{fd:4});
input.setEncoding('utf8'); let buffer='';
input.on('data', chunk => {
  buffer+=chunk; let end;
  while((end=buffer.indexOf('\\0'))!==-1) {
    const message=JSON.parse(buffer.slice(0,end)); buffer=buffer.slice(end+1);
    const result=message.method==='Target.createTarget'?{targetId:'page'}:message.method==='Target.attachToTarget'?{sessionId:'session'}:{session:message.sessionId||null};
    output.write(JSON.stringify({id:message.id,result})+'\\0');
    if(message.method==='Page.enable') {
      const event=Buffer.from(JSON.stringify({method:'Page.loadEventFired',params:{label:'zażółć'}})+'\\0');
      const split=event.indexOf(Buffer.from('ż'))+1;
      output.write(event.subarray(0,split));setTimeout(()=>output.write(event.subarray(split)),10);
    }
    if(message.method==='Browser.close') setTimeout(()=>process.exit(0),10);
  }
});`, async options => {
    const client = await launchChrome(options);
    try {
      const loaded = client.once('Page.loadEventFired');
      assert.deepEqual(await client.send('Page.enable'), { session: 'session' });
      assert.equal((await loaded).label, 'zażółć');
      assert.deepEqual(await client.send('Browser.getVersion'), { session: null });
    } finally { await client.close(); }
  });
});

test('missing Chrome executable fails promptly and removes its profile', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'cms-chrome-missing-'));
  try {
    await assert.rejects(launchChrome({binary:join(directory,'missing-chrome'), profileParent:directory}), /ENOENT/);
    assert.deepEqual(await readdir(directory), []);
  } finally { await rm(directory, {recursive:true,force:true}); }
});
