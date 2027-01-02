import { appVersion } from "@/lib/appVersion";
import { translator } from "@/lib/i18n";
import { readLang } from "@/lib/i18n/useLang";

/**
 * When the whole app goes (an error React can't keep to one screen, or the page left empty with no
 * error at all), a plain page drawn without React says what happened, with the phone's WebView
 * version, instead of leaving an empty, black screen. The screens' own errors show in ScreenError.
 */

let box: HTMLPreElement | null = null;

function describe(error: unknown): string {
  if (error instanceof Error) return error.stack?.includes(error.message) ? error.stack : `${error.name}: ${error.message}\n${error.stack ?? ""}`;
  try {
    return typeof error === "string" ? error : JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function showCrash(error: unknown) {
  const text = `${describe(error)}\n\n#${location.hash.replace(/^#/, "") || "/"}\nDiveDeck ${appVersion() || "?"}\n${navigator.userAgent}`;
  if (box) {
    box.textContent += `\n\n${text}`;
    return;
  }
  const t = translator(readLang());
  const page = document.createElement("div");
  // Its own colours: readable whatever the app's theme left behind.
  page.style.cssText =
    "position:fixed;inset:0;z-index:2147483647;overflow:auto;background:#fff;color:#111;padding:calc(1rem + env(safe-area-inset-top,0px)) 1rem 1rem;font:16px system-ui,sans-serif";
  const title = document.createElement("p");
  title.textContent = t("phone.screenError");
  title.style.cssText = "margin:0 0 0.75rem;font-weight:600";
  box = document.createElement("pre");
  box.textContent = text;
  box.style.cssText = "margin:0 0 1rem;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;user-select:text";
  const retry = document.createElement("button");
  retry.type = "button";
  retry.textContent = t("phone.screenRetry");
  retry.style.cssText = "font:inherit;padding:0.75rem 1.25rem;border-radius:8px;border:0;background:#0e7490;color:#fff";
  retry.onclick = () => {
    location.hash = "/";
    location.reload();
  };
  page.append(title, box, retry);
  document.body.append(page);
}

/** Errors outside React, and a page left empty after a screen change, show only once the app is gone. */
export function watchForCrash(root: HTMLElement) {
  const gone = () => !root.querySelector(".app, .splash, .welcome");
  const ifGone = (error: unknown) => setTimeout(() => gone() && showCrash(error), 0);
  window.addEventListener("error", (e) => ifGone(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => ifGone(e.reason));
  window.addEventListener("hashchange", () =>
    setTimeout(() => !box && gone() && showCrash(new Error(`The page is empty after opening a screen (no error was reported).`)), 1500),
  );
}
