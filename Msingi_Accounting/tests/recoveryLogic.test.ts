import assert from "node:assert/strict";
import { CODE_ALPHABET, formatRecoveryCode, generateRecoveryCode, looksLikeRecoveryCode, normaliseRecoveryCode } from "../src/recoveryLogic.ts";

const seen = new Set<string>();
for (let i = 0; i < 200; i++) { const c = generateRecoveryCode(); assert.match(c, /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/); assert.ok(looksLikeRecoveryCode(c)); assert.ok(![...c.replace(/-/g, "")].some(x => "01IO".includes(x)), "no look-alike characters"); seen.add(c); }
assert.equal(seen.size, 200, "codes do not repeat");
assert.equal(normaliseRecoveryCode(" abcd-efgh jklm_npqr "), "ABCDEFGHJKLMNPQR");
assert.ok(looksLikeRecoveryCode("abcd efgh jklm npqr")); assert.ok(!looksLikeRecoveryCode("ABCD-EFGH")); assert.ok(!looksLikeRecoveryCode("ABCD-EFGH-JKLM-NPQ0"));
assert.equal(formatRecoveryCode("ABCDEFGHJKLMNPQR"), "ABCD-EFGH-JKLM-NPQR"); assert.equal(CODE_ALPHABET.length, 32);
console.log("recoveryLogic tests passed");
