import { describe, expect, it } from "vitest";
import { forecastDays } from "./SeaForecast";

describe("the days the sea forecast is asked for", () => {
  it("are the trip's still to come, at most as many as it reaches", () => {
    expect(forecastDays("2027-02-10", "2027-02-12", "2027-02-15")).toEqual({ start: "2027-02-12", days: 4 });
    expect(forecastDays("2027-02-14", "2027-02-12", "2027-02-15")).toEqual({ start: "2027-02-14", days: 2 });
    expect(forecastDays("2027-02-10", "2027-02-10")).toEqual({ start: "2027-02-10", days: 1 });
    expect(forecastDays("2027-02-10", "2027-02-10", "2027-04-10").days).toBe(16);
  });

  it("are the next few without dates, or after the trip", () => {
    expect(forecastDays("2027-02-10")).toEqual({ start: "2027-02-10", days: 5 });
    expect(forecastDays("2027-02-20", "2027-02-12", "2027-02-15")).toEqual({ start: "2027-02-20", days: 5 });
  });
});
