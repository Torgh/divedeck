import type { KitReminder } from "@/lib/kitReminders";
import { formatDate } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";

/** Gear to service and documents running out; shared by the web app and the phone. */
export function KitRemindersCard({ reminders, gearHref, documentsHref }: { reminders: KitReminder[]; gearHref: string; documentsHref: string }) {
  const t = useT();
  const lang = useLang();
  if (!reminders.length) return null;
  return (
    <section className="card stack" aria-labelledby="kit-due-h">
      <h2 id="kit-due-h">{t("kitDue.title")}</h2>
      <ul className="bin-list">
        {reminders.map((r) => (
          <li key={`${r.kind}${r.id}`}>
            <a href={r.kind === "service" ? gearHref : documentsHref}>{r.name || t(`before.doc.${r.docKind}` as Key)}</a>
            <span className={`badge ${r.late ? "warning" : ""}`}>
              {t(`kitDue.${r.kind}${r.late ? "Late" : "Soon"}`, { date: formatDate(r.date, false, lang) })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
