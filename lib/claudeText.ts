/**
 * A dive, or the whole log in short, as text with a question on top: for the Claude app on the phone,
 * which can't reach the dive log itself. The figures are DiveDeck's own; the diver's name for the
 * buddy, the notes and the like go along only when asked for.
 */

import { type Lang, writeIn } from "./i18n";
import type { DiveView, LogView } from "./views";

export interface ClaudeTextOptions {
  question: string;
  /** With the buddy and the diver's notes. */
  personal: boolean;
  lang: Lang;
}

const CONTEXT =
  "Answer as a supportive, experienced diving instructor. Use only the figures below; say what is missing instead of guessing. This is no medical advice: for symptoms after a dive, point to DAN or a hyperbaric doctor.";
/** Enough points to see the shape of a dive without filling the chat. */
const PROFILE_POINTS = 40;
/** The latest dives the log's text lists. */
const LOG_DIVES = 30;

const n = (v: number | null | undefined, unit = "", digits = 1) => (v === null || v === undefined ? null : `${Number(v.toFixed(digits))}${unit && ` ${unit}`}`);
const line = (label: string, value: string | null | undefined) => (value ? [`- ${label}: ${value}`] : []);
const head = (o: ClaudeTextOptions) => [o.question.trim(), "", `${CONTEXT} ${writeIn(o.lang)}`.trim(), ""];

export function diveText(view: DiveView, options: ClaudeTextOptions): string {
  const { dive, metrics: m, averages: avg, details: d, profile } = view;
  const usual = (v: number | undefined, unit: string) => (v === undefined ? "" : ` (my average on other dives: ${n(v, unit)})`);
  const step = Math.max(1, Math.ceil(profile.length / PROFILE_POINTS));
  const points = profile.filter((_, i) => i % step === 0 || i === profile.length - 1);
  return [
    ...head(options),
    `# Dive ${view.seq} of ${view.total}`,
    ...line("Start", dive.start?.slice(0, 16).replace("T", " ")),
    ...line("Site", [dive.site, dive.location].filter(Boolean).join(", ")),
    `- Max depth: ${n(m.maxDepthM, "m")}, average ${n(m.avgDepthM, "m")}`,
    `- Time: ${n(m.durationMin, "min", 0)}`,
    ...line("Gas", m.gases.join(", ")),
    ...line("Tanks", view.tanks.map((t) => [n(t.volumeL, "L"), t.startBar !== null && `${n(t.startBar, "bar", 0)} to ${n(t.endBar, "bar", 0) ?? "?"}`].filter(Boolean).join(", ")).join("; ")),
    ...line("Gas consumption (RMV)", m.rmvLMin === null ? null : `${n(m.rmvLMin, "L/min")}${usual(avg.rmvLMin, "L/min")}`),
    ...line("Fastest ascent", m.maxAscentRateMMin === null ? null : `${n(m.maxAscentRateMMin, "m/min")}${usual(avg.maxAscentRateMMin, "m/min")}`),
    ...line("Safety stop", n(m.safetyStopS, "s", 0)),
    ...line("Lowest no-deco time", n(m.minNdlMin, "min", 0)),
    ...line("Highest ppO2", n(m.maxPpo2, "bar", 2)),
    ...line("Lowest temperature", n(m.minTempC, "°C")),
    ...line("Lead", d.ballastKg === undefined ? null : `${d.ballastKg} kg${d.weighting ? `, felt: ${d.weighting}` : ""}`),
    ...line("Visibility", n(d.visibilityM, "m")),
    ...line("Kind of dive", d.tags?.join(", ")),
    ...line("DiveDeck's score", m.score === null ? null : `${m.score}/100`),
    ...(options.personal ? [...line("Buddy", d.buddy), ...line("My notes", dive.notes)] : []),
    ...(view.findings.length ? ["", "## Findings", ...view.findings.map((f) => `- [${f.severity}] ${f.title}: ${f.detail}`)] : []),
    ...(points.length ? ["", "## Profile (minute: depth in m)", points.map((p) => `${n(p.tMin)}: ${n(p.depthM)}`).join(", ")] : []),
  ].join("\n");
}

export function logText(log: LogView, options: ClaudeTextOptions): string {
  return [
    ...head(options),
    `# My dive log: ${log.totals.dives} dives, ${n(log.totals.minutes, "min", 0)} under water, deepest ${n(log.totals.deepestM, "m") ?? "?"}`,
    "",
    ...log.dives.slice(-LOG_DIVES).map((d) =>
      [
        `- #${d.seq} ${d.start?.slice(0, 10) ?? "no date"}`,
        d.site,
        `${n(d.maxDepthM, "m")}, ${n(d.durationMin, "min", 0)}`,
        d.gases.join(", "),
        d.rmvLMin !== null && `RMV ${n(d.rmvLMin, "L/min")}`,
        d.maxAscentRateMMin !== null && `fastest ascent ${n(d.maxAscentRateMMin, "m/min")}`,
        d.safetyStopS !== null && `safety stop ${n(d.safetyStopS, "s", 0)}`,
        d.score !== null && `score ${d.score}`,
        d.leftOut && "left out of my trends",
      ]
        .filter(Boolean)
        .join("; "),
    ),
    ...(log.insights.length ? ["", "## Trends", ...log.insights.map((f) => `- ${f.title}: ${f.detail}`)] : []),
  ].join("\n");
}
