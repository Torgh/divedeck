import type { Backend } from "../../../lib/server/backends";
import { phoneBackend } from "../log";

/**
 * lib/server/backends.ts for the phone app (swapped in vite.config.mts): the stores work on the log in
 * the phone's memory (lib/phoneLog.ts) instead of folders on a PC.
 */
export type { Area, Backend, StorageKind, StoredFile } from "../../../lib/server/backends";

export const activeBackend = (): Backend => phoneBackend();
