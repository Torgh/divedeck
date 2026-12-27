"use client";

import { useEffect, useState } from "react";
import type { CsvSkipped } from "@/lib/csvLog";
import type { CsvPreview } from "@/lib/diveFile";
import { errorText } from "@/lib/errorText";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { useUnits } from "./Units";
import { api } from "./useLive";

/** Enough to see that the columns were read right; a long logbook isn't listed whole. */
const SHOWN = 50;

function problemText({ problems }: CsvSkipped, t: ReturnType<typeof useT>): string {
  return problems.map((p) => (p.value ? t(`csv.bad.${p.field}`, { value: p.value }) : t(`csv.missing.${p.field}`))).join(", ");
}

/**
 * A CSV log before it goes in: the dives as they were read, and every row that was left out with the
 * reason. `known`: the ids of the dives in the log; asked for when left out.
 */
export function CsvPreviewCard({ file, known, busy = false, onImport, onCancel }: { file: File; known?: string[]; busy?: boolean; onImport: () => void; onCancel: () => void }) {
  const t = useT();
  const lang = useLang();
  const { show } = useUnits();
  const [preview, setPreview] = useState<CsvPreview | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        // The readers come with an XML parser: only when a file is there to read.
        const [{ previewCsv }, data, ids] = await Promise.all([
          import("@/lib/diveFile"),
          file.arrayBuffer(),
          known ?? api<{ dives: { id: string }[] }>("/api/dives", "GET").then((log) => log.dives.map((d) => d.id)),
        ]);
        const read = previewCsv(new Uint8Array(data), ids);
        if (!gone) setPreview(read);
      } catch (err) {
        if (!gone) setFailure(errorText((err as Error).message, lang));
      }
    })();
    return () => {
      gone = true;
    };
    // The file is read once: the card is keyed by it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fresh = preview?.dives.filter((d) => !d.known).length ?? 0;
  const there = (preview?.dives.length ?? 0) - fresh;
  return (
    <section className="card stack" aria-labelledby="csv-h" aria-live="polite">
      <h2 id="csv-h" style={{ margin: 0, overflowWrap: "anywhere" }}>
        {t("csv.title", { file: file.name })}
      </h2>
      {failure && <div className="error" role="alert">{failure}</div>}
      {!preview && !failure && <p className="muted">{t("csv.reading")}</p>}
      {preview && (
        <>
          <p style={{ margin: 0 }}>
            <strong>{t("csv.toAdd", { n: fresh })}</strong>
            {there > 0 && <span className="muted"> · {t("csv.known", { n: there })}</span>}
            {preview.skipped.length > 0 && <span className="muted"> · {t("csv.leftOut", { n: preview.skipped.length })}</span>}
          </p>
          {preview.skipped.length > 0 && (
            <div className="notice stack" style={{ gap: "0.4rem" }}>
              <ul style={{ margin: 0, paddingLeft: "1.1rem" }}>
                {preview.skipped.slice(0, SHOWN).map((s) => (
                  <li key={s.line} style={{ overflowWrap: "anywhere" }}>
                    <strong>{t("csv.line", { line: s.line })}</strong>: {problemText(s, t)}
                  </li>
                ))}
              </ul>
              {preview.skipped.length > SHOWN && <span>{t("csv.more", { n: preview.skipped.length - SHOWN })}</span>}
              <span className="secondary">{t("csv.leftOutHelp")}</span>
            </div>
          )}
          {preview.dives.length > 0 && (
            <>
              <ul className="row-list">
                {preview.dives.slice(0, SHOWN).map(({ dive, known: old }) => (
                  <li key={dive.uddfId}>
                    <span>
                      <strong>{formatDate(dive.start, true, lang)}</strong>
                      <span className="muted">
                        {" · "}
                        {[dive.site, show("depth", dive.maxDepthM), `${Math.round(dive.durationS / 60)} min`].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    {old && <span className="badge">{t("csv.state")}</span>}
                  </li>
                ))}
              </ul>
              {preview.dives.length > SHOWN && <span className="muted">{t("csv.more", { n: preview.dives.length - SHOWN })}</span>}
              <p className="muted" style={{ margin: 0 }}>
                {t("csv.dayFirst")}
              </p>
            </>
          )}
        </>
      )}
      <div className="row">
        {fresh > 0 && (
          <button type="button" className="button primary" disabled={busy} onClick={onImport}>
            {t("csv.import", { n: fresh })}
          </button>
        )}
        <button type="button" className="button" onClick={onCancel}>
          {t("common.cancel")}
        </button>
      </div>
    </section>
  );
}
