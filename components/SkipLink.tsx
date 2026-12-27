"use client";

import { useT } from "@/lib/i18n/useLang";

/** The place on every page where its content starts; `tabIndex={-1}` there lets it take the focus. */
export const MAIN_ID = "main";

/**
 * The first thing the Tab key reaches, unseen until then: past the menu, to the page's content. It
 * moves the focus itself, as a new hash would open another tab here and another screen on the phone.
 */
export function SkipLink() {
  const t = useT();
  return (
    <a
      className="skip-link"
      href={`#${MAIN_ID}`}
      onClick={(e) => {
        e.preventDefault();
        document.getElementById(MAIN_ID)?.focus();
      }}
    >
      {t("nav.skip")}
    </a>
  );
}
