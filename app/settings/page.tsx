"use client";

import { useState } from "react";
import { LanguagePicker } from "@/components/LanguagePicker";
import { StorageSettings } from "@/components/StorageSettings";
import { rich } from "@/lib/i18n/rich";
import { useLang, useT } from "@/lib/i18n/useLang";
import { useUnits } from "@/components/Units";
import type { UnitSystem } from "@/lib/measure";
import { type ProviderView, useSettings } from "@/components/useSettings";
import { api } from "@/components/useLive";
import type { AppStatus } from "@/lib/server/agentApps";
import { Command } from "@/components/Command";
import { done, failed, OkLine, type Outcome, StatusLine, WarnLine } from "@/components/StatusLine";
import { fromPhoneSummary, reloadPhoneStatus, usePhoneStatus } from "@/components/PhoneStatus";
import { formatDate, localTime } from "@/lib/format";

function Commands({ status }: { status: AppStatus }) {
  const t = useT();
  const name = status.app === "claude-code" ? "Claude Code" : "Codex";
  if (status.runs === "typescript") return <OkLine>{t("settings.connected", { name })}</OkLine>;
  return (
    <div className="stack" style={{ gap: "0.4rem" }}>
      {status.runs === "python" ? (
        <WarnLine>{t("settings.python", { name })}</WarnLine>
      ) : status.registered ? (
        <WarnLine>{t("settings.otherServer", { name })}</WarnLine>
      ) : (
        <p className="secondary">{t("settings.connectOnce", { name })}</p>
      )}
      <Command block text={status.commands.join("\n")} />
      <p className="muted">{t("settings.restart", { name })}</p>
    </div>
  );
}

function ApiProvider({ p, onSave }: { p: ProviderView; onSave: (patch: object) => Promise<unknown> }) {
  const [key, setKey] = useState("");
  const [model, setModel] = useState(p.model);
  const [models, setModels] = useState<string[]>(p.models);
  const [message, setMessage] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);
  const t = useT();

  async function run(fn: () => Promise<unknown>, doneText: string) {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      setMessage(done(doneText));
    } catch (err) {
      setMessage(failed(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="form">
      <label className="wide">
        {t("settings.apiKey")}{" "}
        {p.key ? `(${p.key.source === "saved" ? t("settings.keySaved") : t("settings.keyFrom", { source: p.key.source })}: ${p.key.masked})` : `(${t("settings.noKey")})`}
        <input
          type="password"
          autoComplete="off"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={p.key ? t("settings.replaceKey") : t("settings.pasteKey")}
        />
      </label>
      <div className="row wide">
        <button className="button primary" disabled={busy || !key.trim()} onClick={() => run(() => onSave({ key: { provider: p.id, value: key } }).then(() => setKey("")), t("settings.keySavedMsg"))}>
          {t("settings.saveKey")}
        </button>
        {p.key?.source === "saved" && (
          <button className="button" disabled={busy} onClick={() => run(() => onSave({ key: { provider: p.id, value: null } }), t("settings.keyRemoved"))}>
            {t("settings.removeKey")}
          </button>
        )}
        <a href={p.keyUrl} target="_blank" rel="noreferrer">
          {t("settings.getKey")}
        </a>
      </div>
      <label>
        {t("settings.model")}
        <input list={`models-${p.id}`} value={model} onChange={(e) => setModel(e.target.value)} />
        <datalist id={`models-${p.id}`}>
          {models.map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </label>
      <div className="row" style={{ alignSelf: "end" }}>
        <button className="button" disabled={busy || !model.trim()} onClick={() => run(() => onSave({ provider: p.id, model }), t("settings.modelSet", { model }))}>
          {t("settings.useModel")}
        </button>
        <button
          className="button"
          disabled={busy || !p.key}
          onClick={() =>
            run(async () => {
              const { models: list } = await api<{ models: string[] }>("/api/settings/models", "POST", { provider: p.id });
              setModels(list);
            }, t("settings.modelsLoaded"))
          }
        >
          {t("settings.loadModels")}
        </button>
      </div>
      <StatusLine outcome={message} className="wide" />
    </div>
  );
}

/** Metric or imperial for everything the pages show; the log itself stays metric. */
function UnitsSettings() {
  const { system, setSystem } = useUnits();
  const t = useT();
  const [failure, setFailure] = useState<string | null>(null);
  const choose = (next: UnitSystem) => setSystem(next).then(() => setFailure(null), (err: Error) => setFailure(err.message));
  return (
    <div className="card stack" id="units">
      <h2>{t("settings.units")}</h2>
      <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: "0.4rem" }}>
        <legend className="muted">{t("settings.unitsHow")}</legend>
        <label className="row" style={{ gap: "0.5rem" }}>
          <input type="radio" name="units" checked={system === "metric"} onChange={() => choose("metric")} />
          {t("settings.metric")}
        </label>
        <label className="row" style={{ gap: "0.5rem" }}>
          <input type="radio" name="units" checked={system === "imperial"} onChange={() => choose("imperial")} />
          {t("settings.imperial")}
        </label>
      </fieldset>
      <p className="muted" style={{ margin: 0 }}>
        {t("settings.unitsNote")}
      </p>
      {failure && <div className="error">{failure}</div>}
    </div>
  );
}

/** The page's cards, most used first, with links to them at the top. */
const SECTIONS = [
  { id: "storage", label: "storage.title" },
  { id: "phone", label: "settings.phone" },
  { id: "export", label: "settings.exportLog" },
  { id: "companion", label: "settings.companion" },
  { id: "units", label: "settings.units" },
  { id: "computer", label: "settings.computer" },
] as const;

export default function SettingsPage() {
  const { settings, error, save } = useSettings();
  const [installed, setInstalled] = useState<Outcome>(null);
  const t = useT();
  if (error) return <div className="error">{error}</div>;
  if (!settings) return <p className="muted">{t("settings.loading")}</p>;
  const active = settings.providers.find((p) => p.id === settings.provider)!;

  return (
    <div className="stack">
      <div className="page-head">
        <h1>{t("nav.settings")}</h1>
        <LanguagePicker />
      </div>
      <nav aria-label={t("settings.onThisPage")}>
        <ul className="toc">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`}>{t(s.label)}</a>
            </li>
          ))}
        </ul>
      </nav>

      <StorageSettings />

      <PhoneCard file={settings.phoneFile} />

      <div className="card stack" id="export">
        <h2>{t("settings.exportLog")}</h2>
        <p className="secondary">{t("settings.exportLogHelp")}</p>
        <div className="row">
          <a className="button" href="/api/export/log?format=csv" download>
            {t("settings.exportCsv")}
          </a>
          <a className="button" href="/api/export/log?format=uddf" download>
            {t("settings.exportUddf")}
          </a>
        </div>
      </div>

      <div className="card stack" id="companion">
        <h2>{t("settings.companion")}</h2>
        <p className="secondary">{t("settings.companionIntro")}</p>
        <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0, gap: "0.4rem" }}>
          <legend className="muted">{t("settings.howRun")}</legend>
          {settings.providers.map((p) => (
            <label key={p.id} className="row" style={{ gap: "0.5rem" }}>
              <input type="radio" name="provider" checked={p.id === settings.provider} onChange={() => save({ provider: p.id })} />
              <span>
                {p.name}
                <span className="muted"> · {p.usesApi ? t("companion.billed") : t("settings.noCost")}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <h3 style={{ margin: "0.5rem 0 0" }}>{active.name}</h3>
        {active.usesApi ? (
          <ApiProvider key={active.id} p={active} onSave={save} />
        ) : (
          <>
            <Commands status={active.id === "claude-code" ? settings.apps.claudeCode : settings.apps.codex} />
            {active.id === "claude-code" &&
              (settings.apps.claudeCode.reviewCommandInstalled ? (
                <OkLine>{t("settings.commandInstalled")}</OkLine>
              ) : (
                <div className="row">
                  <button
                    className="button"
                    onClick={() =>
                      api("/api/settings/review-command", "POST")
                        .then(() => setInstalled(done(t("settings.installedMsg"))))
                        .catch((err: Error) => setInstalled(failed(err)))
                    }
                  >
                    {t("settings.install")}
                  </button>
                </div>
              ))}
            <StatusLine outcome={installed} />
            <p className="muted">
              {rich(t("settings.thenAsk", { app: active.app ?? "" }), { cmd: () => <Command text="/mcp__divedeck__dive-review" /> })}
            </p>
          </>
        )}
      </div>

      <UnitsSettings />

      <div className="card" id="computer">
        <h2>{t("settings.computer")}</h2>
        <p className="secondary">
          {t("settings.configPath")} <code>{settings.configPath}</code>
          <br />
          {t("settings.dataFolder")} <code>{settings.dataFolder}</code>
        </p>
      </div>
    </div>
  );
}

/** The phone's file: where it is, when it was last written, what went wrong, and what the phone sent last. */
function PhoneCard({ file }: { file: string }) {
  const t = useT();
  const lang = useLang();
  const s = usePhoneStatus();
  const when = (iso: string) => formatDate(localTime(iso), true, lang);
  return (
    <div className="card stack" id="phone">
      <h2>{t("settings.phone")}</h2>
      <p className="secondary" style={{ margin: 0 }}>
        {t("settings.phoneHelp")}
      </p>
      <p style={{ margin: 0 }}>
        {t("settings.phoneFile")} <code>{file}</code>
      </p>
      {s?.failed ? (
        <StatusLine outcome={failed(t("sync.failed", { error: s.failed.message }))} />
      ) : s?.writtenAt ? (
        <OkLine>{t("settings.phoneWrittenAt", { date: when(s.writtenAt) })}</OkLine>
      ) : null}
      <PhoneFileButtons />
      <h3 style={{ margin: "0.5rem 0 0" }}>{t("settings.fromPhoneTitle")}</h3>
      <p className="secondary" style={{ margin: 0 }}>
        {t("settings.fromPhoneHelp")}
      </p>
      {s?.fromPhone && (
        <p style={{ margin: 0 }}>
          {t("settings.fromPhoneLast", { date: when(s.fromPhone.at), what: fromPhoneSummary(s.fromPhone.lines, t) })}
        </p>
      )}
      {s?.fromPhoneError && <WarnLine>{t("settings.fromPhoneError", { error: s.fromPhoneError })}</WarnLine>}
    </div>
  );
}

/** Writes the phone's file now (it is also written after every change), or downloads it. */
function PhoneFileButtons() {
  const t = useT();
  const [message, setMessage] = useState<Outcome>(null);
  const [busy, setBusy] = useState(false);
  async function refresh() {
    setBusy(true);
    try {
      await api("/api/export", "POST");
      setMessage(done(t("settings.phoneFileWritten")));
    } catch (err) {
      setMessage(failed(err));
    } finally {
      setBusy(false);
      void reloadPhoneStatus();
    }
  }
  return (
    <>
      <div className="row">
        <button type="button" className="button primary" onClick={refresh} disabled={busy}>
          {busy ? t("common.saving") : t("settings.phoneFileNow")}
        </button>
        <a className="button" href="/api/export" download>
          {t("settings.export")}
        </a>
      </div>
      <StatusLine outcome={message} />
    </>
  );
}
