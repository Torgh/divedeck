import { App as NativeApp } from "@capacitor/app";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { CsvPreviewCard } from "@/components/CsvPreview";
import { Icon } from "@/components/Icons";
import { Glyph } from "@/components/NavIcons";
import { MAIN_ID, SkipLink } from "@/components/SkipLink";
import { UnitsProvider } from "@/components/Units";
import { errorText } from "@/lib/errorText";
import { readExport } from "@/lib/exportFile";
import { formatShortDate, localTime } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import { exportName, logCsv, logUddf } from "@/lib/logExport";
import { diveFileKind } from "@/lib/diveFile";
import { newPositions } from "@/lib/subsurface";
import { SAMPLE_HASHES } from "@/lib/samples";
import { loadSamples, samplesHere } from "./samples";
import { readCopy } from "@/lib/phoneCopy";
import { backupDue, backupFileName, isPhoneDives, phoneDivesFileName, phoneFile, readPhoneChanges } from "@/lib/phoneDives";
import { backupKeptAt, noteBackup } from "./backup";
import { type OAuthClient, SignInFailed, type SignInProblem } from "@/lib/driveSignIn";
import { canReconnect, canSignIn, connectDrive, disconnectDrive, downloadPhoneFile, driveAccount, DriveSignInError, findPhoneCopy, findPhoneFile, forgetPhoneId, isOwnDrive, loadDrive, OtherCopyError, reconnectDrive, uploadFromPhone } from "./drive";
import { DriveLive, useDriveState } from "./driveState";
import { api } from "@/components/useLive";
import { tripDeckPlan } from "@/lib/tripDeckFile";
import { addPhoneFile, backupLog, currentLog, forgetPhoneLog, hasPc, loadPhoneLog, packLog, recoverLog, removePhoneFiles, sendingFailed, startAlone, takeCopy, takeExport, useLogDamage, usePhoneLog } from "./log";
import { rawFiles } from "./storage";
import { ScreenError } from "./ScreenError";
import { Home } from "./screens/home";
import { Damaged } from "./screens/damaged";
import { Welcome } from "./screens/welcome";
import { useNotices } from "./notices";
import { shareFile } from "./share";
import { onSharedFile, saveFile } from "./tools";
import { PULL_PX, useBackButton, useBoatMode, useInScreenLinks, useKeepPlace, usePhoneUnits, usePullToRefresh, useScrollToPlace, useSystemBars } from "./shell";
import { go, useHashPath } from "./useHashPath";

// The home screen comes with the app; the others load when first opened, so the app starts on less
// JavaScript (each is a file inside the app, not a download). Most are the web app's own pages, their
// requests answered on the phone (server/routes.ts).
const PlanScreen = lazy(() => import("@/components/PlanScreen").then((m) => ({ default: m.PlanScreen })));
const FileScreen = lazy(() => import("./screens/file").then((m) => ({ default: m.FileScreen })));
const SettingsScreen = lazy(() => import("./screens/settings").then((m) => ({ default: m.SettingsScreen })));
const DriveScreen = lazy(() => import("./screens/drive").then((m) => ({ default: m.DriveScreen })));
const AskScreen = lazy(() => import("./screens/ask").then((m) => ({ default: m.AskScreen })));
const DiveLog = lazy(() => import("@/app/dives/page"));
const NewDive = lazy(() => import("@/app/dives/new/page"));
const DivePage = lazy(() => import("@/app/dives/[id]/page"));
const Trips = lazy(() => import("@/app/trips/page"));
const NewTrip = lazy(() => import("@/app/trips/new/page"));
const TripPage = lazy(() => import("@/app/trips/[id]/page"));
const Gear = lazy(() => import("@/app/gear/page"));
const Sites = lazy(() => import("@/app/sites/page"));
const Logbook = lazy(() => import("@/app/logbook/page"));
const NotFound = lazy(() => import("@/app/not-found"));
const CentreCard = lazy(() => import("@/app/logbook/card/page"));
const Today = lazy(() => import("@/app/today/page"));
const Year = lazy(() => import("@/app/year/page"));

interface NavLink {
  href: string;
  label: Key;
  icon: string;
}
const TABS: NavLink[] = [
  { href: "/", label: "nav.dashboard", icon: "dashboard" },
  { href: "/dives", label: "nav.log", icon: "log" },
  { href: "/plan", label: "nav.plan", icon: "plan" },
  { href: "/trips", label: "nav.trips", icon: "trips" },
  { href: "/gear", label: "nav.gear", icon: "gear" },
];
/** The same two groups as the web's More (components/Nav.tsx). */
const MORE_LOG: NavLink[] = [
  { href: "/today", label: "nav.today", icon: "today" },
  { href: "/sites", label: "nav.sites", icon: "sites" },
  { href: "/logbook", label: "nav.logbook", icon: "logbook" },
  { href: "/year", label: "nav.year", icon: "year" },
];
const MORE_TOOLS: NavLink[] = [
  { href: "/file", label: "phone.yourFile", icon: "import" },
  { href: "/ask", label: "nav.companion", icon: "companion" },
  { href: "/drive", label: "phone.driveShort", icon: "drive" },
  { href: "/settings", label: "nav.settings", icon: "settings" },
];
const MORE = [...MORE_LOG, ...MORE_TOOLS];

/** Changes come in bursts (a form, then the lead): sent to Google Drive once they settle. */
const SEND_AFTER_MS = 8000;

/** What to say when signing in to Google again didn't work; nothing when the diver closed it. */
const RECONNECT_SAYS: Record<Exclude<SignInProblem, "cancelled">, Key> = {
  noAccess: "phone.reconnectNoAccess",
  otherAccount: "phone.reconnectOther",
  client: "phone.reconnectClient",
  failed: "phone.reconnectFailed",
};

/** A toast's tone: done, just so, or something to look at. */
type Tone = "ok" | "info" | "warn";

/** Long messages (what to do on the PC) stay longer: about the time it takes to read them. */
const toastMs = (text: string) => Math.min(12_000, Math.max(3500, text.length * 60));

export function App() {
  // undefined while the stored log is read, null when nothing is imported yet.
  const log = usePhoneLog();
  // What is stored can't be read: nothing else until the diver says what to do.
  const damage = useLogDamage();
  const [notice, setNoticeRaw] = useState<{ text: string; tone: Tone } | null>(null);
  const setNotice = (text: string | null, tone: Tone = "info") => setNoticeRaw(text === null ? null : { text, tone });
  // The Drive build: the last check, whether it worked, a sign-in Google turned down, and the last send.
  const [driveState, setDriveState] = useDriveState();
  // Re-read on resume so "in 3 days" moves on when the app was left open overnight.
  const [now, setNow] = useState(() => new Date());
  // "/trips/x#todos": the screen, then a place on it to scroll to ("#details" opens a dive's details).
  const address = useHashPath();
  const [asked, anchor = null] = address.split("#") as [string, string?];
  // The pages' Import button: on the phone files come in on Import & backup.
  const path = asked === "/import" ? "/file" : asked;
  // More stays open on the screen it was opened on; going to another closes it.
  const [moreOn, setMoreOn] = useState<string | null>(null);
  const moreOpen = moreOn === address;
  // A CSV log waiting for a yes, over the screen it was chosen on; leaving that screen lets it go.
  const [csv, setCsv] = useState<{ file: File; on: string } | null>(null);
  const [units, setUnits] = usePhoneUnits();
  const [backupAt, setBackupAt] = useState(backupKeptAt);
  const [boat, setBoat] = useBoatMode();
  const t = useT();
  const lang = useLang();
  const fileInput = useRef<HTMLInputElement>(null);

  // With Google Drive connected the phone fetches the PC's file: on start, on resume, and on request.
  // undefined while the connection kept on the phone is read, null when there is none.
  const [connected, setConnected] = useState<string | null>();
  const drive = connected ?? null;

  useEffect(() => {
    void loadPhoneLog();
    void loadDrive().then(() => setConnected(driveAccount()));
  }, []);

  // The latest sync and send (they read the current log), for the listeners; set after each render.
  const syncRef = useRef<(quiet: boolean) => Promise<void>>(async () => undefined);
  const sendRef = useRef<(quiet: boolean, joined?: boolean) => Promise<void>>(async () => undefined);
  const loaded = log !== undefined;

  useBackButton(path, () => setNow(new Date()));
  useKeepPlace(path);
  useScrollToPlace(path, anchor);
  useInScreenLinks();
  useSystemBars();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNoticeRaw(null), toastMs(notice.text));
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  /** Takes a newer export from the PC; what was changed on the phone and isn't in it stays. */
  async function takeNewer(json: unknown) {
    const next = readExport(json);
    await takeExport(next);
    return next;
  }

  const DRIVE_SEEN = "divedeck-drive-modified";
  // One check at a time, however often it is asked for (a tap while the start's check runs).
  const syncing = useRef(false);
  const sending = useRef(false);
  const restoring = useRef(false);
  const reconnecting = useRef(false);
  const [waitingGoogle, setWaitingGoogle] = useState(false);
  const sync = async (quiet: boolean) => {
    if (syncing.current) return;
    syncing.current = true;
    setDriveState({ syncing: true });
    const checked = (ok: boolean, signIn = false) => {
      syncing.current = false;
      setDriveState({ syncing: false, checkedAt: new Date().toISOString(), ok, signIn });
    };
    try {
      const found = await findPhoneFile();
      if (!found) {
        // No PC keeps its log here: the phone's own copy is what there is.
        const copy = await findPhoneCopy();
        setDriveState({ alone: true, copyAt: copy && (!log || !copy.mine) ? copy.modifiedTime : undefined });
        checked(true);
        if (log && copy && !copy.mine) {
          if (!quiet || !driveState.copyAt) setNotice(t("phone.copyOther"), "warn");
        } else if (!quiet) setNotice(t(copy ? "phone.copyOnDrive" : "phone.driveNone"));
        return;
      }
      setDriveState({ alone: false, copyAt: undefined });
      let seen: string | null = null;
      try {
        seen = localStorage.getItem(DRIVE_SEEN);
      } catch {
        // not kept: the file is downloaded again
      }
      if (log && seen === found.modifiedTime) {
        checked(true);
        if (!quiet) setNotice(t("phone.driveUpToDate"));
        return;
      }
      const next = await takeNewer(JSON.parse(await downloadPhoneFile(found.id)));
      try {
        localStorage.setItem(DRIVE_SEEN, found.modifiedTime);
      } catch {
        // as above
      }
      checked(true);
      setNotice(t("phone.driveUpdated", { dives: t("log.count", { n: next.dives.length }), trips: t("phone.trips", { n: next.trips.length }) }), "ok");
    } catch (e) {
      // A sign-in Google turned down is shown on the screens until it works again; offline on the
      // boat is normal: the header says when it last worked, and nothing more unless asked.
      const signIn = e instanceof DriveSignInError;
      checked(false, signIn);
      // The technical reason (a proxy's certificate, a timeout) is for the log, not the diver.
      console.warn("Google Drive:", e);
      if (!quiet || signIn) setNotice(signIn ? t("phone.driveSignIn") : t("phone.driveFailed"), "warn");
    }
  };
  /** The copy on Drive that isn't this phone's: restored, or joined with the log here, then kept up to date. */
  async function restoreCopy() {
    if (restoring.current) return;
    restoring.current = true;
    setDriveState({ syncing: true });
    try {
      while (sending.current) await new Promise((r) => setTimeout(r, 200));
      const copy = await findPhoneCopy();
      if (!copy) return setNotice(t("phone.driveNone"));
      const hadLog = !!log;
      await takeCopy(JSON.parse(await downloadPhoneFile(copy.id)));
      setDriveState({ copyAt: undefined });
      setNotice(t(hadLog ? "phone.copyJoined" : "phone.copyRestored"), "ok");
      if (!hadLog) go("/");
      await sendRef.current(true, true);
    } catch (e) {
      const signIn = e instanceof DriveSignInError;
      if (signIn) setDriveState({ signIn: true, ok: false });
      console.warn("Google Drive:", e);
      setNotice(t(signIn ? "phone.driveSignIn" : "phone.copyFailed"), "warn");
    } finally {
      restoring.current = false;
      setDriveState({ syncing: false });
    }
  }
  /** Google's sign-in again, from the phone: in its browser, then the log is fetched and changes sent. */
  async function reconnect(client?: OAuthClient) {
    if (reconnecting.current) return;
    reconnecting.current = true;
    setWaitingGoogle(true);
    try {
      const says = [t("phone.reconnectDone"), t("phone.reconnectWaiting")] as const;
      if (client) {
        await connectDrive(client, ...says);
        forgetSeen();
        setConnected(driveAccount());
        // Shared as a file before, or never sent: on this Drive it isn't yet.
        if (log && (log.changes || log.phoneOnly.size)) await sendingFailed();
      } else await reconnectDrive(...says);
      // A check still running has the old sign-in: let it end, so its answer doesn't come last.
      while (syncing.current) await new Promise((r) => setTimeout(r, 200));
      setDriveState({ signIn: false });
      setNotice(t(client ? "phone.driveConnected" : "phone.reconnected"), "ok");
      await syncRef.current(true);
      await sendRef.current(true);
      // From the first screen: on to the log that just came.
      if (client && !log) go("/");
    } catch (e) {
      const problem = e instanceof SignInFailed ? e.problem : "failed";
      console.warn("Google sign-in:", e);
      const says = problem === "client" && (client || isOwnDrive()) ? "phone.driveClientUnknown" : problem === "cancelled" ? null : RECONNECT_SAYS[problem];
      if (says) setNotice(t(says, { account: drive ?? "" }), "warn");
    } finally {
      reconnecting.current = false;
      setWaitingGoogle(false);
    }
  }
  /** The log stays; it only stops following Drive. */
  async function disconnect() {
    if (!window.confirm(t("phone.confirmDisconnect"))) return;
    try {
      await disconnectDrive();
      forgetSeen();
      setDriveState({ signIn: false, ok: undefined, checkedAt: undefined, sentAt: undefined, alone: undefined, copyAt: undefined });
      setConnected(null);
    } catch (e) {
      setNotice((e as Error).message, "warn");
    }
  }
  /** Another connection, or none: the file on Drive is read again whatever its date. */
  function forgetSeen() {
    try {
      localStorage.removeItem(DRIVE_SEEN);
    } catch {
      // not kept: nothing to forget
    }
  }
  useEffect(() => {
    syncRef.current = sync;
    sendRef.current = sendToPc;
  });
  // Once the stored log is read, then whenever the app comes back to the front.
  useEffect(() => {
    if (!drive || !loaded) return;
    // Coming back from the browser: reconnect() checks Drive itself, with the new sign-in.
    const both = () => void (!reconnecting.current && syncRef.current(true).then(() => sendRef.current(true)));
    both();
    const resume = NativeApp.addListener("resume", both);
    return () => void resume.then((h) => h.remove());
  }, [drive, loaded]);
  // The diver's own build sends each change by itself; offline, it waits for the next one or the next start.
  const revision = log?.revision;
  useEffect(() => {
    if (!drive || !revision) return;
    const timer = setTimeout(() => void sendRef.current(true), SEND_AFTER_MS);
    return () => clearTimeout(timer);
  }, [drive, revision]);

  const [reminders, setReminders] = useNotices(log?.content ?? null, lang);

  // A file another app opens with DiveDeck: asked first, as any app can send one.
  const sharedRef = useRef<(file: File | null) => void>(() => undefined);
  useEffect(() => {
    sharedRef.current = (file) => {
      if (!file) setNotice(t("phone.openFailed"), "warn");
      else if (window.confirm(t("phone.importShared", { name: file.name }))) void importFile(file);
    };
  });
  // Also when the stored log can't be read: that is when a backup is opened.
  const ready = loaded || !!damage;
  useEffect(() => (ready ? onSharedFile((file) => sharedRef.current(file)) : undefined), [ready]);

  // Pull to refresh (the Drive build, with a log): how far the screen is pulled down.
  const pull = usePullToRefresh(!!drive && !!log, () => void syncRef.current(false));

  // One picker for both: the export from the PC (JSON), or a UDDF file from the dive computer's app.
  async function importFile(file: File, accepted = false) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const text = new TextDecoder().decode(bytes);
      if (damage) return await recover(JSON.parse(text));
      if (text.trimStart().startsWith("{")) {
        const json: unknown = JSON.parse(text);
        if (isPhoneDives(json)) return await restoreBackup(json);
        const sent = tripDeckPlan(json);
        if (sent) {
          if (!log) await startAlone();
          await api(`/api/trips/${encodeURIComponent(sent.id)}/plan`, "PUT", sent.plan);
          setNotice(t("phone.tripTaken"), "ok");
          go(`/trips/${sent.id}`);
          return;
        }
        const next = await takeNewer(json);
        setNotice(t("phone.imported", { dives: t("log.count", { n: next.dives.length }), trips: t("phone.trips", { n: next.trips.length }) }), "ok");
        go("/");
        return;
      }
      // A table typed in by hand is easily read wrong: shown first.
      if (!accepted && diveFileKind(bytes, file.name) === "csv") {
        setCsv({ file, on: address });
        return;
      }
      const { records, fresh } = await addDiveFile(file.name, bytes);
      if (!fresh.length) {
        setNotice(records.length ? t("phone.already") : t("phone.noDivesInFile"));
        return;
      }
      setNotice(t(hasPc() ? "phone.added" : "import.newDives", { n: fresh.length }), "ok");
      // One new dive: straight to how it went (lead, how it felt) while it is fresh.
      go(fresh.length === 1 ? `/dives/${fresh[0].id}#went` : "/dives");
    } catch (e) {
      setNotice(e instanceof SyntaxError ? t("phone.badJson") : errorText((e as Error).message, lang), "warn");
    }
  }

  /** Several files at once: dive computers' files only, as the others replace or join a whole log. */
  async function importFiles(files: File[]) {
    if (files.length === 1 || damage) return importFile(files[0]);
    let added = 0;
    const left: string[] = [];
    for (const file of files) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (diveFileKind(bytes, file.name) === "csv" || new TextDecoder().decode(bytes.slice(0, 64)).trimStart().startsWith("{")) left.push(file.name);
        else added += (await addDiveFile(file.name, bytes)).fresh.length;
      } catch (e) {
        console.warn("Import:", file.name, e);
        left.push(file.name);
      }
    }
    setNotice([t("import.newDives", { n: added }), left.length && t("phone.oneByOne", { files: left.join(", ") })].filter(Boolean).join(". "), left.length ? "warn" : "ok");
    if (added) go("/dives");
  }

  /** Puts a dive computer's file in the log, and a Subsurface logbook's site positions on the map; nothing when all its dives are here. */
  async function addDiveFile(name: string, bytes: Uint8Array) {
    const { file, records } = phoneFile(name, bytes, new Date().toISOString());
    // Read anew: the file before this one may have brought the same dives.
    const known = new Set(currentLog()?.content.dives.map((d) => d.id));
    const fresh = records.filter((r) => !known.has(r.id));
    if (fresh.length) {
      if (!currentLog()) await startAlone();
      await addPhoneFile(file);
      const sitePositions = newPositions(bytes, currentLog()?.content.kit.sitePositions);
      if (sitePositions.length) await api("/api/kit", "PUT", { sitePositions });
    }
    return { records, fresh };
  }

  /** A backup saved on a phone, or the file one sent to the PC: the whole log on an empty phone, else added to the log here. */
  async function restoreBackup(json: unknown) {
    const copy = readCopy(json);
    if (!log && copy.partial) return setNotice(t("phone.backupPartial"), "warn");
    if (log && !window.confirm(t("phone.backupJoin"))) return;
    await takeCopy(json);
    if (!log) backupFrom(json);
    setNotice(t(log ? "phone.backupJoined" : "phone.backupRestored"), "ok");
    go("/");
  }

  /** What was just read back is a backup there is. */
  function backupFrom(json: unknown) {
    const { sentAt } = readPhoneChanges(json);
    if (!sentAt) return;
    noteBackup(sentAt);
    setBackupAt(sentAt);
  }

  /** Goes on after the stored log couldn't be read, with a file when the diver has one. */
  async function recover(json?: unknown) {
    await recoverLog(json);
    if (isPhoneDives(json)) backupFrom(json);
    setNotice(t(json === undefined ? "phone.damagedOpened" : "phone.backupRestored"), "ok");
    go("/");
  }

  async function saveBackup() {
    const at = new Date().toISOString();
    try {
      if (!(await saveFile(backupFileName(at), await backupLog(at)))) return;
      noteBackup(at);
      setBackupAt(at);
      setNotice(t("phone.backupSaved"), "ok");
    } catch (e) {
      console.warn("Backup:", e);
      setNotice(t("phone.backupFailed"), "warn");
    }
  }

  /** The files as they are, for someone to look into. */
  async function saveDamaged() {
    try {
      const files = { format: "divedeck/damaged-log", reason: damage?.reason, files: await rawFiles() };
      if (await saveFile(`DiveDeck damaged ${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(files))) setNotice(t("phone.damagedSaved"), "ok");
    } catch (e) {
      console.warn("Damaged log:", e);
      setNotice(t("phone.backupFailed"), "warn");
    }
  }

  /** A phone without the PC's file: the log starts here, and joins the PC's when its file comes. */
  async function logByHand() {
    try {
      await startAlone();
      go("/dives/new");
    } catch (e) {
      setNotice((e as Error).message, "warn");
    }
  }

  /** A log to look around in before the diver's own. */
  async function trySamples() {
    try {
      setNotice(t("import.samplesLoaded", { n: await loadSamples() }), "ok");
      go("/");
    } catch (e) {
      setNotice((e as Error).message, "warn");
    }
  }
  async function removeSamples() {
    try {
      await removePhoneFiles((f) => SAMPLE_HASHES.has(f.sha256));
      setNotice(t("phone.samplesRemoved"), "ok");
    } catch (e) {
      setNotice((e as Error).message, "warn");
    }
  }

  /**
   * Through Google Drive in the diver's own build (the PC picks it up by itself), else the share sheet.
   * `quiet`: by itself, only through Drive and only when something changed since the last time.
   */
  async function sendToPc(quiet = false, joined = false) {
    if (sending.current || (quiet && !joined && (!drive || !log?.unsent || driveState.copyAt || restoring.current))) return;
    sending.current = true;
    try {
      const at = new Date().toISOString();
      const content = await packLog(at, !!drive && driveState.alone !== false);
      if (drive) {
        setDriveState({ sending: true });
        try {
          await uploadFromPhone(content, joined);
          setDriveState({ sending: false, sentAt: at });
          if (!quiet) setNotice(t(driveState.alone ? "phone.copySaved" : "phone.sentDrive"), "ok");
          return;
        } catch (e) {
          const signIn = e instanceof DriveSignInError;
          setDriveState({ sending: false, ...(signIn ? { signIn: true, ok: false } : {}) });
          console.warn("Google Drive:", e);
          await sendingFailed();
          if (e instanceof OtherCopyError) {
            // Never written over: the diver joins the two first.
            setDriveState({ alone: true, copyAt: new Date().toISOString() });
            setNotice(t("phone.copyOther"), "warn");
            if (!quiet) go("/drive");
            return;
          }
          if (quiet) return;
          setNotice(t("phone.sendDriveFailed"), "warn");
          // On to the share sheet: the dives still get to the PC.
        }
      }
      await shareFile(phoneDivesFileName(at), content);
    } catch (e) {
      if (!quiet) setNotice((e as Error).message, "warn");
    } finally {
      sending.current = false;
    }
  }

  async function exportLog(format: "csv" | "uddf") {
    if (!log) return;
    const at = new Date().toISOString();
    const { dives } = log.content;
    try {
      await (format === "csv" ? shareFile(exportName(format, at), logCsv(dives), "text/csv") : shareFile(exportName(format, at), logUddf(dives, at), "application/xml"));
    } catch (e) {
      setNotice((e as Error).message, "warn");
    }
  }

  async function forget() {
    const waiting = (log?.phoneOnly.size ?? 0) + (log?.changes ?? 0);
    // Without a PC and Google Drive a backup is the only other copy there can be.
    const only = !drive && !hasPc();
    if (only && !window.confirm(t("phone.confirmForgetHere"))) return;
    if (!only && waiting && !window.confirm(t("phone.confirmForget", { n: waiting }))) return;
    if (!only && !waiting && !window.confirm(drive ? t("phone.confirmRemoveDrive") : t("phone.confirmRemove"))) return;
    await forgetPhoneLog();
    noteBackup(null);
    setBackupAt(null);
    forgetSeen();
    forgetPhoneId();
    go("/");
  }

  if ((log === undefined && !damage) || connected === undefined) return <div className="splash" />;
  const pickFile = () => fileInput.current?.click();
  const current = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  // On a tab's own screen (not a dive or a trip in it) the bar names the tab.
  const tab = [...TABS, ...MORE].find((x) => x.href === path);
  const tabTitle = !log ? null : tab ? t(tab.label) : null;

  // Only here: no PC and no Google Drive has this log. There is nothing to send then, only to back up.
  const onlyHere = !!log && !drive && !log.pc.exportedAt;
  const toBackUp = onlyHere && backupDue(log.lastChange, backupAt, now);

  let screen: React.ReactNode;
  const fromDrive = drive ? () => void syncRef.current(false) : undefined;
  const onReconnect = canReconnect() ? () => void reconnect() : undefined;
  if (damage)
    screen = (
      <Damaged
        reason={errorText(damage.reason, lang)}
        onRestore={pickFile}
        onSave={() => void saveDamaged()}
        onGoOn={() => {
          if (window.confirm(t("phone.damagedConfirm"))) recover().catch((e: Error) => setNotice(e.message, "warn"));
        }}
      />
    );
  else if (path === "/drive")
    screen = (
      <>
        {!log && (
          <a href="#/" className="back">
            ‹ {t("common.back")}
          </a>
        )}
        <DriveScreen
          account={drive}
          logFrom={log?.pc.exportedAt || undefined}
          state={driveState}
          supported={canSignIn()}
          connecting={waitingGoogle}
          onConnect={(client) => void reconnect(client)}
          onDisconnect={isOwnDrive() ? () => void disconnect() : undefined}
          onReconnect={onReconnect}
          onRefresh={() => void syncRef.current(false)}
          hasLog={!!log}
          onRestore={() => void restoreCopy()}
        />
      </>
    );
  else if (!log) screen = <Welcome onReconnect={onReconnect} reconnecting={waitingGoogle} onImport={pickFile} onByHand={() => void logByHand()} onSamples={() => void trySamples()} onDrive={fromDrive} onRestore={() => void restoreCopy()} drive={drive ? driveState : null} />;
  else if (path === "/dives") screen = <DiveLog />;
  else if (path === "/dives/new") screen = <NewDive />;
  else if (path.startsWith("/dives/")) screen = <DivePage />;
  else if (path === "/plan") screen = <PlanScreen records={log.content.dives} kit={log.content.kit} now={now} trips={log.content.trips} />;
  else if (path === "/trips") screen = <Trips />;
  else if (path === "/trips/new") screen = <NewTrip />;
  else if (path.startsWith("/trips/")) screen = <TripPage />;
  else if (path === "/gear") screen = <Gear />;
  else if (path === "/sites") screen = <Sites />;
  else if (path === "/logbook") screen = <Logbook />;
  else if (path === "/logbook/card") screen = <CentreCard />;
  else if (path === "/today") screen = <Today key={now.toDateString()} />;
  else if (path === "/year") screen = <Year />;
  else if (path === "/ask") screen = <AskScreen dives={log.content.dives} />;
  else if (path === "/settings") screen = <SettingsScreen boat={boat} onBoat={setBoat} reminders={reminders} onReminders={setReminders} pcVersion={log.pc.app} />;
  else if (path === "/file")
    screen = (
      <FileScreen
        log={log.pc}
        onPhone={log.phoneOnly.size}
        changes={log.changes}
        drive={drive}
        driveState={driveState}
        onDrive={fromDrive}
        onReconnect={onReconnect}
        reconnecting={waitingGoogle}
        onImport={pickFile}
        onSend={() => void sendToPc()}
        backupAt={backupAt}
        onBackup={() => void saveBackup()}
        onExport={(format) => void exportLog(format)}
        onForget={forget}
        samples={samplesHere(log)}
        onRemoveSamples={() => void removeSamples()}
      />
    );
  else if (path !== "/") screen = <NotFound />;
  else screen = <Home dives={log.content.dives} onPhone={log.pc.exportedAt ? log.phoneOnly.size : 0} backup={toBackUp ? { at: backupAt, onSave: () => void saveBackup() } : null} signIn={!!drive && !!driveState.signIn} onReconnect={onReconnect} reconnecting={waitingGoogle} now={now} />;

  if (csv?.on === address)
    screen = (
      <CsvPreviewCard
        key={`${csv.file.name}:${csv.file.size}:${csv.file.lastModified}`}
        file={csv.file}
        known={log?.content.dives.map((d) => d.id) ?? []}
        onCancel={() => setCsv(null)}
        onImport={() => {
          setCsv(null);
          void importFile(csv.file, true);
        }}
      />
    );

  // What the PC still has to get: the diver's own build sends it by itself.
  const toSend = log && !drive && !onlyHere ? log.phoneOnly.size + log.changes : 0;
  const fileState = !log ? "" : toBackUp ? t("phone.toBackUp") : onlyHere ? t("phone.onlyHereShort") : toSend ? t("phone.toSend", { n: toSend }) : t("phone.exported", { date: formatShortDate(localTime(log.pc.exportedAt), undefined, lang) });

  const link = (l: NavLink) => (
    <a key={l.href} href={`#${l.href}`} className="link" aria-current={current(l.href) ? "page" : undefined}>
      <Glyph icon={l.icon} />
      {t(l.label)}
    </a>
  );

  return (
    <UnitsProvider fixed={units ?? log?.pc.units ?? "metric"} onChoose={setUnits}>
      <SkipLink />
      <div className="app">
        <header className="topbar">
          <a href="#/" className="brand">
            <img src="./icon.svg" alt="" width={32} height={32} />
            {tabTitle && path !== "/" ? tabTitle : "DiveDeck"}
          </a>
          {/* The file's state, and the way to Import & backup (importing, sending to the PC). */}
          {log && (
            <a href="#/file" className="live file-link" aria-current={path === "/file" ? "page" : undefined} aria-label={drive ? t("phone.openFile") : `${fileState}. ${t("phone.openFile")}`}>
              {drive ? (
                <DriveLive state={driveState} />
              ) : (
                <>
                  <span className="status">
                    <span className={`dot ${toSend || toBackUp ? "warning" : "idle"}`} />
                  </span>
                  <span>{fileState}</span>
                </>
              )}
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </a>
          )}
        </header>
        {log && (
          <nav className={`nav ${moreOpen ? "more-open" : ""}`} aria-label={t("nav.main")}>
            {TABS.map(link)}
            <button
              type="button"
              className="link more"
              aria-expanded={moreOpen}
              aria-controls="more-links"
              aria-current={MORE.some((l) => current(l.href)) && !moreOpen ? "page" : undefined}
              onClick={() => setMoreOn(moreOpen ? null : address)}
            >
              <Glyph icon="more" />
              {t("nav.more")}
            </button>
            <div className="more-links" id="more-links">
              {[
                { label: "nav.groupLog" as const, links: MORE_LOG },
                { label: "nav.groupTools" as const, links: MORE_TOOLS },
              ].map((g) => (
                <div key={g.label} className="nav-group" role="group" aria-labelledby={`group-${g.label}`}>
                  <span className="nav-group-label" id={`group-${g.label}`}>
                    {t(g.label)}
                  </span>
                  {g.links.map(link)}
                </div>
              ))}
            </div>
          </nav>
        )}
        <main className="page" id={MAIN_ID} tabIndex={-1} data-tab={tabTitle ? "" : undefined}>
          {pull > 0 && (
            <div className="pull" style={{ height: pull * 0.6 }} aria-hidden="true">
              <span className={pull >= PULL_PX ? "ready" : ""}>{pull >= PULL_PX ? t("phone.pullRelease") : t("phone.pullDown")}</span>
            </div>
          )}
          <ScreenError key={path} title={t("phone.screenError")} retry={t("phone.screenRetry")}>
            <Suspense fallback={null}>{screen}</Suspense>
          </ScreenError>
        </main>
      </div>
      {/* No `accept`: cloud apps often hand over .divedeck.json files without a JSON type. */}
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          if (files.length) void importFiles(files);
        }}
      />
      {notice && (
        // A tap closes it before its time.
        <div className={`toast ${notice.tone}`} role={notice.tone === "warn" ? "alert" : "status"} onClick={() => setNoticeRaw(null)}>
          {notice.tone === "ok" ? Icon.check : notice.tone === "warn" ? Icon.alert : Icon.info}
          <span>{notice.text}</span>
        </div>
      )}
    </UnitsProvider>
  );
}
