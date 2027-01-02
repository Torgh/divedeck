import { Capacitor, type PluginListenerHandle, registerPlugin } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { writeText } from "./files";
import { shareFile } from "./share";

/** The phone's own abilities the pages use (PhoneToolsPlugin.java): printing, saving a file, and files from other apps. */
interface SharedFile {
  name: string;
  path?: string;
  failed?: boolean;
}
interface PhoneTools {
  print(options: { name: string }): Promise<void>;
  save(options: { name: string }): Promise<{ saved: boolean }>;
  addListener(event: "file", listener: (file: SharedFile) => void): Promise<PluginListenerHandle>;
}
const Tools = registerPlugin<PhoneTools>("PhoneTools");

/** Android's print window, where the screen is also saved as a PDF; in a desktop browser its own. */
export async function printPage(name: string): Promise<void> {
  if (Capacitor.isNativePlatform()) await Tools.print({ name });
  else window.print();
}

/**
 * Saves a file where the diver says, with Android's own "save as" window (the phone's memory, a card, a
 * cloud's folder); false when they closed it. Elsewhere it is shared or downloaded.
 */
export async function saveFile(name: string, text: string): Promise<boolean> {
  if (Capacitor.getPlatform() !== "android") {
    await shareFile(name, text);
    return true;
  }
  await writeText(name, text, Directory.Cache);
  try {
    return (await Tools.save({ name })).saved;
  } finally {
    await Filesystem.deleteFile({ path: name, directory: Directory.Cache }).catch(() => undefined);
  }
}

/** A file opened with DiveDeck or shared to it from another app (null: it couldn't be read); answers how to stop. */
export function onSharedFile(take: (file: File | null) => void): () => void {
  if (!Capacitor.isNativePlatform()) return () => undefined;
  const listening = Tools.addListener("file", ({ name, path, failed }) => {
    if (failed || !path) return take(null);
    void fetch(Capacitor.convertFileSrc(path), { cache: "no-store" })
      .then(async (res) => take(res.ok ? new File([await res.blob()], name) : null))
      .catch(() => take(null));
  });
  return () => void listening.then((l) => l.remove());
}
