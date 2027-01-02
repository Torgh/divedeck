import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { MORE_GROUPS } from "./Nav";

describe("More menu", () => {
  it("groups the rest into the diver's log and the tools", () => {
    expect(MORE_GROUPS.map((g) => g.links.map((l) => l.href))).toEqual([
      ["/today", "/sites", "/logbook", "/year"],
      ["/import", "/companion", "/settings"],
    ]);
    expect(MORE_GROUPS.map((g) => g.label)).toEqual(["nav.groupLog", "nav.groupTools"]);
    expect([en.nav.groupLog, en.nav.groupTools]).toEqual(["My log", "Tools"]);
  });
});
