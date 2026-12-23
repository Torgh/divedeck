/** Light or dark, chosen in Settings, or the system's own; the colours are in app/globals.css. */
export const THEMES = ["system", "light", "dark"] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_KEY = "divedeck-theme";

export function parseTheme(value: string | null): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

/**
 * Sets the kept theme on <html> before the first paint, so a page never flashes in the other one.
 * In app/layout.tsx, and word for word in mobile/index.html (lib/theme.test.ts compares them).
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${THEME_KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;
