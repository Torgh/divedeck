"use client";

import { useEffect } from "react";
import { useT } from "@/lib/i18n/useLang";

/** A page that broke while drawing: said in the app's language, with a way to try again. */
export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useT();
  useEffect(() => console.error(error), [error]);
  return (
    <section className="card empty-state" role="alert">
      <h1>{t("errors.crash")}</h1>
      <div className="row actions">
        <button type="button" className="button primary" onClick={() => retry()}>
          {t("errors.retry")}
        </button>
      </div>
    </section>
  );
}
