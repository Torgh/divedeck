"use client";

import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { Icon } from "@/components/Icons";
import { LoadFailed } from "@/components/LoadFailed";
import { useUnits } from "@/components/Units";
import { useLive } from "@/components/useLive";
import { isToCheck } from "@/lib/cardCheck";
import { useT } from "@/lib/i18n/useLang";
import { gasText } from "@/lib/gasText";
import { diveGoal } from "@/lib/today";
import { diveDayAhead, type TripRow, type TripView } from "@/lib/tripViews";
import type { LogView } from "@/lib/views";

type Ready = { version: string; gear: { leadKg: number | null; usualLeadKg: number | null } };

function Figure({ label, value, note, tone }: { label: string; value: string; note?: string | null; tone?: "warn" }) {
  return (
    <div className={`today-figure ${tone ?? ""}`}>
      <span className="label">{label}</span>
      <strong className="figures">{value}</strong>
      {note && <span className="note">{note}</span>}
    </div>
  );
}

/** The dives of today (or tomorrow), one at a time and large: to read in the sun with wet hands. */
function Dives({ trip }: { trip: TripView }) {
  const t = useT();
  const { show } = useUnits();
  const [at, setAt] = useState(0);
  const { data: ready } = useLive<Ready>(`/api/trips/${trip.id}/ready`);
  const { data: log } = useLive<LogView & { version: string }>("/api/dives");
  const ahead = diveDayAhead(trip.dives, new Date());
  if (!ahead) return <NoDives />;
  const card = ahead.cards[Math.min(at, ahead.cards.length - 1)];
  const { gasPlan: g } = card.facts;
  const lead = ready ? (ready.gear.leadKg ?? ready.gear.usualLeadKg) : null;
  const goal = log ? diveGoal(log) : null;
  const deepForGas = g.modM !== null && card.maxDepthM !== undefined && card.maxDepthM > g.modM;
  const short = g.rockBottomBar !== null && g.startBar !== null && g.rockBottomBar >= g.startBar;
  return (
    <article className="today-screen stack">
      <header>
        <span className="eyebrow coming">
          {[t(ahead.when === "today" ? "today.title" : "today.tomorrow"), card.startTime].filter(Boolean).join(" · ")}
        </span>
        <h1>{card.site || card.title}</h1>
        {card.center && <span className="secondary">{card.center}</span>}
      </header>
      {ahead.cards.length > 1 && (
        <div className="row" role="group" aria-label={t("today.which")}>
          {ahead.cards.map((c, i) => (
            <button key={c.itemId} type="button" className={`button ${c === card ? "primary" : ""}`} aria-pressed={c === card} onClick={() => setAt(i)}>
              {c.startTime ?? i + 1}
            </button>
          ))}
        </div>
      )}
      {isToCheck(card.state) && (
        <Link className="notice warning" href={`/trips/${trip.id}#card-${card.itemId}`}>
          {Icon.alert} {card.state === "changed" ? t("prep.ui.state.changed") : (card.verdict?.summary || card.check.reasons[0] || t("today.check"))}
        </Link>
      )}
      <div className="today-figures">
        <Figure label={t("today.depth")} value={card.maxDepthM !== undefined ? show("depth", card.maxDepthM, 0) : "–"} />
        <Figure label={t("details.gas")} value={card.gas ? gasText(card.gas, t) : "–"} note={g.modM !== null ? `MOD ${show("depth", g.modM, 0)}` : null} tone={deepForGas ? "warn" : undefined} />
        <Figure
          label={t("today.turn")}
          value={g.thirdsTurnBar !== null && !short ? show("pressure", g.thirdsTurnBar, 0) : "–"}
          note={short ? t("today.notEnough") : g.tankL !== null && g.startBar !== null ? t("today.tank", { tank: g.tankL, start: show("pressure", g.startBar, 0) }) : t("prep.ui.noTank")}
          tone={short ? "warn" : undefined}
        />
        <Figure label={t("today.rockBottom")} value={g.rockBottomBar !== null ? show("pressure", g.rockBottomBar, 0) : "–"} />
        <Figure label={t("today.lead")} value={lead !== null ? show("weight", lead) : "–"} note={lead !== null ? t("today.leadCheck") : null} />
      </div>
      {goal && (
        <p className="today-goal">
          <strong>{t("today.goal")}</strong> {t(goal)}
        </p>
      )}
      <div className="row">
        <Link className="button emergency" href={`/trips/${trip.id}#emergency`}>
          {Icon.stop} {t("before.emergency")}
        </Link>
        <Link className="button" href="/plan">
          {t("today.plan")}
        </Link>
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {t("today.computer")}
      </p>
    </article>
  );
}

function NoDives() {
  const t = useT();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.today")}</h1>
      </div>
      <EmptyState
        title={t("today.none")}
        action={
          <>
            <Link className="button primary" href="/plan">
              {t("today.plan")}
            </Link>
            <Link className="button" href="/trips">
              {t("nav.trips")}
            </Link>
          </>
        }
      >
        {t("today.noneHelp")}
      </EmptyState>
    </div>
  );
}

function TripDay({ id }: { id: string }) {
  const { data, error } = useLive<TripView & { version: string }>(`/api/trips/${id}`);
  const t = useT();
  if (error && !data) return <LoadFailed error={error} back="/trips" />;
  return data ? <Dives trip={data} /> : <p className="muted">{t("trip.loading")}</p>;
}

export default function TodayPage() {
  const { data, error } = useLive<{ version: string; trips: TripRow[] }>("/api/trips");
  const t = useT();
  if (error && !data) return <LoadFailed error={error} back="/" />;
  if (!data) return <p className="muted">{t("trip.loading")}</p>;
  const trip = data.trips.find((x) => x.when === "now" || (x.when === "upcoming" && (x.daysUntil ?? 99) <= 1));
  return trip ? <TripDay id={trip.id} /> : <NoDives />;
}
