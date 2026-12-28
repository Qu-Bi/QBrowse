import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { applyPrivacySignalHeaders } = require('../electron/main/headersPrivacy.cjs');

let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running privacy signal header unit tests...');

test('adds Sec-GPC and DNT by default on HTTPS and HTTP requests', () => {
  const httpsHeaders = { 'User-Agent': 'Mozilla/5.0' };
  applyPrivacySignalHeaders(httpsHeaders, 'https://example.com/page', {});
  assert.equal(httpsHeaders['Sec-GPC'], '1');
  assert.equal(httpsHeaders['DNT'], '1');

  const httpHeaders = {};
  applyPrivacySignalHeaders(httpHeaders, 'http://example.com/', { gpc: true, dnt: true });
  assert.equal(httpHeaders['Sec-GPC'], '1');
  assert.equal(httpHeaders['DNT'], '1');
});

test('toggles GPC and DNT independently and strips disabled pre-existing headers', () => {
  const gpcOnly = { dnt: '1', DNT: '1', 'sec-gpc': '0' };
  applyPrivacySignalHeaders(gpcOnly, 'https://example.com/', { gpc: true, dnt: false });
  assert.equal(gpcOnly['Sec-GPC'], '1');
  assert.equal(gpcOnly['sec-gpc'], undefined);
  assert.equal(gpcOnly.dnt, undefined);
  assert.equal(gpcOnly.DNT, undefined);

  const dntOnly = { 'Sec-GPC': '1', 'sec-gpc': '1' };
  applyPrivacySignalHeaders(dntOnly, 'https://example.com/', { gpc: false, dnt: true });
  assert.equal(dntOnly['Sec-GPC'], undefined);
  assert.equal(dntOnly['sec-gpc'], undefined);
  assert.equal(dntOnly['DNT'], '1');

  const neither = { 'Sec-GPC': '1', DNT: '1' };
  applyPrivacySignalHeaders(neither, 'https://example.com/', { gpc: false, dnt: false });
  assert.equal(neither['Sec-GPC'], undefined);
  assert.equal(neither['DNT'], undefined);
});

test('skips non-HTTP schemes without adding privacy signal headers', () => {
  for (const url of ['file:///C:/test.html', 'chrome-extension://abc/page.html', 'qbrowse://settings', 'data:text/html,hi']) {
    const headers = {};
    applyPrivacySignalHeaders(headers, url, { gpc: true, dnt: true });
    assert.deepEqual(headers, {});
  }
});

console.log(`All ${passed} privacy signal tests passed.`);
