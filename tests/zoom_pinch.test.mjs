import assert from 'node:assert/strict';
import {
  normalizeZoomHost,
  resolveZoomForUrl,
  isDiscreteMouseWheelEvent
} from '../src/utils/zoomHelpers.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running zoom & pinch detection unit tests...');

test('normalizeZoomHost strips www and ignores internal/blank schemes', () => {
  assert.equal(normalizeZoomHost('https://www.GitHub.com/Qu-Bi/QBrowse'), 'github.com');
  assert.equal(normalizeZoomHost('http://reddit.com/r/rust'), 'reddit.com');
  assert.equal(normalizeZoomHost('about:blank'), '');
  assert.equal(normalizeZoomHost('qbrowse://newtab'), '');
  assert.equal(normalizeZoomHost('file:///home/user/doc.pdf'), '');
  assert.equal(normalizeZoomHost(''), '');
});

test('resolveZoomForUrl returns per-host override or fallback', () => {
  const map = { 'github.com': 90, 'reddit.com': 125 };
  assert.equal(resolveZoomForUrl('https://www.github.com/trending', map, 100), 90);
  assert.equal(resolveZoomForUrl('https://reddit.com', map, 100), 125);
  assert.equal(resolveZoomForUrl('https://example.com', map, 100), 100);
  assert.equal(resolveZoomForUrl('qbrowse://newtab', map, 110), 110);
});

test('isDiscreteMouseWheelEvent distinguishes mouse notches from touchpad pinch', () => {
  // Standard Windows mouse wheel notch (deltaMode === 0, wheelDeltaY = -120)
  assert.equal(isDiscreteMouseWheelEvent({ deltaMode: 0, deltaY: 100, deltaX: 0, wheelDeltaY: -120 }, false), true);
  // Windows 1-line scroll mouse wheel (wheelDeltaY = 120, fractional deltaY)
  assert.equal(isDiscreteMouseWheelEvent({ deltaMode: 0, deltaY: -33.33, deltaX: 0, wheelDeltaY: 120 }, false), true);
  // Line/page deltaMode (Firefox / Linux wheel)
  assert.equal(isDiscreteMouseWheelEvent({ deltaMode: 1, deltaY: 3, deltaX: 0, wheelDeltaY: -120 }, false), true);
  // Large integer pixel delta with zero deltaX
  assert.equal(isDiscreteMouseWheelEvent({ deltaMode: 0, deltaY: 120, deltaX: 0, wheelDeltaY: 0 }, false), true);
  // Smooth touchpad pinch delta
  assert.equal(isDiscreteMouseWheelEvent({ deltaMode: 0, deltaY: -4.2, deltaX: 0, wheelDeltaY: 12.6 }, false), false);
  // Fast delta mid-pinch stays treated as pinch
  assert.equal(isDiscreteMouseWheelEvent({ deltaMode: 0, deltaY: 60, deltaX: 0, wheelDeltaY: -120 }, true), false);
});

console.log(`${passed} zoom/pinch unit tests passed.`);
