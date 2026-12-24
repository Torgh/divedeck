"use client";

import Link from "next/link";
import { useT } from "@/lib/i18n/useLang";

/** A page whose dive, trip or address isn't there: what happened, and the way on. */
export function LoadFailed({ error, back }: { error: string; back: "/" | "/dives" | "/trips" }) {
  const t = useT();
  return (
    <section className="card empty-state" role="alert">
      <h1>{error}</h1>
      <div className="row actions">
        <Link className="button primary" href={back}>
          {t(back === "/dives" ? "errors.toLog" : back === "/trips" ? "errors.toTrips" : "errors.toDashboard")}
        </Link>
      </div>
    </section>
  );
}
