import { App as NativeApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { useEffect, useState } from "react";
import { About } from "@/components/About";
import { appVersion, compareVersions, LATEST_URL } from "@/lib/appVersion";
import { useT } from "@/lib/i18n/useLang";
import { isPersonalBuild } from "./drive";
import { dismissUpdate, isDismissed, newerVersion } from "./update";

// Android's public app only: the diver's own build comes from their PC, and there is no iPhone app to download.
const canUpdate = Capacitor.getPlatform() !== "ios" && !isPersonalBuild;

/** A newer DiveDeck to download; on the dashboard until put away. */
export function UpdateNotice() {
  const t = useT();
  const [version, setVersion] = useState<string | null>(null);
  useEffect(() => {
    if (!canUpdate || !Capacitor.isNativePlatform()) return;
    // Offline is normal: asked again the next time the app is opened.
    const check = () =>
      void newerVersion(appVersion(), false).then(
        (v) => setVersion(v && !isDismissed(v) ? v : null),
        () => undefined,
      );
    check();
    const resume = NativeApp.addListener("resume", check);
    return () => void resume.then((h) => h.remove());
  }, []);
  if (!version) return null;
  return (
    <div className="notice row" role="status">
      <span>{t("about.newVersion", { version })}</span>
      <a className="button small" href={LATEST_URL} target="_blank" rel="noreferrer">
        {t("about.getIt")}
      </a>
      <button
        type="button"
        className="button small"
        aria-label={t("dash.dismiss")}
        onClick={() => {
          dismissUpdate(version);
          setVersion(null);
        }}
      >
        ×
      </button>
    </div>
  );
}

/** The phone and the PC a version apart: what one writes the other may not read. */
export function VersionGap({ pc }: { pc?: string }) {
  const t = useT();
  const gap = pc ? compareVersions(pc, appVersion(), 2) : 0;
  if (!gap) return null;
  return <div className="notice warning">{t(gap > 0 ? "about.phoneOlder" : "about.pcOlder", { pc: pc!, phone: appVersion() })}</div>;
}

/** This app's version, the PC's, and whether a newer one is out. */
export function PhoneAbout({ pc }: { pc?: string }) {
  const t = useT();
  const [state, setState] = useState<"checking" | "newest" | "failed" | { version: string } | null>(null);
  const check = () => {
    setState("checking");
    newerVersion(appVersion(), true).then(
      (version) => setState(version ? { version } : "newest"),
      (e) => {
        console.warn("New version:", e);
        setState("failed");
      },
    );
  };
  return (
    <About>
      {pc && <p style={{ margin: 0 }}>{t("about.pcVersion", { version: pc })}</p>}
      <VersionGap pc={pc} />
      {canUpdate && (
        <>
          <div className="row actions">
            <button type="button" className="button" onClick={check} disabled={state === "checking"}>
              {t(state === "checking" ? "about.checking" : "about.check")}
            </button>
          </div>
          <div role="status">
            {state === "newest" && t("about.newest")}
            {state === "failed" && t("about.checkFailed")}
            {typeof state === "object" && state && (
              <>
                {t("about.newVersion", { version: state.version })}{" "}
                <a href={LATEST_URL} target="_blank" rel="noreferrer">
                  {t("about.getIt")}
                </a>
              </>
            )}
          </div>
          <p className="muted" style={{ margin: 0 }}>
            {t("about.checkHelp")}
          </p>
        </>
      )}
    </About>
  );
}
