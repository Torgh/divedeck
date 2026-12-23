import { describe, expect, it } from "vitest";
import { detailsFields, ownFields } from "./detailsForm";

const recorded = { site: "Blue Hole Arch", location: "Dahab, Egypt", tankVolumeL: "12", gas: "EAN32", notes: undefined };

describe("the details form", () => {
  it("opens with what the file says, and the diver's own words before it", () => {
    expect(detailsFields({}, recorded)).toEqual({ site: "Blue Hole Arch", location: "Dahab, Egypt", buddy: "", tankVolumeL: "12", gas: "EAN32", notes: "" });
    expect(detailsFields({ site: "The Arch", tankVolumeL: 15, gas: { o2: 0.21, he: 0 }, buddy: "Kim" }, recorded)).toMatchObject({ site: "The Arch", tankVolumeL: "15", gas: "Air", buddy: "Kim" });
  });

  it("saves only what the diver changed", () => {
    const opened = detailsFields({}, recorded);
    expect(ownFields({ ...opened, buddy: "Kim" }, {}, recorded)).toEqual({ site: "", location: "", buddy: "Kim", tankVolumeL: "", gas: "", notes: "" });
    expect(ownFields({ ...opened, site: "The Arch" }, {}, recorded)).toMatchObject({ site: "The Arch", location: "" });
  });

  it("keeps a detail the diver saved before, also when it says the same as the file", () => {
    const details = { site: "Blue Hole Arch" };
    expect(ownFields(detailsFields(details, recorded), details, recorded).site).toBe("Blue Hole Arch");
  });
});
