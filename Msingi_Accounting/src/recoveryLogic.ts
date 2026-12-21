// Recovery codes for owner accounts. Pure functions; the database part is in recoveryDb.ts.
// Msingi works offline and has no server to send a reset email, so the owner keeps a one-time recovery code instead.
// The code is shown once and only a salted hash is stored. Using it sets a new password and issues a fresh code.

/** No 0, O, 1 or I, so a code copied from paper is hard to misread. 32 characters = 5 bits each, 16 characters = 80 bits. */
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 16;

export function generateRecoveryCode(): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  const raw = [...bytes].map(b => CODE_ALPHABET[b % CODE_ALPHABET.length]).join(""); // 256 is a multiple of 32, so there is no bias
  return formatRecoveryCode(raw);
}
export const formatRecoveryCode = (raw: string) => (raw.match(/.{1,4}/g) ?? []).join("-");
/** What the person typed, reduced to the letters and digits that count: case, spaces and dashes do not matter. */
export const normaliseRecoveryCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export const looksLikeRecoveryCode = (s: string) => { const n = normaliseRecoveryCode(s); return n.length === CODE_LENGTH && [...n].every(c => CODE_ALPHABET.includes(c)); };
export const RECOVERY_RULE = "A recovery code is 16 letters and numbers, like ABCD-EFGH-JKLM-NPQR.";
