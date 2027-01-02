import Link from "next/link";
import { formatDate, formatNumber } from "@/lib/format";
import { gasesText } from "@/lib/gasText";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DiveRow } from "@/lib/views";
import { StatusBadge } from "./Findings";
import { Sparkline } from "./Sparkline";
import { useUnits } from "./Units";

/** The latest dive as a card: its profile, where, the figures and the score. Opens the dive. */
export function LatestDive({ dive: d }: { dive: DiveRow }) {
  const { show } = useUnits();
  const t = useT();
  const lang = useLang();
  return (
    <Link href={`/dives/${d.id}`} className="card latest-dive">
      <span className="eyebrow quiet">{t("dash.latestDive", { seq: d.seq })}</span>
      <h2>{d.site || <span className="muted">{t("diveList.noSite")}</span>}</h2>
      <span className="secondary figures">
        {[formatDate(d.start, true, lang), show("depth", d.maxDepthM), formatNumber(d.durationMin, 0, "min", lang), gasesText(d.gases, t) || null].filter(Boolean).join(" · ")}
      </span>
      {d.sparkline.length > 1 && <Sparkline depths={d.sparkline} width={320} height={56} />}
      <div className="foot">
        <span className="row" style={{ gap: "var(--space-2)" }}>
          <StatusBadge severity={d.worstSeverity} />
          {!d.hasReview && <span className="badge">{t("diveList.noDebrief")}</span>}
        </span>
        {d.score !== null && (
          <span className="score" aria-label={t("diveList.score", { score: d.score })}>
            {d.score}
            <small>{t("dash.scoreLabel")}</small>
          </span>
        )}
      </div>
    </Link>
  );
}
