// Gentle reminders for the owner about the things that save a business when a password or computer is lost. Pure logic.
export const CLOUD_COPY_DAYS = 7;      // protected copy to a cloud folder: weekly
export const TEST_RESTORE_DAYS = 90;   // a backup you have never opened is a hope, not a backup: test once a quarter
export type SafetyInput = { hasRecoveryCode: boolean; activeOwners: number; lastCloudCopy: Date | null; lastTestRestore: Date | null; now: Date };
export type SafetyReminder = { id: "recovery" | "second-owner" | "cloud-copy" | "test-restore"; text: string; action: string; go: "users" | "settings" };
const days = (from: Date | null, now: Date) => (from ? Math.floor((now.getTime() - from.getTime()) / 86400000) : null);

export function safetyReminders(i: SafetyInput): SafetyReminder[] {
  const out: SafetyReminder[] = [];
  if (!i.hasRecoveryCode) out.push({ id: "recovery", text: "You have no password recovery code. If you forget your password, you may be locked out of your books.", action: "Make recovery code now", go: "users" });
  if (i.activeOwners < 2) out.push({ id: "second-owner", text: "Only one owner account exists. Add a second owner, held by someone you trust, as a safety net.", action: "Add an owner", go: "users" });
  const c = days(i.lastCloudCopy, i.now);
  if (c === null || c >= CLOUD_COPY_DAYS) out.push({ id: "cloud-copy", text: c === null ? "No protected off-site copy has been made yet." : `Your last protected off-site copy was ${c} days ago.`, action: "Open backups", go: "settings" });
  const t = days(i.lastTestRestore, i.now);
  if (t === null || t >= TEST_RESTORE_DAYS) out.push({ id: "test-restore", text: t === null ? "You have never tested that a backup can be opened and restored." : `Your last backup test was ${t} days ago. Test once a quarter.`, action: "Open backups", go: "settings" });
  return out;
}
