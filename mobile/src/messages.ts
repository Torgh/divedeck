import type { Lang, Messages } from "@/lib/i18n";
import { en } from "@/lib/i18n/en";

/**
 * lib/i18n/messages.ts for the phone app (swapped in vite.config.mts): the texts are a third of what
 * the app would start on, so it starts with English, for a text missing elsewhere, and the language in use.
 */
export const MESSAGES: Partial<Record<Lang, Messages>> = { en };

const FILES: Partial<Record<Lang, () => Promise<Messages>>> = {
  pl: () => import("@/lib/i18n/pl").then((m) => m.pl),
  es: () => import("@/lib/i18n/es").then((m) => m.es),
};

export async function loadLang(lang: Lang): Promise<void> {
  MESSAGES[lang] ??= await FILES[lang]?.();
}
