import { useSyncExternalStore } from "react";

/** The screen shown: the part of the address after "#", "/" when there is none. */
const read = () => location.hash.replace(/^#/, "") || "/";

// Read when the address is followed, not when a tab on the page notes itself there (replaceState):
// that would scroll the page to the tab at the next render.
let current = read();
const listeners = new Set<() => void>();
window.addEventListener("hashchange", () => {
  current = read();
  for (const l of listeners) l();
});
const subscribe = (onChange: () => void) => {
  listeners.add(onChange);
  return () => listeners.delete(onChange);
};

export const useHashPath = () => useSyncExternalStore(subscribe, () => current);

export function go(path: string) {
  location.hash = path;
}
