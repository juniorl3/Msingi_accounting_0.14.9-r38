import { useEffect, useState } from "react";
import BrandMark from "./BrandMark";
import { createUser, login, verifyApprover } from "./usersDb";
import { createRecoveryCode, hasRecoveryCode, recoverOwnerPassword } from "./recoveryDb";
import { RECOVERY_RULE, looksLikeRecoveryCode } from "./recoveryLogic";
import { showPrintPreview } from "./printPreview";
import { esc } from "./docPrint";
import type { AppUser } from "./permissions";
import type { OverrideRequest } from "./authorize";
import { SECRET_RULE, USERNAME_RULE, suggestUsername, validSecret, validUsername } from "./pinLogic";
import SecretInput from "./SecretInput";
import { Legal } from "./About";
import LangSwitch from "./LangSwitch";
import { Modal, msg } from "./ui";

const LAST_KEY = "msingi_last_username";
const lastUsername = () => { try { return localStorage.getItem(LAST_KEY) ?? ""; } catch { return ""; } };
const rememberUsername = (u: string) => { try { localStorage.setItem(LAST_KEY, u); } catch { /* the username is just not remembered */ } };

/** Asks for a new password or PIN twice. */
export function SecretSetter({ title, onSet, onCancel }: { title: string; onSet: (secret: string) => void; onCancel: () => void }) {
  const [a, setA] = useState(""), [b, setB] = useState("");
  const problem = a === "" ? "" : !validSecret(a) ? SECRET_RULE : b !== "" && a !== b ? "The two entries do not match." : "";
  const ok = validSecret(a) && a === b;
  return <Modal eyebrow="PASSWORD OR PIN" title={title} onClose={onCancel}>
    <p style={{ fontSize: 12, color: "#718094", margin: "0 0 8px" }}>{SECRET_RULE}</p>
    <SecretInput label="New password or PIN" value={a} onChange={setA} autoFocus keypad={false} />
    <SecretInput label="Type it again" value={b} onChange={setB} onEnter={() => ok && onSet(a)} keypad={false} />
    {problem && <p className="red-text" role="alert">{problem}</p>}
    <div style={{ display: "flex", gap: 10, marginTop: 14 }}><button className="primary" disabled={!ok} onClick={() => onSet(a)}>Save</button><button className="secondary" onClick={onCancel}>Cancel</button></div>
  </Modal>;
}


/** Shows a recovery code once, with a printable copy. The person must confirm they have kept it before going on. */
export function RecoveryCodeShow({ code, username, business, onDone, title = "Your recovery code" }: { code: string; username: string; business: string; onDone: () => void; title?: string }) {
  const [kept, setKept] = useState(false);
  const printIt = () => showPrintPreview("Recovery code", `<style>body{font:14px sans-serif;margin:32px}.code{font:700 26px monospace;letter-spacing:2px;border:2px solid #243448;padding:14px 18px;display:inline-block;margin:10px 0}</style>
    <h1 style="font-size:20px">${esc(business || "Msingi Accounting")}: owner recovery code</h1><p>Username: <b>${esc(username)}</b></p><div class="code">${esc(code)}</div>
    <p>If the owner forgets their password, choose <b>Forgot password?</b> on the sign-in screen and enter this code. It works once; a new code is shown after each use.</p>
    <p><b>Keep this paper locked away</b>, apart from the computer. Anyone who has this code can take over the owner account.</p>`);
  return <Modal eyebrow="KEEP THIS SAFE" title={title} onClose={() => { /* must confirm */ }}>
    <p style={{ fontSize: 13, lineHeight: 1.5, margin: "0 0 10px" }}>If you ever forget your password, this code lets you set a new one. Msingi works offline and cannot email you a reset link, so <b>this code is the only way back in</b> if no other owner can reset your password.</p>
    <div style={{ font: "700 24px monospace", letterSpacing: 2, textAlign: "center", border: "2px solid #243448", borderRadius: 8, padding: "14px 10px", userSelect: "all" }}>{code}</div>
    <p style={{ fontSize: 12, color: "#718094", margin: "10px 0" }}>It is shown only once and is not stored in a readable form. Print it or write it down, and keep it locked away, not on this computer. Anyone who has it can take over the owner account.</p>
    <div className="table-actions"><button className="secondary" onClick={printIt}>Print</button></div>
    <label className="check-label" style={{ marginTop: 12 }}><input type="checkbox" checked={kept} onChange={e => setKept(e.target.checked)} /><span><b>I have written it down and stored it safely</b></span></label>
    <div style={{ display: "flex", gap: 10, marginTop: 14 }}><button className="primary" disabled={!kept} onClick={onDone}>Continue</button></div>
  </Modal>;
}

/** "Forgot password?" for an owner: username + recovery code + a new password. Other users ask an owner to reset theirs in Users. */
function ForgotPassword({ onClose, onRecovered }: { onClose: () => void; onRecovered: (username: string, newCode: string) => void }) {
  const [username, setUsername] = useState(lastUsername()), [code, setCode] = useState(""), [a, setA] = useState(""), [b, setB] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const ok = username.trim().length >= 2 && looksLikeRecoveryCode(code) && validSecret(a) && a === b;
  async function go() {
    if (!ok) return; setBusy(true); setErr("");
    try { const r = await recoverOwnerPassword(username, code, a); onRecovered(username.trim(), r.newCode); } catch (e) { setErr(msg(e)); }
    setBusy(false);
  }
  return <Modal eyebrow="OWNER PASSWORD" title="Forgot your password?" onClose={onClose}>
    <p style={{ fontSize: 12.5, lineHeight: 1.5, margin: "0 0 8px" }}><b>Owner:</b> enter your username and the recovery code you saved when you set up Msingi. <b>Cashier or manager:</b> ask the owner to set a new password for you in Users.</p>
    <label>Owner username<input value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="off" autoComplete="off" spellCheck={false} /></label>
    <label>Recovery code<input value={code} onChange={e => setCode(e.target.value)} placeholder="ABCD-EFGH-JKLM-NPQR" autoCapitalize="characters" autoComplete="off" spellCheck={false} /></label>
    {code !== "" && !looksLikeRecoveryCode(code) && <p className="red-text" role="alert">{RECOVERY_RULE}</p>}
    <SecretInput label="New password or PIN" value={a} onChange={setA} keypad={false} />
    <SecretInput label="Type it again" value={b} onChange={setB} onEnter={go} keypad={false} />
    {a !== "" && !validSecret(a) && <p className="red-text" role="alert">{SECRET_RULE}</p>}
    {b !== "" && a !== b && <p className="red-text" role="alert">The two entries do not match.</p>}
    {err && <p className="red-text" role="alert">{err}</p>}
    <div style={{ display: "flex", gap: 10, marginTop: 14 }}><button className="primary" disabled={busy || !ok} onClick={go}>{busy ? "Checking…" : "Set new password"}</button><button className="secondary" onClick={onClose}>Cancel</button></div>
  </Modal>;
}

/** In Users (owners only): makes or replaces your recovery code. */
export function RecoveryPanel({ me, business, onNotice }: { me: AppUser; business: string; onNotice: (m: string) => void }) {
  const [has, setHas] = useState<boolean | null>(null), [code, setCode] = useState<string | null>(null), [ask, setAsk] = useState(false);
  useEffect(() => { hasRecoveryCode(me.id).then(setHas).catch(() => setHas(null)); }, [me.id]);
  if (me.role !== "owner") return null;
  async function make() { try { setCode(await createRecoveryCode(me.id)); setHas(true); setAsk(false); } catch (e) { onNotice(msg(e)); } }
  return <div className="note" style={{ marginBottom: 12, borderColor: has === false ? "#d69e2e" : undefined }}>
    <b>Password recovery for {me.name}</b>
    <span>{has === false ? "You have no recovery code yet. Without one, a forgotten owner password can only be reset by another owner. " : has ? "A recovery code is set. " : ""}Make a code, print it and keep it locked away. {has ? "Making a new code cancels the old one." : ""}</span>
    <span style={{ display: "block", marginTop: 6 }}>{ask ? <>Replace your current code? <button className="secondary" onClick={make}>Yes, make a new code</button> <button className="text-button" onClick={() => setAsk(false)}>No</button></> : <button className="secondary" onClick={() => has ? setAsk(true) : void make()}>{has ? "Make a new recovery code" : "Make my recovery code"}</button>}</span>
    {code && <RecoveryCodeShow code={code} username={me.username} business={business} onDone={() => { setCode(null); onNotice("Recovery code saved."); }} />}
  </div>;
}

/** First launch (or the first launch after updating from a version without accounts): create the owner. */
export function FirstRun({ onDone }: { onDone: (u: AppUser) => void }) {
  const [pending, setPending] = useState<{ user: AppUser; code: string } | null>(null);
  const [name, setName] = useState(""), [username, setUsername] = useState(""), [touched, setTouched] = useState(false), [a, setA] = useState(""), [b, setB] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const shownUsername = touched ? username : name.trim().length >= 2 ? suggestUsername(name) : "";
  const ok = name.trim().length >= 2 && validUsername(shownUsername) && validSecret(a) && a === b;
  async function create() {
    if (!ok) return; setBusy(true); setErr("");
    try { await createUser({ name, username: shownUsername, role: "owner", secret: a }); const u = await login(shownUsername, a); rememberUsername(u.username); const code = await createRecoveryCode(u.id).catch(() => ""); if (code) setPending({ user: u, code }); else onDone(u); } catch (e) { setErr(msg(e)); }
    setBusy(false);
  }
  if (pending) return <main className="loading"><RecoveryCodeShow code={pending.code} username={pending.user.username} business="" onDone={() => onDone(pending.user)} /></main>;
  return <main className="loading" style={{ gap: 12, padding: "24px 0" }}>
    <div style={{ position: "fixed", top: 14, right: 16 }}><LangSwitch /></div><BrandMark size={56}/><h2>Welcome to Msingi</h2>
    <p style={{ maxWidth: 440, textAlign: "center", lineHeight: 1.5, margin: 0 }}>Create the owner account. The owner adds cashiers and managers and can see everything. Choose a password or PIN you will remember. Next you get a recovery code: print it and keep it safe, it is how you get back in if you forget your password.</p>
    <form className="auth-form" onSubmit={e => { e.preventDefault(); void create(); }}>
      <label>Your name<input value={name} onChange={e => setName(e.target.value)} autoFocus placeholder="e.g. Juma Hassan" /></label>
      <label>Username (used to sign in)<input value={shownUsername} onChange={e => { setTouched(true); setUsername(e.target.value); }} autoCapitalize="off" spellCheck={false} /></label>
      <SecretInput label="Password or PIN" value={a} onChange={setA} keypad={false} />
      <SecretInput label="Type it again" value={b} onChange={setB} keypad={false} />
      {shownUsername && !validUsername(shownUsername) && <p className="red-text" role="alert">{USERNAME_RULE}</p>}
      {a !== "" && !validSecret(a) && <p className="red-text" role="alert">{SECRET_RULE}</p>}
      {b !== "" && a !== b && <p className="red-text" role="alert">The two entries do not match.</p>}
      {err && <p className="red-text" role="alert">{err}</p>}
      <button className="primary" type="submit" disabled={busy || !ok}>{busy ? "Creating…" : "Create owner account"}</button>
    </form>
    <Legal />
  </main>;
}

/** Sign in with a username and a password or PIN. Also used as the lock screen (then `locked` is the user who was signed in). */
export function LoginScreen({ business, locked, onLogin }: { business: string; locked?: AppUser; onLogin: (u: AppUser) => void }) {
  const [username, setUsername] = useState(locked?.username ?? lastUsername()), [secret, setSecret] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false), [fresh, setFresh] = useState<{ username: string; code: string } | null>(null);
  async function go() {
    if (!username.trim() || !secret) return; setBusy(true); setErr("");
    try { const u = await login(username, secret); rememberUsername(u.username); onLogin(u); } catch (e) { setErr(msg(e)); setSecret(""); }
    setBusy(false);
  }
  return <main className="loading" style={{ gap: 12 }}>
    <div style={{ position: "fixed", top: 14, right: 16 }}><LangSwitch /></div><BrandMark size={56}/><h2>{business || "Msingi Accounting"}</h2>
    <p style={{ margin: 0 }}>{locked ? `Locked. ${locked.name}, enter your password to continue, or sign in as someone else.` : "Sign in"}</p>
    <form className="auth-form" onSubmit={e => { e.preventDefault(); void go(); }}>
      <label>Username<input value={username} onChange={e => setUsername(e.target.value)} autoFocus={!username} autoCapitalize="off" autoComplete="off" spellCheck={false} /></label>
      <SecretInput label="Password or PIN" value={secret} onChange={setSecret} autoFocus={!!username} />
      {err && <p className="red-text" role="alert">{err}</p>}
      <button className="primary" type="submit" disabled={busy || !username.trim() || !secret}>{busy ? "Signing in…" : "Sign in"}</button>
      <button type="button" className="text-button" onClick={() => setForgot(true)}>Forgot password?</button>
    </form>
    {forgot && <ForgotPassword onClose={() => setForgot(false)} onRecovered={(u, code) => { setForgot(false); setUsername(u); setFresh({ username: u, code }); }} />}
    {fresh && <RecoveryCodeShow title="Password changed. Here is your new recovery code" code={fresh.code} username={fresh.username} business={business} onDone={() => { setFresh(null); setErr(""); }} />}
    <Legal />
  </main>;
}

/** Shown on top of any screen when the signed-in user needs a manager to approve an action. */
export function OverrideDialog({ req, onDone }: { req: OverrideRequest; onDone: (approver: AppUser | null) => void }) {
  const [secret, setSecret] = useState(""), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  async function go() {
    if (!secret) return; setBusy(true); setErr("");
    try { const a = await verifyApprover(secret, req.perm, req.pct); if (a) { onDone(a); return; } setErr("That does not belong to someone who can approve this."); } catch (e) { setErr(msg(e)); }
    setSecret(""); setBusy(false);
  }
  return <Modal eyebrow="MANAGER APPROVAL" title="Approval needed" onClose={() => onDone(null)}>
    <p style={{ fontSize: 14, margin: "0 0 10px" }}>{req.label}</p>
    <SecretInput label="Manager's password or PIN" value={secret} onChange={setSecret} onEnter={go} autoFocus />
    {err && <p className="red-text" role="alert">{err}</p>}
    <div style={{ display: "flex", gap: 10, marginTop: 14 }}><button className="primary" disabled={busy || !secret} onClick={go}>{busy ? "Checking…" : "Approve"}</button><button className="secondary" onClick={() => onDone(null)}>Cancel</button></div>
  </Modal>;
}
