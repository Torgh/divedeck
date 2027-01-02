import { AskClaude } from "@/components/AskClaude";
import { logText } from "@/lib/claudeText";
import { useLang, useT } from "@/lib/i18n/useLang";
import type { DiveRecord } from "@/lib/record";
import { logView } from "@/lib/views";

/** A question about the whole log for the Claude app; one about a dive is on the dive. */
export function AskScreen({ dives }: { dives: DiveRecord[] }) {
  const t = useT();
  const lang = useLang();
  return (
    <div className="stack" style={{ gap: "1.25rem" }}>
      <div className="page-head">
        <h1>{t("nav.companion")}</h1>
      </div>
      <section className="card stack">
        <AskClaude open title={t("nav.log")} about={(o) => logText(logView(dives, lang), o)} defaultQuestion={t("ask.log")} />
      </section>
    </div>
  );
}
