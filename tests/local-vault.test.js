import { test } from "node:test";
import assert from "node:assert/strict";
import { chmodSync, existsSync, mkdtempSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import vault from "../desktop/local-vault.cjs";

const { createLocalVault } = vault;
test("Linux vault encrypts across instances, rejects legacy data, tampering and unsafe keys", { skip: process.platform !== "linux" }, () => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "aroac-local-vault-"));
  const keyFile = path.join(directory, "credential-key.v1");
  try {
    const a = createLocalVault(directory), b = createLocalVault(directory);
    assert.equal(a.status().backend, "aroac_local");
    assert.equal(a.available(), true);
    assert.throws(() => a.decryptString(Buffer.from("v11legacy")), /previous OS keyring/);
    assert.equal(existsSync(keyFile), false);
    const secret = "example session token";
    const encrypted = a.encryptString(secret);
    assert.equal(statSync(keyFile).mode & 0o777, 0o600);
    assert.equal(encrypted.includes(secret), false);
    assert.notDeepEqual(a.encryptString(secret), encrypted);
    assert.equal(b.decryptString(encrypted), secret);
    const modified = Buffer.from(encrypted);
    modified[modified.length - 1] ^= 1;
    assert.throws(() => b.decryptString(modified), /could not access/);
    chmodSync(keyFile, 0o644);
    assert.equal(b.available(), false);
    assert.throws(() => b.encryptString(secret), /could not access/);
    rmSync(keyFile);
    assert.throws(() => b.decryptString(encrypted), /could not access/);
    assert.equal(existsSync(keyFile), false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
