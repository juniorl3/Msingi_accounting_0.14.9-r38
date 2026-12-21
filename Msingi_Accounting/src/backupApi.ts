import { invoke } from "@tauri-apps/api/core";
import { db } from "./db";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { readFile, writeFile } from "@tauri-apps/plugin-fs";
import { decryptBackup, encryptBackup, isEncryptedBackup } from "./backupCrypto";

export type BackupFile = { name: string; sizeBytes: number; modified: Date };
export const BACKUP_REMINDER_DAYS = 7;

function stamp(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Saves a consistent copy of the whole database (VACUUM INTO) to Documents/Msingi Backups. */
export async function backupNow(label?: string): Promise<{ path: string; name: string }> {
  const dir = await invoke<string>("prepare_backup_dir");
  const d = await db();
  const safeLabel = label ? "-" + label.replace(/[^a-z0-9-]/gi, "") : "";
  const name = `msingi-backup-${stamp()}${safeLabel}.db`;
  const path = `${dir}/${name}`;
  await d.execute(`VACUUM INTO '${path.replace(/'/g, "''")}'`);
  await d.execute("INSERT INTO settings(key,value) VALUES('last_backup_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [new Date().toISOString()]);
  await d.execute("INSERT INTO audit_log(event_type,entity_type,entity_id,details) VALUES('BACKUP','database',?,?)", [name, JSON.stringify({ path })]);
  return { path, name };
}

export async function getLastBackup(): Promise<Date | null> {
  const d = await db();
  const rows = await d.select<Array<{ value: string }>>("SELECT value FROM settings WHERE key='last_backup_at'");
  if (!rows.length) return null;
  const t = new Date(rows[0].value);
  return isNaN(t.getTime()) ? null : t;
}

export function daysSince(date: Date | null): number | null {
  return date ? Math.floor((Date.now() - date.getTime()) / 86400000) : null;
}

export async function listBackups(): Promise<BackupFile[]> {
  const rows = await invoke<Array<[string, number, number]>>("list_backups");
  return rows.map(([name, sizeBytes, secs]) => ({ name, sizeBytes, modified: new Date(secs * 1000) }));
}

export async function openBackupFolder() {
  await invoke("open_backup_folder");
}

/**
 * Stages a restore. A fresh backup of the current data is made first. The restored data is
 * swapped in when the app next starts, so the app must be quit and reopened.
 */
export async function stageRestore(name: string): Promise<{ safetyBackup: string }> {
  const safety = await backupNow("before-restore");
  const d = await db();
  const rows = await d.select<Array<{ file: string }>>("SELECT file FROM pragma_database_list WHERE name='main'");
  const file = rows[0]?.file;
  if (!file) throw new Error("Could not locate the live database.");
  const dbDir = file.substring(0, Math.max(file.lastIndexOf("/"), file.lastIndexOf("\\")));   // Mac and Windows paths
  await invoke("stage_restore", { name, dbDir });
  return { safetyBackup: safety.name };
}

export async function quitApp() {
  await invoke("quit_app");
}

// ---------- optional: password-protected copy for a cloud-synced folder ----------
const setting = async (key: string) => (await (await db()).select<Array<{ value: string }>>("SELECT value FROM settings WHERE key=?", [key]))[0]?.value ?? null;
const putSetting = async (key: string, value: string) => { await (await db()).execute("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", [key, value]); };
const dirOf = (p: string) => p.substring(0, Math.max(p.lastIndexOf("/"), p.lastIndexOf("\\")));

export async function getLastCloudCopy(): Promise<{ at: Date | null; folder: string }> {
  const at = await setting("last_encrypted_copy_at");
  return { at: at && !isNaN(new Date(at).getTime()) ? new Date(at) : null, folder: (await setting("encrypted_copy_folder")) ?? "" };
}

/**
 * Makes a fresh backup, encrypts it with the passphrase and saves the .msbak file where the person chooses (normally their OneDrive, Google Drive,
 * Dropbox or iCloud Drive folder, which then uploads it). Returns null if they cancel the save window.
 */
export async function saveEncryptedCopy(passphrase: string): Promise<{ path: string } | null> {
  const made = await backupNow("cloud");
  const plain = await readFile(made.path);
  const bytes = await encryptBackup(plain, passphrase);          // stops here on a weak passphrase, before anything is saved
  const folder = await setting("encrypted_copy_folder");
  const name = made.name.replace(/\.db$/, ".msbak");
  const path = await saveDialog({ defaultPath: folder ? `${folder}/${name}` : name, filters: [{ name: "Msingi encrypted backup", extensions: ["msbak"] }] });
  if (!path) return null;
  await writeFile(path, bytes);
  await putSetting("encrypted_copy_folder", dirOf(path)); await putSetting("last_encrypted_copy_at", new Date().toISOString());
  const d = await db();
  await d.execute("INSERT INTO audit_log(event_type,entity_type,entity_id,details) VALUES('BACKUP','encrypted_copy',?,?)", [name, JSON.stringify({ folder: dirOf(path) })]);
  return { path };
}

/**
 * Opens an encrypted copy, decrypts it and puts the database in the backup list as a normal backup. The person then restores it the usual way
 * (type RESTORE, quit and reopen), which makes its own safety copy first. Returns null if they cancel.
 */
export async function importEncryptedCopy(passphrase: string): Promise<{ name: string } | null> {
  const picked = await openDialog({ multiple: false, directory: false, filters: [{ name: "Msingi encrypted backup", extensions: ["msbak"] }] });
  if (!picked || Array.isArray(picked)) return null;
  const data = await readFile(picked);
  if (!isEncryptedBackup(data)) throw new Error("That is not a Msingi encrypted backup (.msbak) file.");
  const plain = await decryptBackup(data, passphrase);
  const dir = await invoke<string>("prepare_backup_dir");
  const name = `msingi-backup-${stamp()}-from-cloud.db`;
  await writeFile(`${dir}/${name}`, plain);
  return { name };
}
