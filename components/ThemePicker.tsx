"use client";

import { useT } from "@/lib/i18n/useLang";
import { THEMES } from "@/lib/theme";
import { setTheme, useTheme } from "./useTheme";

/** The system's light or dark, or always one of them. Shared by the web app and the phone app. */
export function ThemePicker({ phone = false }: { phone?: boolean }) {
  const theme = useTheme();
  const t = useT();
  return (
    <div className="card stack" id="look">
      <h2>{t("theme.title")}</h2>
      <div className="segmented" role="radiogroup" aria-label={t("theme.title")} style={{ alignSelf: "start" }}>
        {THEMES.map((x) => (
          <button key={x} type="button" role="radio" aria-checked={theme === x} onClick={() => setTheme(x)}>
            {t(`theme.${x}`)}
          </button>
        ))}
      </div>
      <p className="muted" style={{ margin: 0 }}>
        {t(phone ? "theme.notePhone" : "theme.note")}
      </p>
    </div>
  );
}
