"use client";

import { DRILLS } from "@/lib/drills";
import { onTabKey, Tabs } from "@/components/Tabs";
import { SaveError, SaveStatus, useSaveState } from "@/components/SaveStatus";
import { formatShift } from "@/lib/clockCheck";
import type { SiteSuggestion } from "@/lib/diveDefaults";
import { compass } from "@/lib/conditions";
import type { Cert } from "@/lib/certs";
import { type Current, DIVE_TAGS, type DetailsPatch, type DiveDetails, type FeltTemp } from "@/lib/record";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { type MouseEvent, useState } from "react";
import { DetailsForm } from "@/components/DetailsForm";
import { DiveLead } from "@/components/DiveLead";
import { usePageTitle } from "@/components/LangAgent";
import { LoadFailed } from "@/components/LoadFailed";
import { headline, MetricCards, scoreInDebrief, ScoreRing, worstFinding } from "@/components/DiveSummary";
import { FindingBadge, Findings } from "@/components/Findings";
import { FoldedMarkdown } from "@/components/FoldedMarkdown";
import { ProfileCharts } from "@/components/ProfileCharts";
import { AskClaude } from "@/components/AskClaude";
import { CopyPrevious } from "@/components/CopyPrevious";
import { PasteDebrief } from "@/components/PasteDebrief";
import { onPhone, pageHash } from "@/components/phone";
import { api, useLive } from "@/components/useLive";
import { useUnits } from "@/components/Units";
import { useSettings } from "@/components/useSettings";
import { autoDebrief } from "@/lib/autoDebrief";
import { diveText } from "@/lib/claudeText";
import { computerName, formatDate, localTime } from "@/lib/format";
import { gasesText, gasText } from "@/lib/gasText";
import { rich } from "@/lib/i18n/rich";
import { BIN_DAYS, HISTORY_KEEP } from "@/lib/record";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { Kit, Water } from "@/lib/kit";
import type { WeightingEstimate } from "@/lib/weighting";
import type { DiveView } from "@/lib/views";
import { Command } from "@/components/Command";

type Data = DiveView & { version: string; siteSuggestions: SiteSuggestion[]; pastCert: { maxDepthM: number; cert: Cert } | null; lifeSuggestions: string[] };

/** The debrief names another score than the app's own: which is which, so the two don't read as a mistake. */
function ScoreNote({ data }: { data: Data }) {
  const t = useT();
  const said = data.review ? scoreInDebrief(data.review.markdown) : null;
  if (said === null || data.metrics.score === null || said === data.metrics.score) return null;
  return <p className="muted">{t("dive.scoreDiffers", { said, score: data.metrics.score })}</p>;
}

/** The companion's debrief, and a way to ask for one: here with an API key, or in Claude Code / Codex. */
function Debrief({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const { settings } = useSettings();
  const t = useT();
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const provider = settings?.providers.find((p) => p.id === settings.provider);

  async function ask() {
    setBusy(true);
    setFailure(null);
    try {
      await api("/api/coach/review", "POST", { diveId: data.id, lang });
      onSaved();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="review">
      {data.review ? (
        <>
          <ScoreNote data={data} />
          <FoldedMarkdown key={data.review.savedAt} markdown={data.review.markdown} />
          <p className="muted">{t("common.savedOn", { date: formatDate(localTime(data.review.savedAt), true, lang) })}</p>
        </>
      ) : (
        <p className="muted">{t("dive.noDebrief")}</p>
      )}
      {provider?.usesApi && !provider.key ? (
        <p className="notice">{rich(t("companion.addKey", { name: provider.name }), { a: (s) => <Link href="/settings#companion">{s}</Link> })}</p>
      ) : provider?.usesApi ? (
        <div className="row">
          <button className="button" disabled={busy} onClick={ask}>
            {busy ? t("dive.debriefing") : data.review ? t("dive.newDebrief") : t("dive.getDebrief")}
          </button>
          <span className="muted">{t("dive.billed", { name: provider.name })}</span>
        </div>
      ) : provider ? (
        <p className="muted">
          {t("dive.askIn", { app: provider.app ?? "Claude Code / Codex" })} <Command text={`/mcp__divedeck__dive-review ${data.seq}`} />
        </p>
      ) : null}
      {failure && <div className="error" role="alert">{failure}</div>}
    </div>
  );
}

/** On the phone: the companion's debrief from the PC, one from the numbers until it comes, and Claude to ask. */
function PhoneDebrief({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const t = useT();
  const lang = useLang();
  const hasPc = !!onPhone()?.hasPc();
  return (
    <div className="review">
      {data.review ? (
        <>
          <ScoreNote data={data} />
          <FoldedMarkdown key={data.review.savedAt} markdown={data.review.markdown} />
          <p className="muted">{t("common.savedOn", { date: formatDate(localTime(data.review.savedAt), true, lang) })}</p>
        </>
      ) : (
        <>
          <p className="muted" style={{ marginTop: 0 }}>
            <strong>{t("phone.autoDebrief")}</strong>
          </p>
          <FoldedMarkdown markdown={autoDebrief(data.metrics, data.averages, lang, hasPc)} />
          <p className="muted">{t(hasPc ? "phone.noDebrief" : "phone.noDebriefHere")}</p>
        </>
      )}
      <AskClaude title={t("dive.title", { seq: data.seq })} about={(o) => diveText(data, o)} defaultQuestion={t("ask.dive")} personal />
      <PasteDebrief id={data.id} replaces={!!data.review} onSaved={onSaved} />
    </div>
  );
}

/** Debrief and findings in one panel, as two tabs. */
function DebriefAndFindings({ data, onSaved }: { data: Data; onSaved: () => void }) {
  const t = useT();
  const [tab, setTab] = useState<"debrief" | "findings">("debrief");
  const tabs = [
    { id: "debrief", label: t("diveList.debrief") },
    { id: "findings", label: t("dive.findings", { n: data.findings.length }) },
  ] as const;
  return (
    <section className="card" aria-label={t("dive.debriefAndFindings")}>
      <div className="tabs" role="tablist" aria-label={t("dive.debriefAndFindings")} onKeyDown={onTabKey}>
        {tabs.map((x) => (
          <button
            key={x.id}
            id={`tab-${x.id}`}
            type="button"
            role="tab"
            aria-selected={tab === x.id}
            tabIndex={tab === x.id ? 0 : -1}
            aria-controls={`panel-${x.id}`}
            onClick={() => setTab(x.id)}
          >
            {x.label}
          </button>
        ))}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "debrief" && onPhone() ? <PhoneDebrief data={data} onSaved={onSaved} /> : tab === "debrief" ? <Debrief data={data} onSaved={onSaved} /> : <Findings findings={data.findings} />}
      </div>
    </section>
  );
}

const FIELD_LABEL: Record<string, Key> = {
  site: "details.site",
  location: "details.location",
  buddy: "details.buddy",
  notes: "details.notes",
  tankVolumeL: "details.volume",
  gas: "details.gas",
  gearSetId: "details.gearSet",
  ballastKg: "details.lead",
  water: "details.water",
  weighting: "details.felt",
  leaveOut: "dive.leaveOut",
  review: "diveList.debrief",
};

interface Versions {
  version: string;
  versions: { savedAt: string; replacedAt: string; changed: string[]; hasReview: boolean }[];
}

/** What was filled in before, and the debrief before, to bring back after a wrong edit. */
function EarlierVersions({ id, onRestored }: { id: string; onRestored: () => void }) {
  const t = useT();
  const lang = useLang();
  const { data } = useLive<Versions>(`/api/dives/${id}/history`);
  const [failure, setFailure] = useState<string | null>(null);
  if (!data?.versions.length) return null;

  async function restore(replacedAt: string) {
    if (!window.confirm(t("dive.confirmRestoreVersion", { date: formatDate(replacedAt.slice(0, 19), true, lang) }))) return;
    setFailure(null);
    try {
      await api(`/api/dives/${id}/history`, "POST", { replacedAt });
      onRestored();
    } catch (err) {
      setFailure((err as Error).message);
    }
  }

  return (
    <details className="versions">
      <summary>
        {t("dive.versions")} ({data.versions.length})
      </summary>
      <p className="muted">{t("dive.versionsHelp", { n: HISTORY_KEEP })}</p>
      <ul className="row-list">
        {data.versions.map((v) => (
          <li key={v.replacedAt}>
            <span>
              <strong>{t("dive.versionFrom", { date: formatDate(v.replacedAt.slice(0, 19), true, lang) })}</strong>
              <span className="muted">
                {" · "}
                {v.changed.length
                  ? t("dive.versionChanged", { fields: v.changed.map((f) => (FIELD_LABEL[f] ? t(FIELD_LABEL[f]) : f)).join(", ") })
                  : t("dive.versionSame")}
              </span>
            </span>
            {v.changed.length > 0 && (
              <button className="button" onClick={() => void restore(v.replacedAt)}>
                {t("dive.restoreVersion")}
              </button>
            )}
          </li>
        ))}
      </ul>
      {failure && <div className="error" role="alert">{failure}</div>}
    </details>
  );
}

/** Whether the dive counts in the stats, and deleting it (to the bin). */
/** How it went, as the diver felt it: each choice is saved at once. */
function HowItWent({ data, more, onMore, onChanged }: { data: Data; more: boolean; onMore: (open: boolean) => void; onChanged: () => void }) {
  const t = useT();
  const d = data.details;
  const saving = useSaveState();
  const [centre, setCentre] = useState(d.centre ?? "");
  const [visibility, setVisibility] = useState(d.visibilityM?.toString() ?? "");

  const save = (patch: DetailsPatch) =>
    saving.run(async () => {
      await api(`/api/dives/${data.id}`, "PATCH", patch);
      onChanged();
    });
  /** One of a few: pressing the chosen one again clears it. */
  const pick = <K extends keyof DiveDetails>(key: K, options: readonly string[], label: (o: string) => string) => (
    <div className="chips" role="group">
      {options.map((o) => (
        <button key={o} type="button" className="chip" aria-pressed={d[key] === o} onClick={() => void save({ [key]: d[key] === o ? null : o })}>
          {label(o)}
        </button>
      ))}
    </div>
  );
  const tags = d.tags ?? [];
  const chosen = [...tags.map((x) => t(`tags.${x}`)), ...(d.drills ?? []).map((x) => t(`drills.${x}`))];
  return (
    <section className="card stack" aria-labelledby="went-h">
      <div className="card-head">
        <h2 id="went-h">{t("went.title")}</h2>
        <SaveStatus state={saving.state} />
      </div>
      <div className="went-grid">
        <span className="muted">{t("went.temp")}</span>
        {pick("feltTemp", ["cold", "ok", "warm"], (o) => t(`went.temp_${o as FeltTemp}`))}
        <span className="muted">{t("went.current")}</span>
        {pick("current", ["none", "light", "strong"], (o) => t(`went.current_${o as Current}`))}
        <span className="muted">{t("went.visibility")}</span>
        <input
          className="small-input"
          inputMode="decimal"
          value={visibility}
          onChange={(e) => setVisibility(e.target.value)}
          onBlur={() => {
            const v = visibility.trim().replace(",", ".");
            if (v === (d.visibilityM?.toString() ?? "")) return;
            void save({ visibilityM: v ? Number(v) : null });
          }}
          placeholder="m"
          aria-label={t("went.visibility")}
        />
        <span className="muted">{t("went.trouble")}</span>
        <div className="chips" role="group">
          {(["ears", "seasick"] as const).map((k) => (
            <button key={k} type="button" className="chip" aria-pressed={!!d[k]} onClick={() => void save({ [k]: !d[k] })}>
              {t(`went.${k}`)}
            </button>
          ))}
        </div>
        <span className="muted">{t("went.site")}</span>
        <div className="stars" role="group" aria-label={t("went.site")}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" className={n <= (d.siteStars ?? 0) ? "on" : ""} aria-pressed={d.siteStars === n} aria-label={t("went.stars", { n })} onClick={() => void save({ siteStars: d.siteStars === n ? null : n })}>
              {n <= (d.siteStars ?? 0) ? "★" : "☆"}
            </button>
          ))}
        </div>
        <span className="muted">{t("went.centre")}</span>
        <input className="small-input wide" value={centre} onChange={(e) => setCentre(e.target.value)} onBlur={() => centre.trim() !== (d.centre ?? "") && void save({ centre: centre.trim() || null })} aria-label={t("went.centre")} />
        <span className="muted">{t("went.again")}</span>
        {pick("wouldReturn", ["yes", "no"], (o) => t(`went.again_${o as "yes" | "no"}`))}
      </div>
      {/* Long lists, filled in later rather than on the boat; what is chosen shows while they are folded. */}
      <details className="ready-section" open={more} onToggle={(e) => e.currentTarget.open !== more && onMore(e.currentTarget.open)}>
        <summary>
          <h3>{t("went.more")}</h3>
          {!more && chosen.length > 0 && <span className="muted">{chosen.join(", ")}</span>}
        </summary>
        <div className="went-grid">
          <span className="muted">{t("went.kind")}</span>
          <div className="chips" role="group" aria-label={t("went.kind")}>
            {DIVE_TAGS.map((tag) => (
              <button key={tag} type="button" className="chip" aria-pressed={tags.includes(tag)} onClick={() => void save({ tags: tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag] })}>
                {t(`tags.${tag}`)}
              </button>
            ))}
          </div>
          <span className="muted">{t("drills.title")}</span>
          <div className="chips" role="group" aria-label={t("drills.title")}>
            {DRILLS.map((drill) => {
              const done = d.drills ?? [];
              return (
                <button key={drill} type="button" className="chip" aria-pressed={done.includes(drill)} onClick={() => void save({ drills: done.includes(drill) ? done.filter((x) => x !== drill) : [...done, drill] })}>
                  {t(`drills.${drill}`)}
                </button>
              );
            })}
          </div>
        </div>
      </details>
      <SaveError state={saving.state} />
    </section>
  );
}

/** What the dive's file says of the details the diver can fill in. */
function recordedIn({ dive, tanks }: Data) {
  const tank = tanks.length === 1 ? tanks[0] : null;
  return {
    site: dive.site ?? undefined,
    location: dive.location ?? undefined,
    notes: dive.notes ?? undefined,
    tankVolumeL: tank?.volumeL?.toString(),
    gas: tank?.gas ?? undefined,
  };
}

/** What the diver saw and links to the photos: memories of the dive. */
function Memories({ data, onChanged }: { data: Data; onChanged: () => void }) {
  const t = useT();
  const d = data.details;
  const life = d.marineLife ?? [];
  const photos = d.photos ?? [];
  const [species, setSpecies] = useState("");
  const [url, setUrl] = useState("");
  const [caption, setCaption] = useState("");
  const saving = useSaveState();

  const save = (patch: DetailsPatch) =>
    saving.run(async () => {
      await api(`/api/dives/${data.id}`, "PATCH", patch);
      onChanged();
    });
  return (
    <section className="card stack" aria-labelledby="memories-h">
      <div className="card-head">
        <h2 id="memories-h">{t("memories.title")}</h2>
        <SaveStatus state={saving.state} />
      </div>
      <div className="chips" role="group" aria-label={t("memories.life")}>
        {life.map((name) => (
          <button key={name} type="button" className="chip life" onClick={() => void save({ marineLife: life.filter((x) => x !== name) })} title={t("memories.removeSpecies")}>
            {name} ×
          </button>
        ))}
      </div>
      <form
        className="row fields"
        onSubmit={async (e) => {
          e.preventDefault();
          // Several at once: "turtle, moray, nudibranch".
          if (species.trim() && (await save({ marineLife: [...life, ...species.split(",")] }))) setSpecies("");
        }}
      >
        <input value={species} onChange={(e) => setSpecies(e.target.value)} placeholder={t("memories.lifePlaceholder")} aria-label={t("memories.life")} list="life-seen" />
        <datalist id="life-seen">
          {data.lifeSuggestions.map((n) => (
            <option key={n} value={n} />
          ))}
        </datalist>
        <button className="button" type="submit" disabled={!species.trim()}>
          {t("common.add")}
        </button>
      </form>
      {data.lifeSuggestions.length > 0 && (
        <div className="chips" role="group" aria-label={t("memories.seenBefore")}>
          {data.lifeSuggestions.slice(0, 8).map((name) => (
            <button key={name} type="button" className="chip" aria-pressed={false} onClick={() => void save({ marineLife: [...life, name] })}>
              + {name}
            </button>
          ))}
        </div>
      )}
      {photos.length > 0 && (
        <ul className="row-list with-action">
          {photos.map((p, i) => (
            <li key={`${i}${p.url}`}>
              <a href={p.url} target="_blank" rel="noreferrer">
                {p.caption || p.url}
              </a>
              <button className="button small danger" type="button" onClick={() => void save({ photos: photos.filter((_, j) => j !== i) })}>
                {t("logbook.remove")}
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="row fields"
        onSubmit={async (e) => {
          e.preventDefault();
          const photo = { url: url.trim(), ...(caption.trim() ? { caption: caption.trim() } : {}) };
          if (await save({ photos: [...photos, photo] })) {
            setUrl("");
            setCaption("");
          }
        }}
      >
        <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://photos.app.goo.gl/…" aria-label={t("memories.photoLink")} />
        <input value={caption} onChange={(e) => setCaption(e.target.value)} placeholder={t("memories.caption")} aria-label={t("memories.caption")} />
        <button className="button" type="submit" disabled={!url.trim().startsWith("https://")}>
          {t("memories.addPhoto")}
        </button>
      </form>
      <p className="muted" style={{ margin: 0 }}>
        {t("memories.photosHelp")}
      </p>
      <SaveError state={saving.state} />
    </section>
  );
}

/** The weather and sea at the dive's place and hour, looked up on Open-Meteo when the diver asks. */
function Conditions({ data, onChanged }: { data: Data; onChanged: () => void }) {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const c = data.details.conditions;
  if (!data.dive.start) return null;

  async function run(method: "POST" | "DELETE") {
    setBusy(true);
    setFailure(null);
    try {
      await api(`/api/dives/${data.id}/conditions`, method);
      onChanged();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const parts = c
    ? [
        c.airTempC !== null ? t("conditions.air", { temp: show("temperature", c.airTempC) }) : null,
        c.windKmh !== null
          ? t("conditions.wind", { speed: `${c.windKmh} km/h`, from: c.windFromDeg !== null ? compass(c.windFromDeg) : "" }) +
            (c.gustKmh !== null && c.gustKmh > c.windKmh + 5 ? ` ${t("conditions.gusts", { speed: `${c.gustKmh} km/h` })}` : "")
          : null,
        c.waveM !== null ? t("conditions.waves", { height: show("depth", c.waveM) }) : null,
        c.waterTempC !== null ? t("conditions.water", { temp: show("temperature", c.waterTempC) }) : null,
        c.cloudPercent !== null ? t("conditions.cloud", { percent: c.cloudPercent }) : null,
        c.rainMm ? t("conditions.rain", { mm: c.rainMm }) : null,
      ].filter(Boolean)
    : [];
  return (
    <section className="card stack" aria-labelledby="conditions-h">
      <h2 id="conditions-h">{t("conditions.title")}</h2>
      {c ? (
        <>
          <p>{parts.join(" · ") || t("conditions.none")}</p>
          <p className="muted">
            {t("conditions.source", { place: c.place, hour: formatDate(c.hour, true, lang) })}{" "}
            <button type="button" className="link-button" disabled={busy} onClick={() => void run("POST")}>
              {t("conditions.again")}
            </button>{" "}
            <button type="button" className="link-button" disabled={busy} onClick={() => void run("DELETE")}>
              {t("conditions.remove")}
            </button>
          </p>
        </>
      ) : (
        <div className="row">
          <button type="button" className="button" disabled={busy} onClick={() => void run("POST")}>
            {busy ? t("conditions.looking") : t("conditions.get")}
          </button>
          <span className="muted">{t("conditions.help")}</span>
        </div>
      )}
      {failure && <div className="error" role="alert">{failure}</div>}
    </section>
  );
}

function InLog({ data, onChanged }: { data: Data; onChanged: () => void }) {
  const t = useT();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setFailure(null);
    try {
      await fn();
    } catch (err) {
      setFailure((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const leaveOut = (on: boolean) => act(async () => {
    await api(`/api/dives/${data.id}`, "PATCH", { leaveOut: on || null });
    onChanged();
  });
  const remove = () => {
    if (!window.confirm(t("dive.confirmDelete", { seq: data.seq, days: BIN_DAYS }))) return;
    void act(async () => {
      await api(`/api/dives/${data.id}`, "DELETE");
      router.push("/dives#bin");
    });
  };

  return (
    <section className="card stack" aria-labelledby="in-log-h">
      <h2 id="in-log-h">{t("dive.inLog")}</h2>
      <label className="check-row">
        <input type="checkbox" checked={!!data.details.leaveOut} disabled={busy} onChange={(e) => void leaveOut(e.target.checked)} />
        <span>
          <strong>{t("dive.leaveOut")}</strong>
          <span className="muted"> · {t("dive.leaveOutHelp")}</span>
        </span>
      </label>
      <EarlierVersions id={data.id} onRestored={onChanged} />
      <div className="row">
        <Link className="button" href={`/dives/new#from-${data.id}`}>
          {t("dive.similar")}
        </Link>
        <button className="button danger" disabled={busy} onClick={remove}>
          {t("dive.delete")}
        </button>
      </div>
      {failure && <div className="error" role="alert">{failure}</div>}
    </section>
  );
}

/** Other places a link may point at, and the tab that holds them. */
const TAB_ALIASES: Record<string, string> = { profile: "analysis", debrief: "analysis", conditions: "went", "went-h": "went", "memories-h": "memories", "in-log": "details" };

export default function DivePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  const { data, error, loading, reload } = useLive<Data>(`/api/dives/${id}`);
  // Kept here: the form is drawn anew after each save, and would fold up again.
  const [moreWent, setMoreWent] = useState(false);
  const kit = useLive<Kit & { version: string; estimates: Record<string, Record<Water, WeightingEstimate>> }>("/api/kit").data;
  usePageTitle(data ? [t("dive.title", { seq: data.seq }), data.dive.site].filter(Boolean).join(" · ") : null);
  if (error && !data) return <LoadFailed error={error} back="/dives" />;
  if (!data) return <p className="muted">{t("dive.loading")}</p>;
  const { dive, metrics } = data;
  const site = [dive.site, dive.location].filter(Boolean).join(", ");
  const shown = data.findings;
  const worst = worstFinding(shown);
  const copyPrevious = <CopyPrevious id={data.id} details={data.details} previous={data.previous} kit={kit ?? null} onChanged={reload} />;
  /** To another dive on the same tab: filling in several, one after another. */
  const keepTab = (to: string) => (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // a new tab or window
    e.preventDefault();
    router.push(`/dives/${to}${pageHash()}`, { scroll: false });
  };

  return (
    <div className={`stack wide-page ${loading ? "loading" : ""}`} style={{ gap: "1.25rem" }}>
      <div className="dive-head with-nav">
        <div>
          <Link className="back" href="/dives">
            ‹ {t("nav.log")}
          </Link>
          <h1>{t("dive.title", { seq: data.seq })}</h1>
          <div className="secondary">
            {[formatDate(dive.start, true, lang), gasesText(metrics.gases, t) || t("diveList.gasUnknown"), computerName(dive.computer), data.details.buddy ? t("dive.with", { buddy: data.details.buddy }) : null]
              .filter(Boolean)
              .join(" · ")}
            {" · "}
            {site || <a href="#details">{t("dive.addSite")}</a>}
          </div>
        </div>
        <nav className="row" aria-label={t("dive.other")}>
          {data.prevId ? (
            <Link className="button" href={`/dives/${data.prevId}`} onClick={keepTab(data.prevId)} aria-label={t("dive.previous", { seq: data.seq - 1 })}>
              ‹ #{data.seq - 1}
            </Link>
          ) : (
            <span className="button" aria-disabled="true">
              ‹
            </span>
          )}
          {data.nextId ? (
            <Link className="button" href={`/dives/${data.nextId}`} onClick={keepTab(data.nextId)} aria-label={t("dive.next", { seq: data.seq + 1 })}>
              #{data.seq + 1} ›
            </Link>
          ) : (
            <span className="button" aria-disabled="true">
              ›
            </span>
          )}
        </nav>
      </div>
      {data.pastCert && (
        <div className="notice warning" role="status">
          {t("dive.pastCert", {
            depth: show("depth", data.dive.maxDepthM),
            limit: show("depth", data.pastCert.maxDepthM),
            card: [data.pastCert.cert.agency, data.pastCert.cert.name || t(`certs.${data.pastCert.cert.level}`)].filter(Boolean).join(" "),
          })}{" "}
          <Link href="/logbook">{t("nav.logbook")}</Link>
        </div>
      )}
      {data.details.clockShiftMin ? <p className="muted">{t("clock.corrected", { shift: formatShift(data.details.clockShiftMin) })}</p> : null}
      {data.rescored.map((rule) => (
        <div className="notice" key={rule}>
          <strong>{t("rules.rescored")}</strong> {t(`rules.${rule}`)}
        </div>
      ))}

      <Tabs
        label={t("dive.tabs")}
        tabs={[
          { id: "analysis", label: t("dive.tab.analysis") },
          { id: "went", label: t("dive.tab.went"), dot: !data.details.feltTemp || data.details.ballastKg === undefined || !data.details.weighting },
          { id: "memories", label: t("dive.tab.memories") },
          { id: "details", label: t("dive.tab.details"), dot: !data.details.site && !data.dive.site },
        ]}
        aliases={TAB_ALIASES}
      >
        {(tab) =>
          tab === "analysis" ? (
            <>
              <section className="card verdict" aria-label={t("dive.score")}>
                {metrics.score !== null && <ScoreRing score={metrics.score} severity={worst?.severity} />}
                <div className="verdict-text">
                  {/* A serious problem by its name; otherwise the sentence that sums the dive up. */}
                  <p className={`headline ${worst?.severity === "critical" ? "critical" : ""}`}>{worst?.severity === "critical" ? worst.title : metrics.noProfile && !worst ? t("summary.noScore") : headline(shown, t)}</p>
                  {worst?.severity === "critical" && <p className="secondary">{headline(shown, t)}</p>}
                </div>
                <div className="row verdict-badges" style={{ gap: "0.5rem" }}>
                  {shown.filter((f) => f !== worst || worst.severity !== "critical").map((f, i) => (
                    <FindingBadge key={`${f.title}${i}`} finding={f} />
                  ))}
                </div>
              </section>

              <MetricCards data={data} detailsHref="#details" />

              <section className="card" aria-labelledby="profile-h">
                <h2 id="profile-h">{t("summary.profile")}</h2>
                <ProfileCharts view={data} />
              </section>

              <DebriefAndFindings data={data} onSaved={reload} />
            </>
          ) : tab === "went" ? (
            <>
              {copyPrevious}
              {/* The lead first: what is forgotten soonest after the dive. */}
              <DiveLead key={`lead:${data.details.ballastKg ?? ""}`} id={data.id} details={data.details} site={data.dive.site} kit={kit ?? null} onChanged={reload} />
              <HowItWent key={JSON.stringify(data.details)} data={data} more={moreWent} onMore={setMoreWent} onChanged={reload} />
              <Conditions data={data} onChanged={reload} />
            </>
          ) : tab === "memories" ? (
            <Memories data={data} onChanged={reload} />
          ) : (
            <>
              {copyPrevious}
              <section className="card" id="details" aria-labelledby="details-h">
                <h2 id="details-h">{t("dive.details")}</h2>
                <p className="muted">{t("dive.detailsHelp")}</p>
                <DetailsForm key={JSON.stringify(data.details)} id={data.id} details={data.details} recorded={recordedIn(data)} onSaved={reload} siteSuggestions={data.siteSuggestions} />
                {data.tanks.length > 0 && (
                  <p className="muted">
                    {t("dive.tanks", {
                      tanks: data.tanks
                        .map(
                          (k) =>
                            `${k.volumeL ? show("volume", k.volumeL) : t("dive.volumeUnknown")}, ${k.startBar !== null ? `${show("pressure", k.startBar)} → ${show("pressure", k.endBar)}` : t("dive.noPressure")}${k.gas ? `, ${gasText(k.gas, t)}` : ""}`,
                        )
                        .join("; "),
                    })}
                  </p>
                )}
                <p className="muted">
                  {t("dive.imported", { file: data.source.fileName, date: formatDate(data.importedAt.slice(0, 19), false, lang) })} · id <code>{data.id}</code>
                </p>
              </section>
              <InLog data={data} onChanged={reload} />
            </>
          )
        }
      </Tabs>
    </div>
  );
}
