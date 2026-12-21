import assert from "node:assert/strict";
import { decryptBackup, encryptBackup, isEncryptedBackup, looksLikeSqlite, validPassphrase } from "../src/backupCrypto.ts";

const db = new Uint8Array(5000); db.set(new TextEncoder().encode("SQLite format 3\0"), 0); for (let i = 16; i < db.length; i++) db[i] = (i * 31) % 251;
assert.ok(looksLikeSqlite(db)); assert.ok(!looksLikeSqlite(new Uint8Array(20)));
assert.ok(validPassphrase("correct horse battery") && !validPassphrase("short") && !validPassphrase(" leading space pass"));

const enc = await encryptBackup(db, "correct horse battery");
assert.ok(isEncryptedBackup(enc) && !looksLikeSqlite(enc), "the file starts with the Msingi marker and shows nothing of the database");
assert.ok(!new TextDecoder("latin1").decode(enc).includes("SQLite format"), "no readable header");
assert.deepEqual(await decryptBackup(enc, "correct horse battery"), db, "round trip");
const enc2 = await encryptBackup(db, "correct horse battery");
assert.notDeepEqual(enc, enc2, "fresh salt and nonce every time");

await assert.rejects(decryptBackup(enc, "wrong passphrase!!"), /Wrong passphrase/);
const tampered = enc.slice(); tampered[tampered.length - 20] ^= 1;
await assert.rejects(decryptBackup(tampered, "correct horse battery"), /Wrong passphrase, or the file was changed/, "any change is detected");
await assert.rejects(decryptBackup(new Uint8Array(100), "correct horse battery"), /not a Msingi encrypted backup/);
await assert.rejects(decryptBackup(enc.slice(0, 40), "correct horse battery"), /damaged/);
await assert.rejects(encryptBackup(db, "short"), /at least 10/);
await assert.rejects(encryptBackup(new Uint8Array(100), "correct horse battery"), /not a database/);
console.log("backupCrypto tests passed");
