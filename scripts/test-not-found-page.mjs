import assert from 'node:assert/strict';

// Run against a configured site after selecting and saving its not-found page:
// NOT_FOUND_E2E_URL=http://localhost:8080/does-not-exist \
// NOT_FOUND_EXPECT_TEXT='We could not find that page' node scripts/test-not-found-page.mjs
const missingUrl = process.env.NOT_FOUND_E2E_URL;
const expectedText = process.env.NOT_FOUND_EXPECT_TEXT;
assert.ok(missingUrl, 'NOT_FOUND_E2E_URL must point to a missing public address');
assert.ok(expectedText, 'NOT_FOUND_EXPECT_TEXT must identify content in the saved not-found design');

const response = await fetch(missingUrl, {
  redirect: 'manual',
  signal: AbortSignal.timeout(15000),
});
assert.equal(response.status, 404, 'designed not-found pages retain HTTP 404');
assert.equal(response.headers.get('location'), null, 'the missing address is not redirected');
assert.match(response.headers.get('content-type') || '', /text\/html/i, 'the response is HTML');
assert.match(response.headers.get('x-robots-tag') || '', /\bnoindex\b/i, 'missing addresses are never indexed');
const html = await response.text();
assert.ok(html.includes(expectedText), 'the saved page design appears at the missing address');

// An optional normal URL proves that selecting a fallback does not turn that
// page's own route into an error response.
if (process.env.NOT_FOUND_PAGE_URL) {
  const pageResponse = await fetch(process.env.NOT_FOUND_PAGE_URL, {
    redirect: 'manual',
    signal: AbortSignal.timeout(15000),
  });
  assert.equal(pageResponse.status, 200, 'the selected page keeps its normal route');
  assert.ok((await pageResponse.text()).includes(expectedText), 'the selected page contains the same design');
}

console.log('Not-found page HTTP and saved design checks passed.');
