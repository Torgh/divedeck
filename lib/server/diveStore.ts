import { parseDiveFile } from "../diveFile";
import { shiftStart } from "../clockCheck";
import { type Dive, fingerprint } from "../dive";
import { applyDetailsPatch, BIN_DAYS, chronological, HISTORY_KEEP, type DiveDetails, effectiveDive, type DetailsPatch, type DiveRecord, newRecord, RECORD_FORMAT, recordFileName, type Review } from "../record";
import { sha256Bytes } from "../sha256";
import { PARSER_VERSION } from "../uddf";
import { activeBackend, type Backend, type StoredFile } from "./backends";
import { withLock } from "./files";

export interface ImportResult {
  fileName: string;
  added: string[];
  duplicates: string[];
}

export class DiveNotFoundError extends Error {}

export { BIN_DAYS, HISTORY_KEEP };
const BINNED = "divedeck/deleted-dive";

/** A deleted dive in the bin, as it was when deleted. */
export interface BinnedDive {
  format: typeof BINNED;
  deletedAt: string;
  record: DiveRecord;
}

const binName = (id: string) => `${id}.dive.json`;

const VERSION = "divedeck/dive-version";

/** What was filled in on a dive (details and debrief) before a change replaced it. */
export interface DiveVersion {
  format: typeof VERSION;
  /** When this version was saved, and when a change replaced it. */
  savedAt: string;
  replacedAt: string;
  details: DiveDetails;
  review: Review | null;
}

const versionPrefix = (id: string) => `${id}.`;
const versionName = (id: string, at: string) => `${id}.${at.replace(/[-:.]/g, "")}.json`;
const sameFilledIn = (a: { details: DiveDetails; review: Review | null }, b: { details: DiveDetails; review: Review | null }) =>
  JSON.stringify(a.details) === JSON.stringify(b.details) && JSON.stringify(a.review) === JSON.stringify(b.review);

/** What the bin shows of a deleted dive: enough to recognise it, and until when it can come back. */
export function binRow({ record, deletedAt }: BinnedDive) {
  const dive = effectiveDive(record);
  return {
    id: record.id,
    start: dive.start,
    site: dive.site,
    maxDepthM: dive.maxDepthM,
    durationMin: Math.round(dive.durationS / 60),
    deletedAt,
    restoreUntil: new Date(Date.parse(deletedAt) + BIN_DAYS * 86_400_000).toISOString(),
  };
}

const now = () => new Date().toISOString();
/** Now, but always after `before`: an earlier version is named by the time it was replaced, and two saves can share a millisecond. */
const nowAfter = (before: string) => {
  const last = Date.parse(before);
  return new Date(Number.isNaN(last) ? Date.now() : Math.max(Date.now(), last + 1)).toISOString();
};
const originalName = (hash: string) => `${hash}.uddf`;

/**
 * Parsed dive files, read again only when a file changes (the browser polls the log every few seconds).
 * A dive read by an older parser is kept here parsed again from its original file.
 */
const parsed = new Map<string, { version: string; record: DiveRecord | null }>();

/**
 * Dives parsed again by a newer parser are saved one at a time in the background, not by the read that
 * found them: a read never writes, and a new parser doesn't upload the whole log to Drive at once.
 */
let upgrades: Promise<void> = Promise.resolve();
const queued = new Set<string>();

/** Resolves once the dives queued for saving after a parser upgrade are saved. */
export function settleUpgrades(): Promise<void> {
  return upgrades;
}

/** A record for a caller to change, sharing the profile: by far the largest part, and never changed in place. */
const handOut = (r: DiveRecord): DiveRecord => ({ ...r, source: { ...r.source }, details: structuredClone(r.details), review: r.review && { ...r.review } });

/** The newest record of each dive: a file can exist twice (a rename in progress, a OneDrive conflict copy). */
function newestPerDive(records: DiveRecord[]): DiveRecord[] {
  const newest = new Map<string, DiveRecord>();
  for (const r of records) {
    const seen = newest.get(r.id);
    if (!seen || r.updatedAt > seen.updatedAt) newest.set(r.id, r);
  }
  return [...newest.values()];
}

/**
 * The dive log: one `*.dive.json` file per dive and the original UDDF files, wherever the diver keeps
 * them (this PC, OneDrive, Google Drive). Shared by the MCP server and the web app.
 */
export class DiveStore {
  constructor(readonly backend: Backend = activeBackend()) {}

  private key(name: string) {
    return `${this.backend.kind}|${this.backend.location}|${name}`;
  }

  /** The file's record, shared with the cache: callers that hand it out or change it clone it first. */
  private async readFile(file: StoredFile): Promise<DiveRecord | null> {
    const key = this.key(file.name);
    const cached = parsed.get(key);
    if (cached && cached.version === file.version) return cached.record;
    let record: DiveRecord | null = null;
    try {
      const held = this.backend.dive?.(file.name);
      const data = held ? undefined : await this.backend.read("dives", file.name);
      const json = held ? { ...held } : data && JSON.parse(new TextDecoder().decode(data));
      record = json?.format === RECORD_FORMAT ? (json as DiveRecord) : null;
    } catch {
      record = null; // not a dive file, or half-written by another program
    }
    if (record && (await this.reparse(record))) this.queueUpgrade(record.id);
    parsed.set(key, { version: file.version, record });
    return record;
  }

  /** Saves a dive parsed again by a newer parser, after the ones queued before it. */
  private queueUpgrade(id: string) {
    const key = this.key(id);
    if (queued.has(key)) return;
    queued.add(key);
    upgrades = upgrades.then(async () => {
      queued.delete(key);
      await this.update(id, () => {}).catch(() => undefined); // tried again at the next read
    });
  }

  private async records(): Promise<{ file: StoredFile; record: DiveRecord }[]> {
    const files = (await this.backend.list("dives")).filter((f) => f.name.endsWith(".dive.json"));
    this.forgetGone(files);
    const out = await Promise.all(files.map(async (file) => ({ file, record: await this.readFile(file) })));
    return out.filter((e): e is { file: StoredFile; record: DiveRecord } => e.record !== null);
  }

  /** Drops cached files of this log that are gone (renamed after a site change, or removed). */
  private forgetGone(files: StoredFile[]) {
    const prefix = this.key("");
    const present = new Set(files.map((f) => this.key(f.name)));
    for (const key of parsed.keys()) if (key.startsWith(prefix) && !present.has(key)) parsed.delete(key);
  }

  /** Every dive, oldest first; what the computer recorded (`dive`) is shared, not to be changed. Dives read by an older parser come parsed again from their original file. */
  async list(): Promise<DiveRecord[]> {
    return chronological(newestPerDive((await this.records()).map((e) => e.record)).map(handOut));
  }

  async get(id: string): Promise<DiveRecord | undefined> {
    const record = await this.read(id);
    return record && structuredClone(record);
  }

  /** The stored record, newest copy. */
  private async read(id: string): Promise<DiveRecord | undefined> {
    return newestPerDive((await this.records()).filter((e) => e.record.id === id).map((e) => e.record))[0];
  }

  /**
   * Writes the record under its current name, then removes its other files: the old name after the
   * site changed, or a OneDrive conflict copy. The record was made from the newest copy (under the
   * dive's lock), so nothing newer is lost.
   */
  private async write(record: DiveRecord): Promise<void> {
    const name = recordFileName(record);
    const others = (await this.records()).filter((e) => e.record.id === record.id && e.file.name !== name);
    await this.backend.write("dives", name, JSON.stringify(record, null, 1) + "\n");
    // A name that differs only in case is the same file on Windows and macOS: the write went into it,
    // so removing it would remove the dive. It is another file only when both names are listed.
    const caseOnly = others.some((e) => e.file.name.toLowerCase() === name.toLowerCase());
    const listed = caseOnly ? new Set((await this.backend.list("dives")).map((f) => f.name)) : null;
    for (const e of others) {
      if (listed && e.file.name.toLowerCase() === name.toLowerCase() && !(listed.has(name) && listed.has(e.file.name))) continue;
      await this.backend.remove("dives", e.file.name);
    }
  }

  /**
   * Changes a stored dive under its lock, so a concurrent save from another process isn't lost. A dive
   * read by an older parser is parsed again from its original file first.
   */
  async update(id: string, change: (record: DiveRecord) => void): Promise<DiveRecord> {
    return withLock(id, async () => {
      const stored = await this.read(id);
      if (!stored) throw new DiveNotFoundError(`No dive with id ${id}.`);
      const record = structuredClone(stored);
      change(record);
      record.updatedAt = nowAfter(stored.updatedAt);
      // What was filled in before is kept, so a wrong edit or a replaced debrief can be undone.
      if (!sameFilledIn(stored, record)) await this.keepVersion(stored, record.updatedAt);
      await this.write(record);
      return record;
    });
  }

  private async keepVersion(stored: DiveRecord, replacedAt: string): Promise<void> {
    const version: DiveVersion = { format: VERSION, savedAt: stored.updatedAt, replacedAt, details: stored.details, review: stored.review };
    await this.backend.write("history", versionName(stored.id, replacedAt), JSON.stringify(version, null, 1) + "\n");
    const mine = (await this.backend.list("history")).map((f) => f.name).filter((n) => n.startsWith(versionPrefix(stored.id))).sort();
    for (const name of mine.slice(0, Math.max(0, mine.length - HISTORY_KEEP))) await this.backend.remove("history", name);
  }

  /** The earlier versions of what was filled in on a dive, newest first. */
  async versions(id: string): Promise<DiveVersion[]> {
    const names = (await this.backend.list("history")).map((f) => f.name).filter((n) => n.startsWith(versionPrefix(id)));
    const out: DiveVersion[] = [];
    for (const name of names) {
      try {
        const data = await this.backend.read("history", name);
        const json = data && (JSON.parse(new TextDecoder().decode(data)) as DiveVersion);
        if (json?.format === VERSION) out.push(json);
      } catch {
        // a broken copy: skipped
      }
    }
    return out.sort((a, b) => b.replacedAt.localeCompare(a.replacedAt));
  }

  /** Brings back an earlier version's details and debrief; the current ones become a version in turn. */
  async restoreVersion(id: string, replacedAt: string): Promise<DiveRecord> {
    const version = (await this.versions(id)).find((v) => v.replacedAt === replacedAt);
    if (!version) throw new DiveNotFoundError(`No earlier version of dive ${id} from ${replacedAt}.`);
    return this.update(id, (record) => {
      record.details = structuredClone(version.details);
      record.review = structuredClone(version.review);
    });
  }

  /** Fills in or changes details; `null` or an empty string removes one. */
  updateDetails(id: string, patch: DetailsPatch): Promise<DiveRecord> {
    return this.update(id, (record) => {
      record.details = applyDetailsPatch(record.details, patch);
    });
  }

  saveReview(id: string, markdown: string): Promise<DiveRecord> {
    const review: Review = { markdown, savedAt: now() };
    return this.update(id, (record) => {
      record.review = review;
    });
  }

  private async hasOriginal(hash: string): Promise<boolean> {
    return (await this.backend.list("originals")).some((f) => f.name === originalName(hash));
  }

  /**
   * Stores the original file and every dive in it that isn't in the log yet. A dive in the bin comes
   * back as it was, unless `keepDeleted`: the phone's file brings back what it holds until the phone
   * gets a newer export, and a dive deleted on the PC must not return that way.
   */
  async importFile(fileName: string, data: Uint8Array, options: { legacyIds?: Map<string, number>; keepDeleted?: boolean; fillIn?: (dive: Dive) => DiveDetails } = {}): Promise<ImportResult> {
    const dives = parseDiveFile(data, fileName); // throws UddfParseError on bad input
    const hash = sha256Bytes(data);
    const result: ImportResult = { fileName, added: [], duplicates: [] };
    // The original goes first, so no dive is ever stored without the file it can be parsed again from.
    const hadOriginal = await this.hasOriginal(hash);
    // The bin is listed once per file, not once per dive (on Drive each look is a request).
    const binned = new Set((await this.backend.list("bin")).map((f) => f.name));
    if (!hadOriginal) await this.backend.write("originals", originalName(hash), data);
    for (const dive of dives) {
      const id = fingerprint(dive);
      const added = await withLock(id, async () => {
        if (await this.read(id)) return false;
        // Imported again after it was deleted: back as it was, with what was filled in.
        const deleted = binned.has(binName(id)) ? await this.readBinned(binName(id)) : undefined;
        if (deleted && options.keepDeleted) return false;
        if (deleted) {
          await this.write(deleted.record);
          await this.backend.remove("bin", binName(id));
          return true;
        }
        const record = newRecord(id, dive, fileName, hash, now());
        if (options.fillIn) record.details = options.fillIn(dive);
        const legacyId = options.legacyIds?.get(id);
        if (legacyId !== undefined) record.legacyId = legacyId;
        await this.write(record);
        return true;
      });
      (added ? result.added : result.duplicates).push(id);
    }
    // Nothing new in this file: don't keep a redundant copy.
    if (!result.added.length && !hadOriginal) await this.backend.remove("originals", originalName(hash));
    return result;
  }

  /** The original UDDF file a dive came from. */
  original(record: DiveRecord): Promise<Uint8Array | undefined> {
    return this.backend.read("originals", originalName(record.source.sha256));
  }

  /**
   * Parses the dive again from its original file when a newer parser is installed, keeping details and
   * review. True when it did; an outdated dive whose original is gone or unreadable stays as it was.
   */
  private async reparse(record: DiveRecord): Promise<boolean> {
    if (record.parserVersion >= PARSER_VERSION) return false;
    let dive: Dive | undefined;
    try {
      const data = await this.original(record);
      dive = data && parseDiveFile(data, record.source.fileName).find((d) => fingerprint(d) === record.id);
    } catch {
      dive = undefined; // keep what was parsed before
    }
    if (!dive) return false;
    // A clock correction lives on in the details; the file still has the computer's time.
    if (record.details.clockShiftMin && dive.start) dive.start = shiftStart(dive.start, record.details.clockShiftMin);
    record.dive = dive;
    record.parserVersion = PARSER_VERSION;
    return true;
  }

  /**
   * Deletes a dive: its file moves to the bin, where it can be restored for BIN_DAYS. The original
   * UDDF file stays while the bin or another dive needs it.
   */
  async remove(id: string): Promise<BinnedDive> {
    return withLock(id, async () => {
      const files = (await this.records()).filter((e) => e.record.id === id);
      const record = newestPerDive(files.map((e) => e.record))[0];
      if (!record) throw new DiveNotFoundError(`No dive with id ${id}.`);
      const binned: BinnedDive = { format: BINNED, deletedAt: now(), record };
      await this.backend.write("bin", binName(id), JSON.stringify(binned, null, 1) + "\n");
      for (const e of files) await this.backend.remove("dives", e.file.name);
      return binned;
    });
  }

  /** The deleted dives that can still be restored, newest first. Older ones are removed for good. */
  async bin(): Promise<BinnedDive[]> {
    const out: BinnedDive[] = [];
    const expired: BinnedDive[] = [];
    const cutoff = new Date(Date.now() - BIN_DAYS * 86_400_000).toISOString();
    for (const file of await this.backend.list("bin")) {
      if (!file.name.endsWith(".dive.json")) continue;
      const entry = await this.readBinned(file.name);
      if (!entry) continue;
      (entry.deletedAt < cutoff ? expired : out).push(entry);
    }
    for (const entry of expired) await this.purge(entry.record.id);
    return out.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  }

  private async readBinned(name: string): Promise<BinnedDive | undefined> {
    try {
      const data = await this.backend.read("bin", name);
      const json = data && (JSON.parse(new TextDecoder().decode(data)) as BinnedDive);
      return json?.format === BINNED && json.record?.format === RECORD_FORMAT ? json : undefined;
    } catch {
      return undefined;
    }
  }

  /** Puts a deleted dive back in the log, as it was. */
  async restore(id: string): Promise<DiveRecord> {
    return withLock(id, async () => {
      const entry = await this.readBinned(binName(id));
      if (!entry) throw new DiveNotFoundError(`No deleted dive with id ${id}.`);
      if (!(await this.read(id))) await this.write(entry.record);
      await this.backend.remove("bin", binName(id));
      return entry.record;
    });
  }

  /** Removes a deleted dive for good, and its original file when nothing else needs it. */
  async purge(id: string): Promise<void> {
    await withLock(id, async () => {
      const entry = await this.readBinned(binName(id));
      await this.backend.remove("bin", binName(id));
      if (!entry) return;
      const hash = entry.record.source.sha256;
      const live = (await this.records()).some((e) => e.record.source.sha256 === hash);
      const binned = await Promise.all((await this.backend.list("bin")).map((f) => this.readBinned(f.name)));
      if (!live && !binned.some((b) => b?.record.source.sha256 === hash)) await this.backend.remove("originals", originalName(hash));
      for (const f of await this.backend.list("history")) if (f.name.startsWith(versionPrefix(id))) await this.backend.remove("history", f.name);
    });
  }

  /** Adds a dive logged by hand (manualDive.ts). */
  async addManual(record: DiveRecord): Promise<DiveRecord> {
    return withLock(record.id, async () => {
      if (await this.read(record.id)) throw new Error(`A dive with id ${record.id} is already in the log.`);
      await this.write(record);
      return record;
    });
  }

  /** Copies a record as it is (another store's copy), without changing it. */
  async put(record: DiveRecord): Promise<void> {
    await withLock(record.id, () => this.write(record));
  }

  /** Copies an original file as it is. */
  async putOriginal(hash: string, data: Uint8Array): Promise<void> {
    if (!(await this.hasOriginal(hash))) await this.backend.write("originals", originalName(hash), data);
  }
}

/**
 * Copies the log to another place: every dive it doesn't have yet or has in an older version, with its
 * original file. Nothing is removed from where it came from.
 */
export async function copyLog(from: DiveStore, to: DiveStore): Promise<{ dives: number }> {
  const theirs = new Map((await to.list()).map((r) => [r.id, r.updatedAt]));
  let dives = 0;
  for (const record of await from.list()) {
    const seen = theirs.get(record.id);
    if (seen && seen >= record.updatedAt) continue;
    const original = await from.original(record);
    if (original) await to.putOriginal(record.source.sha256, original);
    await to.put(record);
    dives++;
  }
  return { dives };
}
