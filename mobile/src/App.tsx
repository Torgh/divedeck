import { App as NativeApp } from "@capacitor/app";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Icon } from "@/components/Icons";
import { Glyph } from "@/components/NavIcons";
import { UnitsProvider } from "@/components/Units";
import { type DiveDeckExport, readExport } from "@/lib/exportFile";
import { formatDate, localTime } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import { buildPhoneDives, isPhoneDives, type PhoneFile, phoneDivesFileName, phoneFile, stillOnPhone, withPhoneDives } from "@/lib/phoneDives";
import {
  applyDiveEdits,
  applyTripEdits,
  countEdits,
  type DetailsChange,
  noEdits,
  pendingEdits,
  type PhoneEdits,
  withDetailsChange,
  withPacked,
  withTodo,
} from "@/lib/phoneEdits";
import { tripsView, tripView } from "@/lib/tripViews";
import { logView } from "@/lib/views";
import { downloadPhoneFile, driveAccount, DriveSignInError, findPhoneFile, uploadFromPhone } from "./drive";
import { Home, missingDetails } from "./screens/home";
import { Welcome } from "./screens/welcome";

// The home screen comes with the app; the others load when first opened, so the app starts on less
// JavaScript (each is a file inside the app, not a download).
const PlanScreen = lazy(() => import("@/components/PlanScreen").then((m) => ({ default: m.PlanScreen })));
const LogScreen = lazy(() => import("./screens/dives").then((m) => ({ default: m.LogScreen })));
const DiveScreen = lazy(() => import("./screens/dives").then((m) => ({ default: m.DiveScreen })));
const TripsScreen = lazy(() => import("./screens/trips").then((m) => ({ default: m.TripsScreen })));
const TripScreen = lazy(() => import("./screens/trips").then((m) => ({ default: m.TripScreen })));
const GearScreen = lazy(() => import("./screens/gear").then((m) => ({ default: m.GearScreen })));
const FileScreen = lazy(() => import("./screens/file").then((m) => ({ default: m.FileScreen })));
import { ScreenError } from "./ScreenError";
import { shareFile } from "./share";
import { forgetLog, loadEdits, loadLog, loadPhoneFiles, saveEdits, saveLog, savePhoneFiles } from "./storage";
import { go, useHashPath } from "./useHashPath";
import { DriveLive, useDriveState } from "./driveState";
import { PULL_PX, useBackButton, useBoatMode, useInScreenLinks, usePullToRefresh, useScrollToPlace } from "./shell";

const TABS: { href: string; label: Key; icon: string }[] = [
  { href: "/", label: "nav.dashboard", icon: "dashboard" },
  { href: "/dives", label: "nav.log", icon: "log" },
  { href: "/plan", label: "nav.plan", icon: "plan" },
  { href: "/trips", label: "nav.trips", icon: "trips" },
  { href: "/gear", label: "nav.gear", icon: "gear" },
];

/** A toast's tone: done, just so, or something to look at. */
type Tone = "ok" | "info" | "warn";

/** Long messages (what to do on the PC) stay longer: about the time it takes to read them. */
const toastMs = (text: string) => Math.min(12_000, Math.max(3500, text.length * 60));

export function App() {
  // undefined while the stored log is read, null when nothing is imported yet.
  const [log, setLog] = useState<DiveDeckExport | null | undefined>(undefined);
  // UDDF files imported on the phone, shown with the log until an export from the PC holds them.
  const [phoneFiles, setPhoneFiles] = useState<PhoneFile[]>([]);
  // Details and to-dos changed on the phone, shown over the export until one holds them.
  const [edits, setEdits] = useState<PhoneEdits>(noEdits);
  const [notice, setNoticeRaw] = useState<{ text: string; tone: Tone } | null>(null);
  const setNotice = (text: string | null, tone: Tone = "info") => setNoticeRaw(text === null ? null : { text, tone });
  // The Drive build: the last check, whether it worked, a sign-in Google turned down, and the last send.
  const [driveState, setDriveState] = useDriveState();
  // Re-read on resume so "in 3 days" moves on when the app was left open overnight.
  const [now, setNow] = useState(() => new Date());
  // "/trips/x#todos": the screen, then a place on it to scroll to ("#details" opens a dive's details).
  const address = useHashPath();
  const [path, anchor = null] = address.split("#") as [string, string?];
  const [boat, setBoat] = useBoatMode();
  const t = useT();
  const lang = useLang();
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void Promise.all([loadLog(), loadPhoneFiles(), loadEdits()]).then(([stored, files, changed]) => {
      setPhoneFiles(files);
      setEdits(changed);
      setLog(stored);
    });
  }, []);

  // The diver's own build fetches the PC's file from Google Drive: on start, on resume, and on request.
  const drive = driveAccount();
  // The latest sync (it reads the current log and edits), for the resume listener; set after each render.
  const syncRef = useRef<(quiet: boolean) => Promise<void>>(async () => undefined);
  const loaded = log !== undefined;

  useBackButton(path, () => setNow(new Date()));
  useScrollToPlace(path, anchor);
  useInScreenLinks();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNoticeRaw(null), toastMs(notice.text));
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const merged = useMemo(() => {
    if (!log) return null;
    const withFiles = withPhoneDives(log.dives, phoneFiles);
    return { ...withFiles, dives: applyDiveEdits(withFiles.dives, edits) };
  }, [log, phoneFiles, edits]);
  const trips = useMemo(() => (log ? applyTripEdits(log.trips, edits) : []), [log, edits]);
  const views = useMemo(() => (log && merged ? { log: logView(merged.dives, lang), trips: tripsView(trips, now) } : null), [log, merged, trips, now, lang]);
  const changes = countEdits(edits);

  async function keepEdits(next: PhoneEdits) {
    await saveEdits(next);
    setEdits(next);
  }

  /** Takes a newer export from the PC; what was changed on the phone and isn't in it stays. */
  async function takeExport(json: unknown) {
    if (isPhoneDives(json)) throw new Error(t("phone.forPc"));
    const next = readExport(json);
    const kept = stillOnPhone(phoneFiles, next.dives);
    const waiting = pendingEdits(edits, next.dives, next.trips);
    await saveLog(next);
    await savePhoneFiles(kept);
    await saveEdits(waiting);
    setLog(next);
    setPhoneFiles(kept);
    setEdits(waiting);
    return next;
  }

  const DRIVE_SEEN = "divedeck-drive-modified";
  // One check at a time, however often it is asked for (a tap while the start's check runs).
  const syncing = useRef(false);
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
        checked(true);
        if (!quiet) setNotice(t("phone.driveNone"));
        return;
      }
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
      const next = await takeExport(JSON.parse(await downloadPhoneFile(found.id)));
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
  useEffect(() => {
    syncRef.current = sync;
  });
  // Once the stored log is read, then whenever the app comes back to the front.
  useEffect(() => {
    if (!drive || !loaded) return;
    void syncRef.current(true);
    const resume = NativeApp.addListener("resume", () => void syncRef.current(true));
    return () => void resume.then((h) => h.remove());
  }, [drive, loaded]);

  // Pull to refresh (the Drive build, with a log): how far the screen is pulled down.
  const pull = usePullToRefresh(!!drive && !!log, () => void syncRef.current(false));

  // One picker for both: the export from the PC (JSON), or a UDDF file from the dive computer's app.
  async function importFile(file: File) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const text = new TextDecoder().decode(bytes);
      if (text.trimStart().startsWith("{")) {
        const next = await takeExport(JSON.parse(text));
        setNotice(t("phone.imported", { dives: t("log.count", { n: next.dives.length }), trips: t("phone.trips", { n: next.trips.length }) }), "ok");
        go("/");
        return;
      }
      if (!log || !merged) throw new Error(t("phone.pcFirst"));
      const { file: added, records } = phoneFile(file.name, bytes, new Date().toISOString());
      const known = new Set(merged.dives.map((d) => d.id));
      const fresh = records.filter((r) => !known.has(r.id));
      if (!fresh.length) {
        setNotice(records.length ? t("phone.already") : t("phone.noDivesInFile"));
        return;
      }
      const files = [...phoneFiles, added];
      await savePhoneFiles(files);
      setPhoneFiles(files);
      setNotice(t("phone.added", { n: fresh.length }), "ok");
      // One new dive: straight to its details (site, buddy, lead, how it felt) while it is fresh.
      go(fresh.length === 1 ? `/dives/${fresh[0].id}#details` : "/dives");
    } catch (e) {
      setNotice(e instanceof SyntaxError ? t("phone.badJson") : (e as Error).message, "warn");
    }
  }

  /** Through Google Drive in the diver's own build (the PC picks it up by itself), else the share sheet. */
  async function sendToPc() {
    const at = new Date().toISOString();
    const content = JSON.stringify(buildPhoneDives(phoneFiles, at, edits));
    if (drive) {
      setDriveState({ sending: true });
      try {
        await uploadFromPhone(content);
        setDriveState({ sending: false, sentAt: at });
        setNotice(t("phone.sentDrive"), "ok");
        return;
      } catch (e) {
        const signIn = e instanceof DriveSignInError;
        setDriveState({ sending: false, ...(signIn ? { signIn: true, ok: false } : {}) });
        console.warn("Google Drive:", e);
        setNotice(t("phone.sendDriveFailed"), "warn");
        // On to the share sheet: the dives still get to the PC.
      }
    }
    try {
      await shareFile(phoneDivesFileName(at), content);
    } catch (e) {
      setNotice((e as Error).message, "warn");
    }
  }

  async function forget() {
    const waiting = (merged?.phoneOnly.size ?? 0) + changes;
    if (waiting && !window.confirm(t("phone.confirmForget", { n: waiting }))) return;
    if (!waiting && !window.confirm(drive ? t("phone.confirmRemoveDrive") : t("phone.confirmRemove"))) return;
    await forgetLog();
    setLog(null);
    setPhoneFiles([]);
    setEdits(noEdits());
    go("/");
  }

  if (log === undefined) return <div className="splash" />;
  const pickFile = () => fileInput.current?.click();
  const current = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  // On a tab's own screen (not a dive or a trip in it) the bar names the tab.
  const tab = TABS.find((x) => x.href === path);
  const tabTitle = !log ? null : path === "/file" ? t("phone.yourFile") : tab ? t(tab.label) : null;

  let screen: React.ReactNode;
  const fromDrive = drive ? () => void syncRef.current(false) : undefined;
  if (!log || !views || !merged) screen = <Welcome onImport={pickFile} onDrive={fromDrive} drive={drive ? driveState : null} />;
  else if (path.startsWith("/dives/")) {
    const id = decodeURIComponent(path.slice("/dives/".length));
    screen = (
      <DiveScreen
        records={merged.dives}
        id={id}
        onPhone={merged.phoneOnly.has(id)}
        kit={log.kit}
        onSaveDetails={(change: DetailsChange) => keepEdits(withDetailsChange(edits, id, change, new Date().toISOString()))}
        startEditing={anchor === "details"}
      />
    );
  }
  else if (path === "/dives") screen = <LogScreen log={views.log} />;
  else if (path === "/plan") screen = <PlanScreen records={merged.dives} kit={log.kit} now={now} trips={trips} />;
  else if (path.startsWith("/trips/")) {
    const tripId = decodeURIComponent(path.slice("/trips/".length));
    screen = (
      <TripScreen
        plans={trips}
        records={merged.dives}
        id={tripId}
        now={now}
        ticked={Object.keys(edits.todos[tripId] ?? {}).length}
        onTick={(todoId, done) => void keepEdits(withTodo(edits, tripId, todoId, done, new Date().toISOString()))}
        kit={log.kit}
        onPack={(key, done) => void keepEdits(withPacked(edits, tripId, key, done, new Date().toISOString()))}
      />
    );
  }
  else if (path === "/trips") screen = <TripsScreen trips={views.trips.trips} />;
  else if (path === "/gear") screen = <GearScreen kit={log.kit} records={merged.dives} />;
  else if (path === "/file")
    screen = (
      <FileScreen
        log={log}
        onPhone={merged.phoneOnly.size}
        changes={changes}
        drive={drive}
        driveState={driveState}
        onDrive={fromDrive}
        onImport={pickFile}
        onSend={sendToPc}
        onForget={forget}
        boat={boat}
        onBoat={setBoat}
      />
    );
  else {
    // During the trip, or the day before it: today's or tomorrow's dives.
    const next = views.trips.next;
    const diveDay = next && (next.when === "now" || (next.daysUntil ?? 99) <= 1) ? tripView(trips, merged.dives, next.id, now, lang) : null;
    // The latest dive, while something the computer doesn't record is still missing.
    const latest = views.log.dives[views.log.dives.length - 1];
    const latestRecord = latest ? merged.dives.find((r) => r.id === latest.id) : undefined;
    screen = (
      <Home
        log={views.log}
        next={next}
        onPhone={merged.phoneOnly.size}
        signIn={!!drive && !!driveState.signIn}
        diveDay={diveDay}
        now={now}
        latestMissing={latestRecord ? missingDetails(latestRecord) : []}
        records={merged.dives}
        kit={log.kit}
      />
    );
  }

  return (
    <UnitsProvider fixed={log?.units ?? "metric"}>
      <div className="app">
        <header className="topbar">
          <a href="#/" className="brand">
            <img src="./icon.svg" alt="" width={32} height={32} />
            {tabTitle && path !== "/" ? tabTitle : "DiveDeck"}
          </a>
          {/* The file's state, and the way to Your file (importing, sending to the PC). */}
          {log && (
            <a href="#/file" className="live file-link" aria-current={path === "/file" ? "page" : undefined} aria-label={t("phone.openFile")}>
              {drive ? (
                <DriveLive state={driveState} />
              ) : (
                <>
                  <span className="status">
                    <span className="dot good" />
                    <strong>{t("nav.offline")}</strong>
                  </span>
                  <span>{t("phone.exported", { date: formatDate(localTime(log.exportedAt), false, lang) })}</span>
                </>
              )}
              <span className="chevron" aria-hidden="true">
                ›
              </span>
            </a>
          )}
        </header>
        {log && (
          <nav className="nav" aria-label={t("nav.main")}>
            {TABS.map((tab) => (
              <a key={tab.href} href={`#${tab.href}`} className="link" aria-current={current(tab.href) ? "page" : undefined}>
                <Glyph icon={tab.icon} />
                {t(tab.label)}
              </a>
            ))}
          </nav>
        )}
        <main className="page" data-tab={tabTitle ? "" : undefined}>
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
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void importFile(file);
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
