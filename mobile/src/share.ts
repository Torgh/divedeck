import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share, type ShareOptions } from "@capacitor/share";

/**
 * Hands a file to Android's share sheet (Google Drive, Gmail, Nearby Share…). In a desktop browser
 * (bun run dev:mobile) it downloads instead. Closing the share sheet without choosing is no error.
 */
export async function shareFile(name: string, text: string, type = "application/json"): Promise<void> {
  if (Capacitor.getPlatform() === "web") {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    URL.revokeObjectURL(url);
    return;
  }
  const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
  await share({ title: name, files: [uri] });
}

async function share(what: ShareOptions): Promise<void> {
  try {
    await Share.share(what);
  } catch (e) {
    if (!/cancel/i.test((e as Error).message)) throw e;
  }
}

/** Hands a text to another app, e.g. a question to Claude. */
export const shareText = (text: string, title: string): Promise<void> => share({ title, text, dialogTitle: title });
