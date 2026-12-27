import { afterEach, describe, expect, it, vi } from "vitest";
import { memoryStorage } from "./phoneTestKit";

/** The phone app starts on one language's texts and reads another's when it is chosen. */

async function start(saved: string) {
  vi.resetModules();
  vi.doMock("@/lib/i18n/messages", () => import("./messages"));
  vi.stubGlobal("localStorage", memoryStorage());
  vi.stubGlobal("window", { addEventListener: () => undefined });
  vi.stubGlobal("document", { documentElement: { lang: "" } });
  localStorage.setItem("divedeck-lang", saved);
  return { ...(await import("@/lib/i18n")), ...(await import("@/lib/i18n/useLang")) };
}
afterEach(() => vi.unstubAllGlobals());

describe("the phone's languages", () => {
  it("shows English until the language in use is read, then that one", async () => {
    const i18n = await start("pl");
    expect(i18n.shownLang()).toBe("en");
    expect(i18n.translate("pl", "nav.settings")).toBe("Settings");
    await i18n.loadLang("pl");
    expect(i18n.shownLang()).toBe("pl");
    expect(i18n.translate("pl", "nav.settings")).toBe("Ustawienia");
  });

  it("stays in the old language until the chosen one is there, then tells the screens", async () => {
    const i18n = await start("pl");
    await i18n.loadLang("pl");
    expect(i18n.shownLang()).toBe("pl");
    const drawn: string[] = [];
    i18n.onLangChange(() => drawn.push(i18n.shownLang()));
    i18n.setLang("es");
    expect(i18n.shownLang()).toBe("pl");
    await vi.waitFor(() => expect(drawn).toEqual(["pl", "es"]));
    expect(i18n.translate("es", "nav.settings")).toBe("Ajustes");
    expect(document.documentElement.lang).toBe("es");
  });
});
