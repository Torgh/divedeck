import { en } from "./en";
import type { Lang, Messages } from "./index";
import { es } from "./es";
import { pl } from "./pl";

/** Every language's texts. The phone app has its own (mobile/src/messages.ts), which reads only the one in use. */
export const MESSAGES: Partial<Record<Lang, Messages>> = { en, pl, es };

/** Gets a language's texts; here they are all in already. */
export const loadLang: (lang: Lang) => Promise<void> = async () => undefined;
