import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { packingKey, type PackingLine } from "@/lib/beforeTrip";
import { documentWarns, packedCount, ReadySection } from "./TripChecklists";

/** The section with its children optional, as createElement passes them separately. */
const Section = ReadySection as (props: { title: string; open: boolean; aside?: ReactNode; children?: ReactNode }) => ReactNode;

const line = (name: string): PackingLine => ({ name, isKey: false, reason: "set" }) as PackingLine;

describe("ready to go", () => {
  it("counts the ticked lines of the packing list", () => {
    const lines = [line("Mask"), line("Fins"), line("Torch")];
    expect(packedCount(lines, new Set([packingKey(lines[0]), packingKey(lines[2]), "gone"]))).toEqual({ done: 2, total: 3 });
    expect(packedCount([], new Set())).toEqual({ done: 0, total: 0 });
  });

  it("warns about documents that are late or run out, not ones fine or undated", () => {
    expect(documentWarns("ok")).toBe(false);
    expect(documentWarns("noDate")).toBe(false);
    expect(documentWarns("expired")).toBe(true);
  });

  it("folds a section, open when asked", () => {
    const html = (open: boolean) => renderToStaticMarkup(createElement(Section, { title: "Documents", open, aside: "2/3" }, "body"));
    expect(html(true)).toContain('<details class="ready-section" open="">');
    expect(html(false)).toContain('<details class="ready-section"><summary><h3>Documents</h3>2/3</summary>');
  });
});
