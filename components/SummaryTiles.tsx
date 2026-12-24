import Link from "next/link";
import { formatDate, formatMinutes } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { LogView } from "@/lib/views";
import { Measure } from "./Measure";
import { useUnits } from "./Units";

/**
 * Dives, time underwater, the deepest and the latest score. A tile that leads somewhere is a link as
 * a whole. Shared by the web app and the phone app.
 */
export function SummaryTiles({ log }: { log: Pick<LogView, "dives" | "totals"> }) {
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  const { totals, dives } = log;
  if (!dives.length) return null;
  // The latest dive with a score: one logged by hand has none.
  const latest = dives.findLast((d) => d.score !== null) ?? dives[dives.length - 1];
  const deepest = dives.reduce((a, b) => (b.maxDepthM > a.maxDepthM ? b : a));
  return (
    <section className="tiles" aria-label={t("tiles.summary")}>
      <Link href="/dives" className="card tile">
        <div className="label">{t("tiles.dives")}</div>
        <div className="value">{totals.dives}</div>
        <div className="note">{dives[0].start ? t("tiles.since", { date: formatDate(dives[0].start, false, lang) }) : ""}</div>
      </Link>
      <div className="card tile">
        <div className="label">{t("tiles.time")}</div>
        <div className="value">
          <Measure text={formatMinutes(totals.minutes, lang)} />
        </div>
        <div className="note">{t("tiles.average", { time: formatMinutes(totals.minutes / totals.dives, lang) })}</div>
      </div>
      <Link href={`/dives/${deepest.id}`} className="card tile">
        <div className="label">{t("tiles.deepest")}</div>
        <div className="value">
          <Measure text={show("depth", totals.deepestM)} />
        </div>
        <div className="note">{t("tiles.dive", { seq: deepest.seq })}</div>
      </Link>
      <Link href={`/dives/${latest.id}`} className="card tile">
        <div className="label">{t("tiles.latestScore")}</div>
        <div className="value">{totals.latestScore ?? "–"}</div>
        <div className="note">{totals.latestScore === null ? t("tiles.noScoreYet") : t("tiles.dive", { seq: latest.seq })}</div>
      </Link>
    </section>
  );
}
