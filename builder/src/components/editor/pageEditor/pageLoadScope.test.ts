import { describe, expect, it } from 'vitest';
import { createPageLoadScope } from './pageLoadScope';

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe('page load ownership', () => {
  it('discards an earlier page settings response without marking the new page ready', async () => {
    const scope = createPageLoadScope();
    scope.begin();
    const oldRequest = deferred<string>();
    const oldLoad = scope.capture();
    let settings = '';
    let ready = false;
    const pending = oldRequest.promise.then(value => {
      if (!oldLoad.isCurrent()) return;
      settings = value;
      ready = true;
    });
    const currentPage = scope.begin();
    oldRequest.resolve('earlier page navigation');
    await pending;
    expect(settings).toBe('');
    expect(ready).toBe(false);
    expect(currentPage.isCurrent()).toBe(true);
  });

  it('invalidates pending saves and plugin/page loads together when navigating', () => {
    const scope = createPageLoadScope();
    const pageLoad = scope.begin();
    const save = scope.capture();
    const siteElements = scope.capture();
    expect(save.isCurrent()).toBe(true);
    scope.begin();
    expect(pageLoad.isCurrent()).toBe(false);
    expect(save.isCurrent()).toBe(false);
    expect(siteElements.isCurrent()).toBe(false);
    expect(scope.capture().isCurrent()).toBe(true);
  });
});
