"use client";

import type { ReactNode } from "react";
import { appVersion, RELEASES_URL, REPO_URL } from "@/lib/appVersion";
import { useT } from "@/lib/i18n/useLang";

/** Which DiveDeck this is, for reporting a problem or comparing the phone with the PC. */
export function About({ children }: { children?: ReactNode }) {
  const t = useT();
  return (
    <section className="card stack" id="about" aria-labelledby="about-h">
      <h2 id="about-h" style={{ margin: 0 }}>
        {t("about.title")}
      </h2>
      <p style={{ margin: 0 }}>
        {t("about.version")} <strong className="selectable">{appVersion() || t("about.unknown")}</strong>
      </p>
      {children}
      <div className="row">
        <a href={RELEASES_URL} target="_blank" rel="noreferrer">
          {t("about.whatsNew")}
        </a>
        <a href={`${REPO_URL}/issues`} target="_blank" rel="noreferrer">
          {t("about.report")}
        </a>
      </div>
    </section>
  );
}
