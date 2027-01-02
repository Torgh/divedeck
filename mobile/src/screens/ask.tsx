import { AskClaude } from "@/components/AskClaude";
import { EmptyState } from "@/components/EmptyState";
import { logText } from "@/lib/claudeText";
import { formatDate } from "@/lib/format";
import { useLang, useT } from "@/lib/i18n/useLang";
import { type DiveRecord, effectiveDive } from "@/lib/record";
import { logView } from "@/lib/views";

/** So many of the latest dives are offered to ask about. */
const LATEST = 3;

/** A question about the whole log for the Claude app, and the latest dives to ask about one by one. */
export function AskScreen({ dives }: { dives: DiveRecord[] }) {
  const t = useT();
  const lang = useLang();
  const latest = dives.map((record, i) => ({ record, seq: i + 1 })).slice(-LATEST).reverse();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.companion")}</h1>
      </div>
      {!dives.length ? (
        <EmptyState title={t("phone.noDivesTitle")} action={<a className="button primary" href="#/dives/new">{t("manual.title")}</a>}>
          {t("ask.noDives")}
        </EmptyState>
      ) : (
        <>
          <section className="card stack" aria-labelledby="ask-log-h">
            <h2 id="ask-log-h">{t("ask.aboutLog")}</h2>
            <AskClaude
              open
              title={t("nav.log")}
              about={(o) => logText(logView(dives, lang), o)}
              defaultQuestion={t("ask.log")}
              questions={[t("ask.ideaGas"), t("ask.ideaAscent"), t("ask.ideaNext")]}
            />
          </section>
          <section className="card stack" aria-labelledby="ask-dive-h">
            <h2 id="ask-dive-h">{t("ask.aboutDive")}</h2>
            <p className="secondary">{t("ask.aboutDiveHelp")}</p>
            <ul className="row-list">
              {latest.map(({ record, seq }) => {
                const site = record.details.site || effectiveDive(record).site;
                return (
                  <li key={record.id}>
                    <a href={`#/dives/${encodeURIComponent(record.id)}#debrief`}>
                      #{seq}
                      {site ? ` · ${site}` : ""}
                    </a>
                    <span className="muted">{formatDate(record.dive.start, false, lang)}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
