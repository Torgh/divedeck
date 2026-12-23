"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { TripForm } from "@/components/TripForm";
import { useT } from "@/lib/i18n/useLang";

/** A trip added by hand, for a diver who doesn't plan in TripDeck. */
export default function NewTrip() {
  const t = useT();
  const router = useRouter();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div>
        <Link className="back" href="/trips">
          ‹ {t("nav.trips")}
        </Link>
        <h1>{t("tripForm.title")}</h1>
        <p className="secondary">{t("tripForm.help")}</p>
      </div>
      <TripForm onSaved={(id) => router.replace(`/trips/${id}`)} onCancel={() => router.push("/trips")} />
    </div>
  );
}
