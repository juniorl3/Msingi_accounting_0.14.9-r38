// Password-protected backup files (.msbak) for copying to a cloud-synced folder (OneDrive, Google Drive, Dropbox, iCloud Drive) or a USB drive.
// The file is encrypted on this computer before it leaves, so the cloud provider only ever stores unreadable data.
// AES-256-GCM, key from the passphrase with PBKDF2-SHA-256. The passphrase is never stored: if it is lost the file cannot be opened by anyone, including us.
const MAGIC = new TextEncoder().encode("MSBK1");          // file type and version
const ITERATIONS = 310_000;                               // OWASP's 2023 guidance for PBKDF2-HMAC-SHA256 is 600k; 310k keeps a large file responsive on a cheap PC
const SQLITE_HEADER = "SQLite format 3\0";
export const MIN_PASSPHRASE = 10;
export const PASSPHRASE_RULE = `Use at least ${MIN_PASSPHRASE} characters. A few unrelated words make a good passphrase.`;
export const validPassphrase = (p: string) => p.length >= MIN_PASSPHRASE && p.trim() === p;
export const isEncryptedBackup = (b: Uint8Array) => b.length > MAGIC.length && MAGIC.every((x, i) => b[i] === x);
export const looksLikeSqlite = (b: Uint8Array) => b.length >= 16 && new TextDecoder("latin1").decode(b.subarray(0, 16)) === SQLITE_HEADER;

const buf = (b: Uint8Array) => b as unknown as BufferSource;
async function keyFor(pass: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await globalThis.crypto.subtle.importKey("raw", buf(new TextEncoder().encode(pass.normalize("NFKC"))), "PBKDF2", false, ["deriveKey"]);
  return globalThis.crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: buf(salt), iterations }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** Layout: MAGIC | iterations (4 bytes) | salt (16) | iv (12) | ciphertext with its 16-byte authentication tag. */
export async function encryptBackup(plain: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (!validPassphrase(passphrase)) throw new Error(PASSPHRASE_RULE);
  if (!looksLikeSqlite(plain)) throw new Error("That is not a database file, so it was not encrypted.");
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16)), iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv: buf(iv) }, await keyFor(passphrase, salt, ITERATIONS), buf(plain)));
  const out = new Uint8Array(MAGIC.length + 4 + 16 + 12 + ct.length);
  out.set(MAGIC, 0); new DataView(out.buffer).setUint32(MAGIC.length, ITERATIONS); out.set(salt, MAGIC.length + 4); out.set(iv, MAGIC.length + 20); out.set(ct, MAGIC.length + 32);
  return out;
}

export async function decryptBackup(data: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (!isEncryptedBackup(data)) throw new Error("This is not a Msingi encrypted backup (.msbak) file.");
  const head = MAGIC.length + 32;
  if (data.length < head + 16) throw new Error("This backup file is damaged or incomplete.");
  const iterations = new DataView(data.buffer, data.byteOffset).getUint32(MAGIC.length);
  if (iterations < 100_000 || iterations > 5_000_000) throw new Error("This backup file is damaged.");
  const salt = data.slice(MAGIC.length + 4, MAGIC.length + 20), iv = data.slice(MAGIC.length + 20, head);
  let plain: Uint8Array;
  try { plain = new Uint8Array(await globalThis.crypto.subtle.decrypt({ name: "AES-GCM", iv: buf(iv) }, await keyFor(passphrase, salt, iterations), buf(data.slice(head)))); }
  catch { throw new Error("Wrong passphrase, or the file was changed or damaged. Nothing was restored."); }
  if (!looksLikeSqlite(plain)) throw new Error("The backup opened but is not a database. Nothing was restored.");
  return plain;
}
