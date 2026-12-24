import { Capacitor, type PluginListenerHandle, registerPlugin } from "@capacitor/core";

/** The phone's own abilities the pages use (PhoneToolsPlugin.java): printing, and files from other apps. */
interface SharedFile {
  name: string;
  path?: string;
  failed?: boolean;
}
interface PhoneTools {
  print(options: { name: string }): Promise<void>;
  addListener(event: "file", listener: (file: SharedFile) => void): Promise<PluginListenerHandle>;
}
const Tools = registerPlugin<PhoneTools>("PhoneTools");

/** Android's print window, where the screen is also saved as a PDF; in a desktop browser its own. */
export async function printPage(name: string): Promise<void> {
  if (Capacitor.isNativePlatform()) await Tools.print({ name });
  else window.print();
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
