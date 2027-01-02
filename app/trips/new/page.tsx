"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { TripForm } from "@/components/TripForm";
import { usePageTitle } from "@/components/LangAgent";
import { useT } from "@/lib/i18n/useLang";

/** A trip added by hand, for a diver who doesn't plan in TripDeck. */
export default function NewTrip() {
  const t = useT();
  const router = useRouter();
  usePageTitle(t("tripForm.title"));
  // What was typed is kept in this browser, which the server can't read.
  const here = useSyncExternalStore(() => () => undefined, () => true, () => false);
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div>
        <Link className="back" href="/trips">
          ‹ {t("nav.trips")}
        </Link>
        <h1>{t("tripForm.title")}</h1>
        <p className="secondary">{t("tripForm.help")}</p>
      </div>
      {here && <TripForm onSaved={(id) => router.replace(`/trips/${id}`)} onCancel={() => router.push("/trips")} />}
    </div>
  );
}
