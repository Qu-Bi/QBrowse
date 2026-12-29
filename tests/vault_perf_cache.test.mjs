import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createVaultFileStore } = require('../electron/main/vaultCryptoHelpers.cjs');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  PASS: ${name}`);
}

console.log('Running vault perf cache unit tests...');

test('createVaultFileStore caches reads, isolates caller mutations, and invalidates on write', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbrowse-vault-cache-'));
  try {
    const vaultPath = path.join(tmpDir, 'vault.json');
    let activeMasterPassword = 'secret-master-password';
    const store = createVaultFileStore({
      vaultPath,
      get activeMasterPassword() { return activeMasterPassword; }
    });

    const key = store.deriveKey(activeMasterPassword, '00112233445566778899aabbccddeeff');
    const initialVault = {
      canary: store.encrypt('OK', key),
      vaultSalt: '00112233445566778899aabbccddeeff',
      passwords: [
        {
          id: 'item-1',
          title: 'Example',
          url: 'https://example.com',
          username: 'alice@example.com',
          password: store.encrypt('s3cr3t!', key),
          updatedAt: 1000
        }
      ]
    };
    assert.equal(store.writeVaultSync(initialVault), true);

    // Caller mutation must NOT poison cached vault
    const readA = store.readVaultSync();
    readA.passwords.push({ id: 'mutated' });
    const readB = store.readVaultSync();
    assert.equal(readB.passwords.length, 1);

    // Decrypted cache returns exact object on hit and decrypts properly
    const dec1 = store.getDecryptedVaultItemsCached(key, [activeMasterPassword]);
    const dec2 = store.getDecryptedVaultItemsCached(key, [activeMasterPassword]);
    assert.equal(dec1, dec2);
    assert.equal(dec1.length, 1);
    assert.equal(dec1[0].password, 's3cr3t!');

    // Locked summary never leaks password
    const locked1 = store.getLockedVaultSummaryCached();
    assert.equal(locked1.length, 1);
    assert.equal(locked1[0].locked, true);
    assert.equal(locked1[0].password, '');

    // Writing invalidates both decrypted and locked caches
    const updated = store.readVaultSync();
    updated.passwords.push({
      id: 'item-2',
      title: 'GitHub',
      url: 'https://github.com',
      username: 'alice',
      password: store.encrypt('gh-pass', key),
      updatedAt: 2000
    });
    assert.equal(store.writeVaultSync(updated), true);

    const dec3 = store.getDecryptedVaultItemsCached(key, [activeMasterPassword]);
    assert.notEqual(dec3, dec1);
    assert.equal(dec3.length, 2);
    assert.equal(dec3[1].password, 'gh-pass');

    const locked2 = store.getLockedVaultSummaryCached();
    assert.equal(locked2.length, 2);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('getDecryptedVaultItemsCached isolates entries across different master keys', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qbrowse-vault-keys-'));
  try {
    const vaultPath = path.join(tmpDir, 'vault.json');
    const store = createVaultFileStore({
      vaultPath,
      activeMasterPassword: null
    });
    const rightKey = store.deriveKey('right-password', 'aabbccddeeff00112233445566778899');
    const wrongKey = store.deriveKey('wrong-password', 'aabbccddeeff00112233445566778899');

    store.writeVaultSync({
      canary: store.encrypt('OK', rightKey),
      vaultSalt: 'aabbccddeeff00112233445566778899',
      passwords: [
        {
          id: 'item-1',
          title: 'Bank',
          url: 'https://bank.example',
          username: 'user',
          password: store.encrypt('top-secret', rightKey),
          updatedAt: 1000
        }
      ]
    });

    const rightDec = store.getDecryptedVaultItemsCached(rightKey, []);
    assert.equal(rightDec[0].password, 'top-secret');

    const wrongDec = store.getDecryptedVaultItemsCached(wrongKey, []);
    assert.equal(wrongDec[0].password, '');
    assert.equal(wrongDec[0].decryptionFailed, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

console.log(`All ${passed} vault perf cache tests passed.`);
