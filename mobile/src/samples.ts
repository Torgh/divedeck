import { phoneFile } from "@/lib/phoneDives";
import { isSample } from "@/lib/samples";
import { addPhoneFile, type PhoneView, startAlone } from "./log";

/** Puts the fictional sample dives in the log, as if their files were imported here. They come with the app, read when asked for. */
export async function loadSamples(): Promise<number> {
  const texts = await Promise.all([import("@/examples/spring-2026.uddf?raw"), import("@/examples/summer-2026.uddf?raw")]);
  await startAlone();
  let added = 0;
  for (const [i, { default: text }] of texts.entries()) {
    const bytes = new TextEncoder().encode(text.replace(/\r\n/g, "\n"));
    const { file, records } = phoneFile(["spring-2026.uddf", "summer-2026.uddf"][i], bytes, new Date().toISOString());
    await addPhoneFile(file);
    added += records.length;
  }
  return added;
}

/** The sample dives loaded on this phone; those that came with the PC's log are the PC's to remove. */
export const samplesHere = (log: PhoneView): number => log.content.dives.filter((d) => log.phoneOnly.has(d.id) && isSample(d)).length;
