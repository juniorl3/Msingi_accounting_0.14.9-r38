// Owner password recovery by one-time recovery code.
import { db, withTransaction } from "./db";
import { hashPin, lockMs, randomSalt, validSecret, SECRET_RULE, verifyPin, waitText } from "./pinLogic";
import { generateRecoveryCode, looksLikeRecoveryCode, normaliseRecoveryCode, RECOVERY_RULE } from "./recoveryLogic";
import { recordAction } from "./posLog";

let ready = false;
async function ensure() {
  if (ready) return;
  const d = await db();
  await d.execute(`CREATE TABLE IF NOT EXISTS recovery_codes(user_id INTEGER PRIMARY KEY REFERENCES users(id),salt TEXT NOT NULL,hash TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,failed_count INTEGER NOT NULL DEFAULT 0,locked_until INTEGER NOT NULL DEFAULT 0)`);
  ready = true;
}

type Tx = { select: <T>(sql: string, p?: unknown[]) => Promise<T>; execute: (sql: string, p?: unknown[]) => Promise<{ rowsAffected: number }> };
async function store(tx: Tx, userId: number): Promise<string> {
  const code = generateRecoveryCode(), salt = randomSalt(), hash = await hashPin(normaliseRecoveryCode(code), salt);
  await tx.execute("INSERT INTO recovery_codes(user_id,salt,hash,failed_count,locked_until,created_at) VALUES(?,?,?,0,0,CURRENT_TIMESTAMP) ON CONFLICT(user_id) DO UPDATE SET salt=excluded.salt,hash=excluded.hash,failed_count=0,locked_until=0,created_at=CURRENT_TIMESTAMP", [userId, salt, hash]);
  return code;
}

export async function hasRecoveryCode(userId: number): Promise<boolean> {
  await ensure(); const d = await db();
  return (await d.select<Array<{ n: number }>>("SELECT COUNT(*) n FROM recovery_codes WHERE user_id=?", [userId]))[0].n > 0;
}

/** Makes a new recovery code for an owner and returns it. Show it once: only a hash is kept. Any earlier code stops working. Only that owner can make theirs. */
export async function createRecoveryCode(userId: number): Promise<string> {
  await ensure();
  return withTransaction(async tx => {
    const u = (await tx.select<Array<{ role: string; is_active: number }>>("SELECT role,is_active FROM users WHERE id=?", [userId]))[0];
    if (!u || !u.is_active || u.role !== "owner") throw new Error("Only an owner account can have a recovery code.");
    const code = await store(tx, userId);
    await recordAction(tx, { kind: "user", userId, reason: "Recovery code created", detail: { id: userId } });
    await tx.execute("INSERT INTO audit_log(event_type,entity_type,entity_id,details) VALUES('UPDATE','recovery_code',?,?)", [String(userId), JSON.stringify({ by: userId })]);
    return code;
  });
}

const BAD = "That username and recovery code do not match.";
const unknownFails = new Map<string, { n: number; until: number }>();
/**
 * Sets a new password for an owner who proves they hold the recovery code. The code is used up and a new one is returned, to be shown once.
 * Wrong tries lock that owner (1 minute, doubling to 15), the same as sign-in. An unknown username or an owner with no code gets the same message.
 */
export async function recoverOwnerPassword(username: string, code: string, newSecret: string): Promise<{ userId: number; newCode: string }> {
  await ensure();
  if (!validSecret(newSecret)) throw new Error(SECRET_RULE);
  if (!looksLikeRecoveryCode(code)) throw new Error(RECOVERY_RULE);
  const key = username.trim().toLowerCase(), now = Date.now(), d = await db();
  const r = (await d.select<Array<{ id: number; salt: string; hash: string; failed_count: number; locked_until: number }>>(
    "SELECT u.id,c.salt,c.hash,c.failed_count,c.locked_until FROM users u JOIN recovery_codes c ON c.user_id=u.id WHERE u.username=? COLLATE NOCASE AND u.role='owner' AND u.is_active=1", [key]))[0];
  if (!r) {
    const u = unknownFails.get(key) ?? { n: 0, until: 0 };
    if (u.until > now) throw new Error(`Too many wrong attempts. Try again in ${waitText(u.until - now)}.`);
    await hashPin(normaliseRecoveryCode(code), "00".repeat(16));
    const n = u.n + 1, lock = lockMs(n);
    if (unknownFails.size > 500) unknownFails.clear();
    unknownFails.set(key, { n, until: lock ? now + lock : 0 });
    throw new Error(BAD);
  }
  if (r.locked_until > now) throw new Error(`Too many wrong attempts. Try again in ${waitText(r.locked_until - now)}.`);
  if (!(await verifyPin(normaliseRecoveryCode(code), r.salt, r.hash))) {
    const fails = r.failed_count + 1, lock = lockMs(fails);
    await d.execute("UPDATE recovery_codes SET failed_count=?,locked_until=? WHERE user_id=?", [fails, lock ? now + lock : 0, r.id]);
    await recordAction(d, { kind: "login_failed", userId: r.id, reason: `Wrong recovery code (${fails} in a row)` });
    throw new Error(lock ? `${BAD} Locked for ${waitText(lock)}.` : BAD);
  }
  const salt = randomSalt(), hash = await hashPin(newSecret, salt);
  return withTransaction(async tx => {
    if (!(await tx.execute("UPDATE users SET pin_salt=?,pin_hash=?,failed_count=0,locked_until=0 WHERE id=?", [salt, hash, r.id])).rowsAffected) throw new Error("User not found.");
    const newCode = await store(tx, r.id);   // the used code is replaced in the same step, so it can never be used twice
    await recordAction(tx, { kind: "user", userId: r.id, reason: "Password reset with recovery code", detail: { id: r.id } });
    await tx.execute("INSERT INTO audit_log(event_type,entity_type,entity_id,details) VALUES('UPDATE','user_pin',?,?)", [String(r.id), JSON.stringify({ by: r.id, via: "recovery_code" })]);
    return { userId: r.id, newCode };
  });
}
