import { useEffect, useState } from "react";
import { Cloud, Download, FolderOpen, RotateCcw, X } from "lucide-react";
import { markTestRestore } from "./SafetyReminders";
import { PASSPHRASE_RULE, validPassphrase } from "./backupCrypto";
import { BACKUP_REMINDER_DAYS, BackupFile, backupNow, daysSince, getLastBackup, getLastCloudCopy, importEncryptedCopy, listBackups, openBackupFolder, quitApp, saveEncryptedCopy, stageRestore } from "./backupApi";

const fmtSize = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB");
const fmtDate = (d: Date) => d.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });

export default function BackupPanel({ onNotice, onBackedUp }: { onNotice: (m: string) => void; onBackedUp: (d: Date) => void }) {
  const [last, setLast] = useState<Date | null>(null), [files, setFiles] = useState<BackupFile[]>([]), [busy, setBusy] = useState(false);
  const [cloud, setCloud] = useState<null | "save" | "open">(null), [pass, setPass] = useState(""), [pass2, setPass2] = useState(""), [ack, setAck] = useState(false), [cloudInfo, setCloudInfo] = useState<{ at: Date | null; folder: string }>({ at: null, folder: "" });
  const [target, setTarget] = useState<BackupFile | null>(null), [typed, setTyped] = useState(""), [staged, setStaged] = useState<string | null>(null);
  async function load() {
    try { setLast(await getLastBackup()); setFiles(await listBackups()); setCloudInfo(await getLastCloudCopy()); } catch (e) { onNotice(String(e)); }
  }
  useEffect(() => { load(); }, []);
  async function runBackup() {
    setBusy(true);
    try { const r = await backupNow(); onBackedUp(new Date()); onNotice(`Backup saved: ${r.name} (in Documents → Msingi Backups).`); await load(); }
    catch (e) { onNotice("Backup failed: " + (e instanceof Error ? e.message : String(e))); }
    setBusy(false);
  }
  const closeCloud = () => { setCloud(null); setPass(""); setPass2(""); setAck(false); };
  async function runCloud() {
    setBusy(true);
    try {
      if (cloud === "save") { const r = await saveEncryptedCopy(pass); if (r) { onBackedUp(new Date()); onNotice(`Encrypted copy saved to ${r.path}. Your cloud app will upload it. Keep the passphrase safe: without it the file cannot be opened.`); closeCloud(); } }
      else { const r = await importEncryptedCopy(pass); if (r) { onNotice(`Backup opened and added to the list below as ${r.name}. Choose Restore next to it to use it.`); closeCloud(); } }
      await load();
    } catch (e) { onNotice((cloud === "save" ? "Encrypted copy failed: " : "Could not open the backup: ") + (e instanceof Error ? e.message : String(e))); }
    setBusy(false);
  }
  async function runRestore() {
    if (!target || typed.trim().toUpperCase() !== "RESTORE") return;
    setBusy(true);
    try { const r = await stageRestore(target.name); setStaged(r.safetyBackup); setTarget(null); setTyped(""); await load(); }
    catch (e) { onNotice("Restore could not be prepared: " + (e instanceof Error ? e.message : String(e))); }
    setBusy(false);
  }
  const age = daysSince(last);
  return <section className="panel settings-panel backup-panel">
    <h3>Backup &amp; restore</h3>
    <p>Backups are full copies of your accounting database, saved in <b>Documents → Msingi Backups</b>. Copy them to a USB drive regularly. These files are not password-protected, so keep them somewhere safe; for the cloud use the protected copy below.</p>
    <div className={"backup-status "+(age===null||age>=BACKUP_REMINDER_DAYS?"due":"ok")}>{last?`Last backup: ${fmtDate(last)} (${age===0?"today":age+" day(s) ago"})`:"No backup has been made yet."}</div>
    <div className="table-actions wrap"><button className="primary" disabled={busy} onClick={runBackup}><Download size={16}/> {busy?"Working…":"Back up now"}</button><button className="secondary" onClick={()=>openBackupFolder().catch(e=>onNotice(String(e)))}><FolderOpen size={16}/> Open backup folder</button></div>
    <div className="note" style={{marginTop:14}}><b>Optional: protected copy for the cloud</b><span>Msingi does not connect to any cloud service and never needs the internet. If you want an off-site copy, Msingi makes a <b>password-protected</b> file and you save it into your OneDrive, Google Drive, Dropbox or iCloud Drive folder; that app uploads it. Only you hold the passphrase, so the cloud company cannot read your books. {cloudInfo.at?`Last protected copy: ${fmtDate(cloudInfo.at)}${cloudInfo.folder?` in ${cloudInfo.folder}`:""}.`:"No protected copy has been made yet."}</span>
      <span style={{display:"block",marginTop:8}}><button className="secondary" disabled={busy} onClick={()=>{setCloud("save");setAck(false);}}><Cloud size={14}/> Save protected copy…</button> <button className="secondary" disabled={busy} onClick={()=>{setCloud("open");setAck(true);}}>Open a protected copy…</button></span>
      <span style={{display:"block",marginTop:8}}><b>Good habit:</b> a protected copy every week, a copy on a USB drive kept elsewhere every month, and a test restore every quarter (open a copy on another computer and check your figures). <button className="text-button" onClick={()=>markTestRestore().then(()=>onNotice("Backup test recorded. Msingi will remind you again in 3 months.")).catch(e=>onNotice(String(e)))}>I tested a restore</button></span></div>
    <div className="table-wrap" style={{marginTop:16}}><table><thead><tr><th>BACKUP FILE</th><th>SAVED</th><th className="right">SIZE</th><th></th></tr></thead><tbody>
      {files.map(f=><tr key={f.name}><td className="description">{f.name}</td><td>{fmtDate(f.modified)}</td><td className="right">{fmtSize(f.sizeBytes)}</td><td className="right"><button className="text-button" onClick={()=>{setTarget(f);setTyped("");}}><RotateCcw size={13}/> Restore</button></td></tr>)}
      {!files.length&&<tr><td colSpan={4} className="empty">No backup files found yet. To restore on another computer, copy a backup file into the Documents → Msingi Backups folder first.</td></tr>}
    </tbody></table></div>
    {cloud&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)closeCloud()}}><div className="modal">
      <div className="modal-head"><div><span className="eyebrow">PASSWORD-PROTECTED COPY</span><h2>{cloud==="save"?"Save a protected copy":"Open a protected copy"}</h2></div><button type="button" className="icon-button" onClick={closeCloud}><X/></button></div>
      {cloud==="save"?<>
        <p style={{fontSize:12.5,lineHeight:1.5,margin:"0 0 8px"}}>{PASSPHRASE_RULE} This is <b>not</b> your sign-in password. Choose where to save the file next: pick your cloud folder.</p>
        <label>Passphrase<input type="password" value={pass} onChange={e=>setPass(e.target.value)} autoFocus autoComplete="new-password"/></label>
        <label>Type it again<input type="password" value={pass2} onChange={e=>setPass2(e.target.value)} autoComplete="new-password"/></label>
        {pass!==""&&!validPassphrase(pass)&&<p className="red-text" role="alert">{PASSPHRASE_RULE}</p>}
        {pass2!==""&&pass!==pass2&&<p className="red-text" role="alert">The two entries do not match.</p>}
        <label className="check-label"><input type="checkbox" checked={ack} onChange={e=>setAck(e.target.checked)}/><span><b>I understand that if I lose this passphrase, nobody can open the file</b><small>Write it down and keep it somewhere safe, apart from this computer.</small></span></label>
      </>:<>
        <p style={{fontSize:12.5,lineHeight:1.5,margin:"0 0 8px"}}>Enter the passphrase used when the copy was saved, then choose the .msbak file. It is added to the backup list; nothing changes until you restore it.</p>
        <label>Passphrase<input type="password" value={pass} onChange={e=>setPass(e.target.value)} autoFocus autoComplete="off"/></label>
      </>}
      <button className="primary submit" disabled={busy||!pass||(cloud==="save"&&(!validPassphrase(pass)||pass!==pass2||!ack))} onClick={runCloud}>{busy?"Working…":cloud==="save"?"Choose where to save":"Choose the file"}</button>
    </div></div>}
    {target&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setTarget(null)}}><div className="modal">
      <div className="modal-head"><div><span className="eyebrow">CONTROLLED ACTION</span><h2>Restore this backup?</h2></div><button type="button" className="icon-button" onClick={()=>setTarget(null)}><X/></button></div>
      <div className="note"><b>{target.name}</b><span>Saved {fmtDate(target.modified)}. All current data will be replaced by this backup the next time Msingi starts. Anything entered after that backup was made will not be in the restored data.</span></div>
      <div className="note"><b>Safety</b><span>A new backup of your current data is saved first, and a second safety copy is kept inside the app's data folder, so this can be undone.</span></div>
      <label>Type RESTORE to confirm<input value={typed} onChange={e=>setTyped(e.target.value)} placeholder="RESTORE" autoFocus/></label>
      <button className="danger-button submit" disabled={busy||typed.trim().toUpperCase()!=="RESTORE"} onClick={runRestore}>{busy?"Preparing…":"Prepare restore"}</button>
    </div></div>}
    {staged&&<div className="modal-backdrop"><div className="modal">
      <div className="modal-head"><div><span className="eyebrow">RESTORE READY</span><h2>Quit and reopen Msingi</h2></div></div>
      <div className="note"><b>One more step</b><span>The backup is ready. Quit Msingi now and open it again from Applications; your restored data will load on start. A backup of the data you had before was saved as {staged}.</span></div>
      <button className="primary submit" onClick={()=>quitApp()}>Quit Msingi now</button>
    </div></div>}
  </section>;
}
