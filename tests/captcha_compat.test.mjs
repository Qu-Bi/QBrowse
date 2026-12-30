import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const headersPrivacy = require('../electron/main/headersPrivacy.cjs');
const { isCaptchaChallengeUrl: isAdblockCaptchaUrl } = require('../electron/adblockEngine.cjs');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running Desktop CAPTCHA compatibility tests...');

const CHALLENGE_URLS = [
  'https://challenges.cloudflare.com/turnstile/v0/api.js',
  'https://example.com/cdn-cgi/challenge-platform/h/b/orchestrate/chl_page/v1',
  'https://example.com/cdn-cgi/turnstile/v0/api.js',
  'https://newassets.hcaptcha.com/captcha/v1/abc/static/hcaptcha.html',
  'https://www.recaptcha.net/recaptcha/api.js',
  'https://www.google.com/recaptcha/api2/anchor?ar=1',
  'https://www.gstatic.com/recaptcha/releases/abc/recaptcha__en.js',
  'https://client-api.arkoselabs.com/fc/gc/',
  'https://cdn.funcaptcha.com/fc/assets/tile-game-ui/app.js',
  'https://static.geetest.com/v4/gt4.js',
  'https://service.mtcaptcha.com/mtcv1/client/mtcaptcha.min.js',
  'https://geo.captcha-delivery.com/captcha/',
  'https://js.datadome.co/tags.js',
];

test('headersPrivacy.isCaptchaChallengeUrl matches all major CAPTCHA providers', () => {
  for (const url of CHALLENGE_URLS) {
    assert.equal(headersPrivacy.isCaptchaChallengeUrl(url), true, `expected match for ${url}`);
  }
  assert.equal(headersPrivacy.isCaptchaChallengeUrl('https://doubleclick.net/pixel.gif'), false);
  assert.equal(headersPrivacy.isCaptchaChallengeUrl('https://example.com/article'), false);
});

test('adblockEngine.isCaptchaChallengeUrl matches all major CAPTCHA providers', () => {
  for (const url of CHALLENGE_URLS) {
    assert.equal(isAdblockCaptchaUrl(url), true, `expected adblock bypass for ${url}`);
  }
  assert.equal(isAdblockCaptchaUrl('https://doubleclick.net/pixel.gif'), false);
});

test('isThirdPartyCookieRequest preserves cookies for CAPTCHA widgets and their subrequests', () => {
  for (const url of CHALLENGE_URLS) {
    assert.equal(
      headersPrivacy.isThirdPartyCookieRequest(url, 'https://ex-torrenty.org/', 'https://ex-torrenty.org/', 'https://ex-torrenty.org'),
      false,
      `should not strip cookies for ${url}`
    );
  }
  // Subresource initiated BY a challenge iframe (even on another host) must keep cookies
  assert.equal(
    headersPrivacy.isThirdPartyCookieRequest(
      'https://imgs.hcaptcha.com/tile.jpg',
      'https://newassets.hcaptcha.com/captcha/v1/frame.html',
      'https://ex-torrenty.org/',
      'https://newassets.hcaptcha.com'
    ),
    false
  );
  // Normal 3P tracker is still stripped
  assert.equal(
    headersPrivacy.isThirdPartyCookieRequest(
      'https://tracker.adnetwork.example/pixel',
      'https://ex-torrenty.org/',
      'https://ex-torrenty.org/',
      'https://ex-torrenty.org'
    ),
    true
  );
});

console.log(`All ${passed} Desktop CAPTCHA compatibility tests passed.`);
