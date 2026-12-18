import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Chrome's debugging pipe avoids a TCP listener and parsing startup log lines.
export async function launchChrome({ binary = process.env.CHROME_BIN || 'google-chrome', startupTimeoutMs = 60000, requestTimeoutMs = 30000, shutdownTimeoutMs = 3000, profileParent = tmpdir() } = {}) {
  const startupStartedAt = performance.now();
  const profile = await mkdtemp(join(profileParent, 'cms-cookie-e2e-'));
  const chrome = spawn(binary, [
    '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-background-networking',
    '--no-first-run', '--no-default-browser-check',
    '--disable-dev-shm-usage', '--remote-debugging-pipe', `--user-data-dir=${profile}`, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  const pending = new Map(), listeners = new Map(), eventWaiters = new Set();
  let sequence = 0, sessionId, buffer = '', stderr = '', failure, finished = false, closing;
  let resolveExit, resolveClosed;
  const exited = new Promise(resolve => { resolveExit = resolve; });
  const closed = new Promise(resolve => { resolveClosed = resolve; });
  const diagnostic = message => new Error(`${message}\nChrome stderr: ${stderr.trim() || '(empty)'}`);
  const fail = error => {
    failure ||= error;
    for (const task of pending.values()) { clearTimeout(task.timer); task.reject(error); }
    pending.clear();
    for (const task of [...eventWaiters]) { task.cleanup(); task.reject(error); }
  };
  chrome.stderr.setEncoding('utf8');
  chrome.stderr.on('data', chunk => { stderr = (stderr + chunk).slice(-8192); });
  chrome.once('error', error => { finished = true; resolveExit(); fail(diagnostic(`Could not start Chrome: ${error.message}`)); });
  chrome.once('exit', (code, signal) => {
    finished = true; resolveExit();
    fail(diagnostic(`Chrome exited (code=${code}, signal=${signal})`));
  });
  // exit can precede the final stderr data; close means all stdio has drained.
  chrome.once('close', () => resolveClosed());
  chrome.stdio[3].on('error', error => fail(diagnostic(`Chrome input pipe: ${error.message}`)));
  chrome.stdio[4].on('error', error => fail(diagnostic(`Chrome output pipe: ${error.message}`)));
  chrome.stdio[4].setEncoding('utf8');
  chrome.stdio[4].on('data', chunk => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf('\0')) !== -1) {
      let message;
      try { message = JSON.parse(buffer.slice(0, end)); }
      catch { fail(diagnostic('Invalid Chrome protocol response')); return; }
      buffer = buffer.slice(end + 1);
      if (message.id) {
        const task = pending.get(message.id);
        if (!task) continue;
        pending.delete(message.id); clearTimeout(task.timer);
        if (message.error) task.reject(diagnostic(`Chrome protocol error: ${message.error.message}`));
        else task.resolve(message.result);
      } else {
        for (const listener of [...(listeners.get(message.method) || [])]) listener(message.params);
      }
    }
  });
  const send = (method, params = {}, timeoutMs = requestTimeoutMs) => new Promise((resolve, reject) => {
    if (failure) { reject(failure); return; }
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id); reject(diagnostic(`Chrome DevTools timeout: ${method}`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    const targetSession = sessionId && !method.startsWith('Browser.') && !method.startsWith('Target.') ? { sessionId } : {};
    chrome.stdio[3].write(JSON.stringify({ id, method, params, ...targetSession }) + '\0');
  });
  const on = (method, listener) => {
    if (!listeners.has(method)) listeners.set(method, new Set());
    listeners.get(method).add(listener);
  };
  const once = method => {
    const promise = new Promise((resolve, reject) => {
      if (failure) { reject(failure); return; }
      const task = { reject, cleanup: () => { clearTimeout(timer); listeners.get(method)?.delete(listener); eventWaiters.delete(task); } };
      const listener = params => { task.cleanup(); resolve(params); };
      const timer = setTimeout(() => { task.cleanup(); reject(diagnostic(`Chrome event timeout: ${method}`)); }, requestTimeoutMs);
      eventWaiters.add(task); on(method, listener);
    });
    // Navigation failures may reject the event wait before its caller awaits it.
    promise.catch(() => {});
    return promise;
  };
  const waitFor = async (completion, timeoutMs) => {
    let timer;
    try { return await Promise.race([completion.then(() => true), new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); })]); }
    finally { clearTimeout(timer); }
  };
  const close = () => closing ||= (async () => {
    try {
      if (!finished) {
        try { await send('Browser.close', {}, shutdownTimeoutMs); } catch { /* Force termination below if needed. */ }
        if (!await waitFor(exited, shutdownTimeoutMs)) chrome.kill('SIGTERM');
        if (!await waitFor(exited, shutdownTimeoutMs)) {
          chrome.kill('SIGKILL');
          if (!await waitFor(exited, shutdownTimeoutMs)) throw diagnostic('Chrome did not exit after SIGKILL');
        }
      }
      await waitFor(closed, shutdownTimeoutMs);
    } finally {
      fail(diagnostic('Chrome client closed'));
      await rm(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
  })();
  // Cold Chrome startup on a shared runner can exceed 15 seconds. Give the
  // entire handshake one bounded budget, rather than a new budget per command.
  const startupSend = (method, params = {}) => {
    const remaining = startupTimeoutMs - (performance.now() - startupStartedAt);
    if (remaining <= 0) return Promise.reject(diagnostic(`Chrome startup timeout: ${method}`));
    return send(method, params, remaining);
  };
  try {
    await startupSend('Browser.getVersion');
    const { targetId } = await startupSend('Target.createTarget', { url: 'about:blank' });
    ({ sessionId } = await startupSend('Target.attachToTarget', { targetId, flatten: true }));
    return { send, on, once, close };
  } catch (error) {
    const elapsed = Math.round(performance.now() - startupStartedAt);
    let cleanupError = '';
    try { await close(); } catch (cleanup) { cleanupError = `\nChrome cleanup failed: ${cleanup.message}`; }
    const latestStderr = stderr.trim() && !error.message.includes(stderr.trim()) ? `\nChrome stderr: ${stderr.trim()}` : '';
    throw new Error(`${error.message}\nChrome startup elapsed: ${elapsed}ms (budget ${startupTimeoutMs}ms)\nChrome final status: code=${chrome.exitCode}, signal=${chrome.signalCode}${latestStderr}${cleanupError}`);
  }
}
