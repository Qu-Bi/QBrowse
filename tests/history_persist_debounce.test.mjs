import assert from 'node:assert/strict';

// Mock minimal localStorage before importing useHistoryStore (which loads history on import)
const storageMap = new Map();
const writeCalls = [];
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => {
    writeCalls.push({ k, v });
    storageMap.set(k, String(v));
  },
  removeItem: (k) => {
    storageMap.delete(k);
  },
  key: (i) => Array.from(storageMap.keys())[i] ?? null,
  get length() { return storageMap.size; },
};
// Ensure Object.keys(localStorage) finds stored keys in clearHistory()
const origKeys = Object.keys;
Object.keys = (obj) => (obj === globalThis.localStorage ? Array.from(storageMap.keys()) : origKeys(obj));

const { default: useHistoryStore, flushPendingHistoryPersist } = await import('../src/store/useHistoryStore.js');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running history persistence debounce unit tests...');

test('rapid addEntry + updateLatestTitle coalesce into a single localStorage write on flush', () => {
  writeCalls.length = 0;
  const store = useHistoryStore.getState();

  store.addEntry('https://example.com/article-1', 'https://example.com/article-1', 'personal');
  store.updateLatestTitle('https://example.com/article-1', 'Great Article', 'personal');
  store.addEntry('https://example.com/article-2', 'Second', 'personal');

  // Debounced -> zero synchronous writes yet
  assert.equal(writeCalls.length, 0);

  // Flush writes all coalesced changes in ONE setItem call
  flushPendingHistoryPersist();
  assert.equal(writeCalls.length, 1);
  const persisted = JSON.parse(writeCalls[0].v);
  assert.equal(persisted.length, 2);
  assert.equal(persisted[0].url, 'https://example.com/article-2');
  assert.equal(persisted[1].url, 'https://example.com/article-1');
  assert.equal(persisted[1].title, 'Great Article');
});

test('clearHistory cancels pending debounced write so wiped history cannot resurrect', () => {
  writeCalls.length = 0;
  const store = useHistoryStore.getState();

  store.addEntry('https://example.com/secret', 'Secret Page', 'personal');
  assert.equal(writeCalls.length, 0);

  store.clearHistory();
  flushPendingHistoryPersist();
  assert.equal(writeCalls.length, 0);
  assert.equal(storageMap.has('qbrowse_history'), false);
});

console.log(`All ${passed} history persistence debounce tests passed.`);
