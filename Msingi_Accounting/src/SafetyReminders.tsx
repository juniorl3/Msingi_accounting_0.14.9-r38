import { useEffect, useState } from "react";
import { db } from "./db";
import { getLastCloudCopy } from "./backupApi";
import { hasRecoveryCode } from "./recoveryDb";
import { listUsers } from "./usersDb";
import { safetyReminders } from "./safetyLogic";
import type { SafetyReminder } from "./safetyLogic";
import type { AppUser } from "./permissions";
import { createRecoveryCode } from "./recoveryDb";
import { RecoveryCodeShow } from "./Auth";
import { getActiveBusiness } from "./business";

export async function getLastTestRestore(): Promise<Date | null> {
  const r = (await (await db()).select<Array<{ value: string }>>("SELECT value FROM settings WHERE key='last_test_restore_at'"))[0];
  const t = r ? new Date(r.value) : null; return t && !isNaN(t.getTime()) ? t : null;
}
export async function markTestRestore(): Promise<void> {
  await (await db()).execute("INSERT INTO settings(key,value) VALUES('last_test_restore_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [new Date().toISOString()]);
}

/** Owner-only reminders on the dashboard. Quiet when everything is in order, and never in the way of the sign-in or a sale. */
export default function SafetyReminders({ me, version, onGo, onNotice }: { me: AppUser; version: number; onGo: (page: "users" | "settings") => void; onNotice: (m: string) => void }) {
  const [items, setItems] = useState<SafetyReminder[]>([]), [code, setCode] = useState<string | null>(null), [business, setBusiness] = useState(""), [tick, setTick] = useState(0);
  async function makeCode() { try { setBusiness((await getActiveBusiness()).name); setCode(await createRecoveryCode(me.id)); } catch (e) { onNotice(e instanceof Error ? e.message : String(e)); } }
  useEffect(() => {
    if (me.role !== "owner") { setItems([]); return; }
    (async () => {
      const [has, users, cloud, test] = await Promise.all([hasRecoveryCode(me.id), listUsers(), getLastCloudCopy(), getLastTestRestore()]);
      setItems(safetyReminders({ hasRecoveryCode: has, activeOwners: users.filter(u => u.role === "owner" && u.active).length, lastCloudCopy: cloud.at, lastTestRestore: test, now: new Date() }));
    })().catch(() => setItems([]));
  }, [me.id, me.role, version, tick]);
  if (!items.length) return null;
  return <div className="note" style={{ margin: "0 0 16px", borderColor: "#d69e2e" }}><b>Keep your books safe</b>
    {items.map(r => <span key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "center", marginTop: 6 }}><span>{r.text}</span><button className="secondary" onClick={() => (r.id === "recovery" ? void makeCode() : onGo(r.go))}>{r.action}</button></span>)}
    {code && <RecoveryCodeShow code={code} username={me.username} business={business} onDone={() => { setCode(null); setTick(t => t + 1); onNotice("Recovery code saved."); }} />}</div>;
}
