"use client";

import { LANG_NAME, LANGS } from "@/lib/i18n";
import { setLang, useLang, useT } from "@/lib/i18n/useLang";

/**
 * English, Polish or Spanish, saved in this browser (or phone). Shared by the web app and the phone
 * app: `phone` says "on this phone" instead of "in this browser"; `compact` is one line, no card.
 */
export function LanguagePicker({ phone = false, compact = false }: { phone?: boolean; compact?: boolean }) {
  const lang = useLang();
  const t = useT();
  const choice = (
    <div className="segmented" role="radiogroup" aria-label={t("language.title")} style={{ alignSelf: "start" }}>
      {LANGS.map((l) => (
        <button key={l} type="button" role="radio" aria-checked={lang === l} lang={l} onClick={() => setLang(l)}>
          {LANG_NAME[l]}
        </button>
      ))}
    </div>
  );
  if (compact)
    return (
      <div className="lang-compact">
        <span className="secondary">{t("language.title")}</span>
        {choice}
      </div>
    );
  return (
    <div className="card stack" id="language">
      <h2>{t("language.title")}</h2>
      {choice}
      <p className="muted" style={{ margin: 0 }}>
        {t(phone ? "language.notePhone" : "language.note")}
      </p>
    </div>
  );
}
