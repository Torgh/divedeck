import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { textChunks } from "@/lib/textChunks";

/**
 * Text files of any size in the app's storage. Everything given to a plugin is copied several times on
 * the way to Android, so a log of a few hundred dives in one piece took more memory than an app gets:
 * it is written in pieces, and read as a web resource, past the plugins.
 */
const NEW = ".new";

export async function writeText(path: string, text: string, directory = Directory.Data): Promise<string> {
  // Into a new file first: one interrupted half-way never replaces the good one.
  const fresh = path + NEW;
  const at = { path: fresh, directory, encoding: Encoding.UTF8 };
  let first = true;
  for (const data of textChunks(text)) {
    if (first) await Filesystem.writeFile({ ...at, data });
    else await Filesystem.appendFile({ ...at, data });
    first = false;
  }
  await Filesystem.deleteFile({ path, directory }).catch(() => undefined);
  await Filesystem.rename({ from: fresh, to: path, directory, toDirectory: directory });
  return (await Filesystem.getUri({ path, directory })).uri;
}

async function readOne(path: string): Promise<string> {
  if (Capacitor.isNativePlatform()) {
    const { uri } = await Filesystem.getUri({ path, directory: Directory.Data });
    await Filesystem.stat({ path, directory: Directory.Data }); // throws when there is none
    const res = await fetch(Capacitor.convertFileSrc(uri), { cache: "no-store" });
    if (!res.ok) throw new Error(`Can't read ${path} (${res.status}).`);
    return res.text();
  }
  const { data } = await Filesystem.readFile({ path, directory: Directory.Data, encoding: Encoding.UTF8 });
  return typeof data === "string" ? data : data.text();
}

/** The file's JSON; throws when there is none. */
export async function readJson(path: string): Promise<unknown> {
  try {
    return JSON.parse(await readOne(path));
  } catch (e) {
    // Closed between removing the old file and renaming the new one: the new one is whole.
    const there = await Filesystem.stat({ path, directory: Directory.Data }).then(() => true, () => false);
    if (there) throw e;
    return JSON.parse(await readOne(path + NEW));
  }
}

export async function removeFile(path: string): Promise<void> {
  for (const p of [path + NEW, path]) await Filesystem.deleteFile({ path: p, directory: Directory.Data }).catch(() => undefined);
}
