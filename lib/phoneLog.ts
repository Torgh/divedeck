/**
 * The log on the phone, as a place the stores (lib/server) can work on: they read and write the same
 * files as on the PC, kept here in memory. After each change it says what differs from the PC's copy
 * (phoneChanges.ts), which is all the phone has to keep and send.
 */

import { type Kit, readKit } from "./kit";
import { changeKey, changesSince, type LogContent, type PhoneChange, type SentCopy, withChanges } from "./phoneChanges";
import { chronological, type DiveRecord, recordFileName } from "./record";
import type { Area, Backend, StoredFile } from "./server/backends";
import { type TripPlan, tripFileName } from "./trip";

/** Files only the phone has: deleted dives and earlier versions, by "area/name". */
export type OwnFiles = Record<string, string>;
const OWN: Area[] = ["bin", "history"];

interface Entry {
  version: string;
  /** Left out until it is read: most dives are never changed, and with their profiles they are large. */
  text?: string;
  /** Of a dive or a trip: which one the file holds. */
  value?: DiveRecord | TripPlan;
}

const encode = (text: string) => new TextEncoder().encode(text);
let versions = 0;

export class PhoneLog implements Backend {
  readonly kind = "local" as const;
  readonly location = "phone";
  private files = new Map<string, Entry>();
  private removedAt: Record<string, string> = {};

  private kit!: Kit;
  private base!: LogContent;
  private sent!: SentCopy[];

  /** `onChange` runs after each write, before the store goes on, so a change is kept before the screen says it is saved. */
  constructor(
    own: OwnFiles,
    private readonly onChange: () => Promise<void>,
  ) {
    for (const [name, text] of Object.entries(own)) this.files.set(name, { version: `${++versions}`, text });
  }

  /**
   * Starts from another copy of the PC's log: `base` (with the dives imported here), `changes` made on
   * the phone since, and `sent`, the copies of what already went to the PC. In place, so a save under
   * way meanwhile still lands in the log.
   */
  open(base: LogContent, changes: PhoneChange[], sent: SentCopy[]) {
    const now = withChanges(base, changes);
    this.base = base;
    this.sent = sent;
    this.kit = now.kit;
    this.removedAt = Object.fromEntries(changes.filter((c) => !c.mine).map((c) => [changeKey(c), c.at]));
    const before = new Map(this.files);
    for (const name of before.keys()) if (!OWN.some((a) => name.startsWith(`${a}/`))) this.files.delete(name);
    for (const r of now.dives) {
      const name = recordFileName(r);
      const same = before.get(`dives/${name}`);
      // The same dive as before keeps its version, so it isn't read and analysed again.
      if (same?.value === r) this.files.set(`dives/${name}`, same);
      else this.put("dives", name, undefined, r);
    }
    for (const p of now.trips) this.put("trips", tripFileName(p), undefined, p);
    this.put("kit", "kit.json", JSON.stringify(now.kit));
  }

  noteSent(sent: SentCopy[]) {
    this.sent = sent;
  }

  private put(area: Area, name: string, text: string | undefined, value?: Entry["value"]) {
    this.files.set(`${area}/${name}`, { version: `${++versions}`, text, value });
  }

  private values<T>(area: Area): T[] {
    const newest = new Map<string, DiveRecord | TripPlan>();
    for (const [name, { value }] of this.files) {
      if (!name.startsWith(`${area}/`) || !value) continue;
      const seen = newest.get(value.id);
      if (!seen || value.updatedAt >= seen.updatedAt) newest.set(value.id, value);
    }
    return [...newest.values()] as T[];
  }

  /** The log as it is on the phone now. */
  content(): LogContent {
    return { dives: chronological(this.values<DiveRecord>("dives")), trips: this.values<TripPlan>("trips"), kit: this.kit };
  }

  changes(): PhoneChange[] {
    return changesSince(this.base, this.content(), this.sent, this.removedAt);
  }

  /** Adds another phone's bin and earlier versions; what is here already stays, and a dive in the log isn't in the bin too. */
  addOwn(own: OwnFiles) {
    const ids = new Set(this.values<DiveRecord>("dives").map((r) => r.id));
    for (const [name, text] of Object.entries(own)) {
      if (this.files.has(name) || (name.startsWith("bin/") && [...ids].some((id) => name.includes(id)))) continue;
      this.files.set(name, { version: `${++versions}`, text });
    }
  }

  own(): OwnFiles {
    return Object.fromEntries([...this.files].filter(([name]) => OWN.some((a) => name.startsWith(`${a}/`))).map(([name, f]) => [name, f.text!]));
  }

  async list(area: Area): Promise<StoredFile[]> {
    return [...this.files].filter(([name]) => name.startsWith(`${area}/`)).map(([name, f]) => ({ name: name.slice(area.length + 1), version: f.version }));
  }

  dive(name: string): DiveRecord | undefined {
    return this.files.get(`dives/${name}`)?.value as DiveRecord | undefined;
  }

  async read(area: Area, name: string): Promise<Uint8Array | undefined> {
    const file = this.files.get(`${area}/${name}`);
    return file && encode(file.text ?? JSON.stringify(file.value));
  }

  async write(area: Area, name: string, data: Uint8Array | string): Promise<void> {
    const text = typeof data === "string" ? data : new TextDecoder().decode(data);
    if (area === "kit") this.kit = readKit(JSON.parse(text));
    this.put(area, name, text, area === "dives" || area === "trips" ? JSON.parse(text) : undefined);
    await this.onChange();
  }

  async remove(area: Area, name: string): Promise<void> {
    const key = `${area}/${name}`;
    const id = this.files.get(key)?.value?.id;
    if (!this.files.delete(key)) return;
    if (id) this.removedAt[`${area === "dives" ? "dive" : "trip"}:${id}`] = new Date().toISOString();
    await this.onChange();
  }
}
