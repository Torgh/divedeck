import { describe, expect, it } from "vitest";
import { buildExport, noExportYet } from "./exportFile";
import { emptyKit } from "./kit";
import { manualDive } from "./manualDive";
import { joinCopy, readCopy, withLog } from "./phoneCopy";
import { isPhoneDives, readPhoneDives } from "./phoneDives";
import { PhoneLog } from "./phoneLog";
import { baseOf, emptyState, packForPc, type PhoneState, takeNewer } from "./phoneSync";
import type { DiveDeckExport } from "./exportFile";

const at = (n: number) => `2026-12-20T10:00:0${n}.000Z`;
const dive = (id: string, start: string, site: string) => manualDive({ start, maxDepthM: 18, durationMin: 40, site }, at(0), id.repeat(24));

/** A phone's state after dives were typed in on it. */
async function phoneWith(pc: DiveDeckExport, dives: ReturnType<typeof dive>[]): Promise<PhoneState> {
  const log = new PhoneLog({}, async () => undefined);
  log.open(baseOf(pc, []), [], []);
  for (const d of dives) await log.write("dives", `${d.id}.json`, JSON.stringify(d));
  return { ...emptyState(), changes: log.changes() };
}
function sites(pc: DiveDeckExport, state: PhoneState) {
  const log = new PhoneLog({}, async () => undefined);
  log.open(baseOf(pc, state.files), state.changes, state.sent);
  return log.content().dives.map((d) => d.details.site);
}
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;

describe("the phone's copy on Drive", () => {
  it("brings a phone's own log back on an empty phone, and is the file a PC reads", async () => {
    const state = await phoneWith(noExportYet(), [dive("a", "2026-12-01T10:00", "Hańcza"), dive("b", "2026-12-02T10:00", "Koparki")]);
    const file = json(withLog(packForPc(state, noExportYet(), at(1)).file, noExportYet()));
    expect(isPhoneDives(file)).toBe(true);
    expect(readPhoneDives(file)).toEqual([]);
    const copy = readCopy(file);
    expect(copy.log).toBeNull();
    expect(sites(noExportYet(), joinCopy(emptyState(), copy.state))).toEqual(["Hańcza", "Koparki"]);
  });

  it("carries the PC's log when the phone had one", async () => {
    const pc = buildExport({ dives: [dive("c", "2026-11-01T10:00", "Zakrzówek")], trips: [], kit: emptyKit(), units: "metric" }, at(0));
    const state = await phoneWith(pc, [dive("a", "2026-12-01T10:00", "Hańcza")]);
    const copy = readCopy(json(withLog(packForPc(state, pc, at(1)).file, pc)));
    expect(sites(copy.log!, joinCopy(emptyState(), copy.state))).toEqual(["Zakrzówek", "Hańcza"]);
  });

  it("joins two phones' logs without losing either", async () => {
    const mine = await phoneWith(noExportYet(), [dive("a", "2026-12-01T10:00", "Hańcza")]);
    const other = await phoneWith(noExportYet(), [dive("b", "2026-12-02T10:00", "Koparki")]);
    const copy = readCopy(json(packForPc(other, noExportYet(), at(1)).file));
    expect(sites(noExportYet(), joinCopy(mine, copy.state))).toEqual(["Hańcza", "Koparki"]);
  });

  it("no longer waits for the PC once a PC took that very copy", async () => {
    const d = dive("a", "2026-12-01T10:00", "Hańcza");
    const state = await phoneWith(noExportYet(), [d]);
    const restored = joinCopy(emptyState(), readCopy(json(packForPc(state, noExportYet(), at(1)).file)).state);
    const next = buildExport({ dives: [d], trips: [], kit: emptyKit(), units: "metric", fromPhoneAt: at(1) }, at(2));
    const after = takeNewer(restored, next);
    expect(sites(next, after)).toEqual(["Hańcza"]);
    expect(after.sent).toEqual([]);
  });

  it("refuses other files and newer ones", () => {
    expect(() => readCopy({})).toThrow();
    expect(() => readCopy({ format: "divedeck/phone-dives", version: 99 })).toThrow();
  });
});

describe("the bin in the copy", () => {
  const binned = (d: ReturnType<typeof dive>) => ({ [`bin/${d.id}.dive.json`]: JSON.stringify({ format: "divedeck/binned-dive", deletedAt: at(1), record: d }) });

  it("comes back with it, but not for a dive that is in the log", async () => {
    const [kept, gone] = [dive("a", "2026-12-01T10:00", "Hańcza"), dive("b", "2026-12-02T10:00", "Koparki")];
    const state = await phoneWith(noExportYet(), [kept]);
    const copy = readCopy(json(withLog(packForPc(state, noExportYet(), at(1)).file, noExportYet(), { ...binned(gone), ...binned(kept) })));
    const log = new PhoneLog({}, async () => undefined);
    log.open(baseOf(noExportYet(), copy.state.files), copy.state.changes, copy.state.sent);
    log.addOwn(copy.own);
    expect((await log.list("bin")).map((f) => f.name)).toEqual([`${gone.id}.dive.json`]);
    // A second time changes nothing.
    log.addOwn(copy.own);
    expect(Object.keys(log.own())).toHaveLength(1);
  });

  it("takes only what the app itself writes there", async () => {
    const file = packForPc(emptyState(), noExportYet(), at(1)).file;
    const own = { "bin/x.dive.json": "{}", "dives/x.dive.json": "{}", "bin/../kit/kit.json": "{}", "bin/broken.json": "{", "history/y.json": 5 };
    expect(readCopy(json({ ...file, own })).own).toEqual({ "bin/x.dive.json": "{}" });
    expect(readCopy(json(file)).own).toEqual({});
  });
});
