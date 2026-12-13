import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { GET as getBin } from "./dives/bin/route";
import { GET as exportLogFile } from "./export/log/route";
import { GET as getDives } from "./dives/route";
import { GET as exportLog, POST as writePhoneFile } from "./export/route";
import { POST as importFiles } from "./import/route";
import {
  DELETE as removeSamples,
  GET as samplesInLog,
  POST as importSamples,
} from "./import/samples/route";
import { GET as migrateStatus, POST as migrate } from "./migrate/route";
import { buildPhoneDives, phoneFile } from "../../lib/phoneDives";
import { TripStore } from "../../lib/server/tripStore";
import {
  req,
  json,
  read,
  upload,
  ROOT,
  URL_BASE,
  tempHomePerTest,
} from "./apiTestKit";

/** The route handlers, called as Next.js calls them, against a temporary data folder: import, export and the phone file. */

const home = tempHomePerTest();

describe("API: import, export and the phone file", () => {
  it("starts with an empty log and loads the sample dives once", async () => {
    const [, empty] = await read(await getDives(req("/api/dives"), {}));
    expect(empty).toMatchObject({ dataFolder: home(), dives: [] });
    expect(
      await read(
        await importSamples(json("/api/import/samples", "POST", {}), {}),
      ),
    ).toEqual([200, { added: 9 }]);
    expect(
      await read(
        await importSamples(json("/api/import/samples", "POST", {}), {}),
      ),
    ).toEqual([200, { added: 0 }]);
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    expect(log.dives).toHaveLength(9);
    expect(log.version).toMatch(/^[0-9a-f]{16}$/);
  });

  it("takes the sample dives out of the log again, to the bin", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    await importFiles(
      upload([
        {
          name: "sw.uddf",
          data: fs.readFileSync(
            path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf"),
          ),
        },
      ]),
      {},
    );
    expect(
      (await read(await samplesInLog(req("/api/import/samples"), {})))[1],
    ).toMatchObject({ inLog: 9 });
    expect(
      await read(
        await removeSamples(
          req("/api/import/samples", {
            method: "DELETE",
            headers: { origin: URL_BASE },
          }),
          {},
        ),
      ),
    ).toEqual([200, { removed: 9 }]);
    const [, log] = await read(await getDives(req("/api/dives"), {}));
    expect(log.dives).toHaveLength(1); // the diver's own dive stays
    expect(
      (await read(await samplesInLog(req("/api/import/samples"), {})))[1],
    ).toMatchObject({ inLog: 0 });
    expect(
      (await read(await getBin(req("/api/dives/bin"), {})))[1].dives,
    ).toHaveLength(9);
  });

  it("downloads the log as CSV or UDDF", async () => {
    await importFiles(
      upload([
        {
          name: "sw.uddf",
          data: fs.readFileSync(
            path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf"),
          ),
        },
      ]),
      {},
    );
    const csv = await exportLogFile(req("/api/export/log"), {});
    expect(csv.headers.get("content-disposition")).toMatch(
      /divedeck-log-.*\.csv/,
    );
    expect((await csv.text()).split("\r\n")).toHaveLength(3);
    const uddf = await exportLogFile(req("/api/export/log?format=uddf"), {});
    expect(await uddf.text()).toContain("<uddf");
    expect(
      (await exportLogFile(req("/api/export/log?format=pdf"), {})).status,
    ).toBe(400);
  });

  it("imports uploaded files, reporting unreadable ones", async () => {
    const sw = fs.readFileSync(
      path.join(ROOT, "fixtures", "uddf", "shearwater-style.uddf"),
    );
    const [status, body] = await read(
      await importFiles(
        upload([
          { name: "sw.uddf", data: new Uint8Array(sw) },
          { name: "x.uddf", data: "<html/>" },
        ]),
        {},
      ),
    );
    expect(status).toBe(200);
    expect(body.results).toEqual([
      { file: "sw.uddf", added: 1, duplicates: 0 },
      { file: "x.uddf", error: expect.stringContaining("expected <uddf>") },
    ]);
  });

  it("imports the dives the phone app sends, with the same records as their UDDF files", async () => {
    const summer = new Uint8Array(
      fs.readFileSync(path.join(ROOT, "examples", "summer-2026.uddf")),
    );
    const sent = buildPhoneDives(
      [phoneFile("summer.uddf", summer, "2026-10-27T10:00:00.000Z").file],
      "2026-10-27T11:00:00.000Z",
    );
    const [, body] = await read(
      await importFiles(
        upload([
          {
            name: "DiveDeck from phone 2026-10-27.divedeck.json",
            data: JSON.stringify(sent),
          },
          {
            name: "export.divedeck.json",
            data: JSON.stringify({ format: "divedeck/export" }),
          },
        ]),
        {},
      ),
    );
    expect(body.results).toEqual([
      {
        file: "summer.uddf (from the phone)",
        added: expect.any(Number),
        duplicates: 0,
      },
      {
        file: "export.divedeck.json",
        error: expect.stringContaining("Send to PC"),
      },
    ]);
    // The same file dropped on the PC adds nothing more: the phone's dives got the same ids.
    const [, again] = await read(
      await importFiles(upload([{ name: "summer.uddf", data: summer }]), {}),
    );
    expect(again.results).toEqual([
      { file: "summer.uddf", added: 0, duplicates: body.results[0].added },
    ]);
  });

  it("refuses uploads from other sites and empty uploads", async () => {
    expect(
      (await importFiles(upload([{ name: "a.uddf", data: "x" }], null), {}))
        .status,
    ).toBe(403);
    expect(
      (
        await importFiles(
          upload([{ name: "a.uddf", data: "x" }], "https://evil.example"),
          {},
        )
      ).status,
    ).toBe(403);
    expect((await importFiles(upload([]), {})).status).toBe(400);
  });

  it("says when there is no Python database to migrate", async () => {
    const [, status] = await read(await migrateStatus(req("/api/migrate"), {}));
    expect(status).toEqual({
      database: path.join(home(), "no-such.db"),
      available: false,
    });
    expect((await migrate(json("/api/migrate", "POST", {}), {})).status).toBe(
      404,
    );
  });

  it("exports the whole log as one file for the phone", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    await new TripStore().save({
      id: "dahab",
      name: "Dahab",
      dives: [{ itemId: "c1", title: "Canyon" }],
    });
    const res = await exportLog(req("/api/export"), {});
    expect(res.status).toBe(200);
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="DiveDeck \d{4}-\d{2}-\d{2}\.divedeck\.json"$/,
    );
    const file = await res.json();
    expect(file).toMatchObject({
      format: "divedeck/export",
      version: 1,
      units: "metric",
      trips: [expect.objectContaining({ id: "dahab" })],
    });
    expect(file.dives).toHaveLength(9);
    expect(file.kit.format).toBe("divedeck/kit");
    expect(
      (
        await exportLog(
          req("/api/export", { headers: { origin: "https://evil.example" } }),
          {},
        )
      ).status,
    ).toBe(403);
  });

  it("writes the phone's file in DiveDeck's folder on request", async () => {
    await importSamples(json("/api/import/samples", "POST", {}), {});
    const res = await writePhoneFile(json("/api/export", "POST", {}), {});
    expect(res.status).toBe(200);
    const { written } = await res.json();
    expect(written).toBe(path.join(home(), "phone", "DiveDeck.divedeck.json"));
    expect(JSON.parse(fs.readFileSync(written, "utf-8")).dives).toHaveLength(9);
  });

  it("only answers requests addressed to localhost", async () => {
    const foreign = new Request(`${URL_BASE}/api/dives`, {
      headers: { host: "evil.example" },
    });
    expect((await getDives(foreign, {})).status).toBe(403);
  });
});
