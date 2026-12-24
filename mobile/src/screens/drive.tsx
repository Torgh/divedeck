import { lazy, Suspense, useRef, useState } from "react";
import { Command } from "@/components/Command";
import { type OAuthClient, PHONE_REDIRECT_URI, readClientFile, validClient } from "@/lib/driveSignIn";
import { formatDate, localTime } from "@/lib/format";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DriveState } from "../driveState";
import { ReconnectButton, SignInNotice } from "./notices";

const ScanCode = lazy(() => import("./scan"));

/** Google Drive on this phone: the diver's own OAuth client and sign-in, or what is connected now. */
export function DriveScreen({
  account,
  logFrom,
  state,
  supported,
  connecting,
  onConnect,
  onDisconnect,
  onReconnect,
  onRefresh,
  hasLog,
  onRestore,
}: {
  account: string | null;
  /** When the PC wrote the log this phone has. */
  logFrom?: string;
  state: DriveState;
  /** Signing in needs the installed app (its Android side); a desktop browser can't. */
  supported: boolean;
  connecting: boolean;
  onConnect: (client: OAuthClient) => void;
  /** Only for a connection made here: a build's own sign-in comes with the build. */
  onDisconnect?: () => void;
  onReconnect?: () => void;
  onRefresh: () => void;
  hasLog: boolean;
  /** Reads back, or joins, a copy that isn't this phone's. */
  onRestore: () => void;
}) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("phone.driveShort")}</h1>
      </div>
      {account && state.signIn && <SignInNotice onReconnect={onReconnect} reconnecting={connecting} />}
      {account ? (
        <section className="card stack">
          <p style={{ margin: 0 }}>{rich(t(state.alone ? "phone.driveAlone" : "phone.driveYours", { account }), { b: (s) => <strong>{s}</strong> })}</p>
          {state.checkedAt && !state.signIn && (
            <p className="secondary" style={{ margin: 0 }}>
              {t(state.ok ? "phone.lastCheckOk" : "phone.lastCheckFailed", { date: formatDate(localTime(state.checkedAt), true, lang) })}
            </p>
          )}
          {logFrom && !state.ok && (
            <p className="secondary" style={{ margin: 0 }}>
              {t("phone.logFrom", { date: formatDate(localTime(logFrom), true, lang) })}
            </p>
          )}
          {state.alone && state.sentAt && !state.copyAt && (
            <p className="secondary" style={{ margin: 0 }}>
              {t("phone.copyKept", { date: formatDate(localTime(state.sentAt), true, lang) })}
            </p>
          )}
          {state.copyAt && (
            <div className="notice warning stack" role="alert">
              <span>{t(hasLog ? "phone.copyOther" : "phone.copyOnDrive")}</span>
              <div className="row">
                <button type="button" className="button primary" onClick={onRestore} disabled={state.syncing || connecting}>
                  {hasLog ? t("phone.copyJoin") : t("phone.copyRestore", { date: formatDate(localTime(state.copyAt), true, lang) })}
                </button>
              </div>
            </div>
          )}
          <div className="row actions">
            <button type="button" className={`button ${state.copyAt ? "" : "primary"}`} onClick={onRefresh} disabled={state.syncing || connecting}>
              {state.syncing ? t("phone.checking") : t("phone.fromDrive")}
            </button>
            {onReconnect && !state.signIn && <ReconnectButton onReconnect={onReconnect} reconnecting={connecting} />}
            {onDisconnect && (
              <button type="button" className="button danger" onClick={onDisconnect} disabled={connecting}>
                {t("storage.disconnect")}
              </button>
            )}
          </div>
        </section>
      ) : (
        <Setup supported={supported} connecting={connecting} onConnect={onConnect} />
      )}
    </div>
  );
}

function Setup({ supported, connecting, onConnect }: { supported: boolean; connecting: boolean; onConnect: (client: OAuthClient) => void }) {
  const t = useT();
  const [client, setClient] = useState<OAuthClient>({ clientId: "", clientSecret: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const [scanning, setScanning] = useState(false);

  async function open(chosen: File) {
    const read = readClientFile(await chosen.text());
    setProblem(read ? null : t("phone.driveBadFile"));
    if (read) setClient(read);
  }

  return (
    <>
      <section className="card stack">
        <p style={{ margin: 0 }}>{t("phone.driveSetupIntro")}</p>
        <p style={{ margin: 0 }}>{t("phone.scanIntro")}</p>
        <div className="row">
          <button type="button" className="button primary" disabled={connecting || scanning} onClick={() => setScanning(true)}>
            {t("phone.scan")}
          </button>
        </div>
      </section>
      {scanning && (
        <Suspense fallback={null}>
          <ScanCode
            onClose={() => setScanning(false)}
            onClient={(read) => {
              setScanning(false);
              setClient(read);
              setProblem(null);
              if (supported) onConnect(read);
            }}
          />
        </Suspense>
      )}
      <section className="card stack">
        <h2 style={{ margin: 0 }}>{t("phone.byHand")}</h2>
        <ol className="stack" style={{ margin: 0, paddingLeft: "1.25rem", gap: "0.6rem" }}>
          <li>{t("phone.driveStepPc")}</li>
          <li>
            {rich(t("phone.driveStepClient"), {
              a: (s) => (
                <a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noreferrer">
                  {s}
                </a>
              ),
            })}{" "}
            <Command text={PHONE_REDIRECT_URI} />
          </li>
          <li>{t("phone.driveStepSignIn")}</li>
        </ol>
      </section>
      <form
        className="card stack"
        onSubmit={(e) => {
          e.preventDefault();
          const ready = { clientId: client.clientId.trim(), clientSecret: client.clientSecret.trim() };
          setProblem(validClient(ready) ? null : t("phone.driveBadClient"));
          if (validClient(ready)) onConnect(ready);
        }}
      >
        <div className="form">
          <label className="wide">
            {t("storage.clientId")}
            <input value={client.clientId} autoComplete="off" autoCapitalize="none" spellCheck={false} onChange={(e) => setClient({ ...client, clientId: e.target.value })} />
          </label>
          <label className="wide">
            {t("storage.clientSecret")}
            <input type="password" autoComplete="off" value={client.clientSecret} onChange={(e) => setClient({ ...client, clientSecret: e.target.value })} />
          </label>
        </div>
        <input
          ref={file}
          type="file"
          hidden
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            e.target.value = "";
            if (chosen) void open(chosen);
          }}
        />
        {problem && (
          <p className="notice warning" role="alert" style={{ margin: 0 }}>
            {problem}
          </p>
        )}
        {!supported && <p className="notice" style={{ margin: 0 }}>{t("phone.driveOnlyApp")}</p>}
        <div className="row actions">
          <button type="submit" className="button" disabled={!supported || connecting || !client.clientId.trim() || !client.clientSecret.trim()}>
            {connecting ? t("phone.reconnectWaiting") : t("storage.connect")}
          </button>
          <button type="button" className="button" disabled={connecting} onClick={() => file.current?.click()}>
            {t("phone.driveClientFile")}
          </button>
        </div>
        <p className="muted" style={{ margin: 0 }}>{t("phone.driveKept")}</p>
      </form>
    </>
  );
}
