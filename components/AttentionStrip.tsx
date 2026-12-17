import { type AttentionItem, isWarning } from "@/lib/attention";
import { formatDate } from "@/lib/format";
import type { Key } from "@/lib/i18n";
import { useLang, useT } from "@/lib/i18n/useLang";

/** One line per thing needing attention, each a link to where it is sorted out; nothing when all is well. */
export function AttentionStrip({ items, href }: { items: AttentionItem[]; href: (item: AttentionItem) => string }) {
  const t = useT();
  const lang = useLang();
  if (!items.length) return null;
  const text = (i: AttentionItem): string => {
    switch (i.kind) {
      case "safety":
        return t("attention.safety", { n: i.seqs.length, of: i.of, dives: i.seqs.map((s) => `#${s}`).join(", ") });
      case "clock":
        return t("attention.clock", { n: i.dives });
      case "service":
        return t(i.late ? "attention.serviceLate" : "attention.serviceSoon", { name: i.name, date: formatDate(i.date, false, lang) });
      case "document":
        return t(i.late ? "attention.documentLate" : "attention.documentSoon", { name: i.name || t(`before.doc.${i.docKind}` as Key), date: formatDate(i.date, false, lang) });
      case "todos":
        return t("attention.todos", { n: i.dives });
      case "refresher":
        return t("attention.refresher", { months: i.months });
      case "drills":
        return t("attention.drills", { drills: i.drills.map((d) => t(`drills.${d}`)).join(", ") });
    }
  };
  return (
    <nav className="attention" aria-label={t("attention.title")}>
      <ul>
        {items.map((i, n) => (
          <li key={n} className={isWarning(i) ? "warn" : undefined}>
            <a href={href(i)}>{text(i)}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
