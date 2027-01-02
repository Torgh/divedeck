/**
 * The phone app runs the same pages without a server: it registers itself here at its start, and
 * answers the pages' API requests on the phone (mobile/src/server). In the web app nothing is
 * registered, and requests go to DiveDeck on this computer.
 */
export interface PhoneSide {
  answer(url: string, init?: RequestInit): Promise<Response>;
  /** Tells when the log changed; answers how to stop. */
  subscribe(onChange: () => void): () => void;
  /** Hands a text to another app (Claude). */
  shareText(text: string, title: string): Promise<void>;
  /** Hands a JSON file to another app (TripDeck). */
  shareFile(name: string, text: string): Promise<void>;
  /** Android's print window with the screen shown, where it is also saved as a PDF. */
  print(name: string): Promise<void>;
  /** Whether the log comes from a DiveDeck on a PC: without one, nothing tells the diver to go there. */
  hasPc(): boolean;
}

let phone: PhoneSide | null = null;

export const runOnPhone = (side: PhoneSide) => {
  phone = side;
};

/** The phone app these pages run in, or null in the web app; the same for as long as the page is open. */
export const onPhone = (): PhoneSide | null => phone;

/** A request to the app's API, wherever it is answered. */
export const request = (url: string, init?: RequestInit): Promise<Response> => (phone ? phone.answer(url, init) : fetch(url, init));

/**
 * The place on the page that the address names: "#details". On the phone the address starts with the
 * screen ("#/dives/x#details").
 */
export function pageHash(hash = window.location.hash): string {
  if (!hash.startsWith("#/")) return hash;
  const at = hash.indexOf("#", 1);
  return at < 0 ? "" : hash.slice(at);
}

/** The address of a place on the page now open. */
export function hashOf(id: string, hash = window.location.hash): string {
  if (!hash.startsWith("#/")) return `#${id}`;
  const at = hash.indexOf("#", 1);
  return `${at < 0 ? hash : hash.slice(0, at)}#${id}`;
}
