"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "@/lib/errorText";
import { readLang, useLang } from "@/lib/i18n/useLang";
import { noteAnswer, showingKeptCopy } from "./Offline";
import { onPhone, request as send } from "./phone";

type Answer<T> = { data: T } | { error: string };
type VersionListener = (version: string) => void;

const versionListeners = new Set<VersionListener>();
let phoneChanges = 0;

/**
 * Numbers the requests, so that only the answer to the latest one is shown. The page asks in English first
 * (the server doesn't know the language) and again in the diver's: an English answer coming last is dropped.
 */
export function latestOnly() {
  let last = 0;
  return {
    /** Starts a request; answers whether it is still the latest. */
    start() {
      const mine = ++last;
      return () => mine === last;
    },
    /** Whatever is under way no longer counts. */
    drop() {
      last++;
    },
  };
}

/**
 * Keeps `open()`'s connection only while it is wanted and the page is on screen. A browser allows six
 * connections to one address, all its tabs together: held by hidden tabs, the seventh would never load.
 * The server says the log's version on connecting, so a page shown again learns what it missed.
 */
export function whileShown(open: () => { close(): void }, page: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">) {
  let connection: { close(): void } | null = null;
  const follow = () => {
    if (page.visibilityState === "visible") connection ??= open();
    else drop();
  };
  const drop = () => {
    connection?.close();
    connection = null;
  };
  return {
    start() {
      page.addEventListener("visibilitychange", follow);
      follow();
    },
    stop() {
      page.removeEventListener("visibilitychange", follow);
      drop();
    },
  };
}

let events: ReturnType<typeof whileShown> | null = null;

/** One connection to /api/events for the page, however many parts of it are live. */
function onVersion(listener: VersionListener): () => void {
  // The phone has no server to listen to: every change there is a new version.
  const phone = onPhone();
  if (phone) return phone.subscribe(() => listener(`phone-${++phoneChanges}`));
  versionListeners.add(listener);
  if (!events) {
    events = whileShown(() => {
      const source = new EventSource("/api/events");
      source.addEventListener("version", (e) => {
        for (const l of versionListeners) l((e as MessageEvent<string>).data);
      });
      return source;
    }, document);
    events.start();
  }
  return () => {
    versionListeners.delete(listener);
    if (!versionListeners.size) {
      events?.stop();
      events = null;
    }
  };
}

async function request<T>(url: string): Promise<Answer<T>> {
  try {
    const res = await send(url, { cache: "no-store" });
    noteAnswer(res);
    const body = await res.json();
    return res.ok ? { data: body as T } : { error: errorText(body.error ?? `HTTP ${res.status}`, readLang()) };
  } catch (err) {
    return { error: errorText((err as Error).message, readLang()) };
  }
}

/**
 * Loads `url` and loads it again whenever the dive log changes, also when the MCP server changed it:
 * the server sends the log's new version (/api/events), and a hidden page reloads once it is shown
 * again. The previous data stays on screen while a reload runs, so nothing flashes. When the service
 * worker answered with a kept copy (the log couldn't be reached), the next version loads it again.
 */
export function useLive<T extends { version: string }>(path: string) {
  // The server writes findings and notes in the app's language; a new language loads them again.
  const lang = useLang();
  const url = `${path}${path.includes("?") ? "&" : "?"}lang=${lang}`;
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const version = useRef<string | null>(null);
  const [requests] = useState(latestOnly);

  const apply = useCallback((answer: Answer<T>) => {
    if ("data" in answer) {
      version.current = answer.data.version;
      setData(answer.data);
      setError(null);
    } else {
      setError(answer.error);
    }
    setLoading(false);
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    const current = requests.start();
    const answer = await request<T>(url);
    if (current()) apply(answer);
  }, [url, apply, requests]);

  useEffect(() => {
    const first = requests.start();
    void request<T>(url).then((answer) => first() && apply(answer));
    let stale = false;
    const again = () => {
      stale = false;
      void reload();
    };
    const stop = onVersion((v) => {
      // Back after a kept copy was shown: the server answers again, so load even the same version.
      if (v === version.current && !showingKeptCopy()) return;
      if (document.visibilityState === "visible") again();
      else stale = true;
    });
    const shown = () => {
      if (stale && document.visibilityState === "visible") again();
    };
    document.addEventListener("visibilitychange", shown);
    return () => {
      requests.drop();
      stop();
      document.removeEventListener("visibilitychange", shown);
    };
  }, [url, apply, reload, requests]);

  return { data, error, loading, reload };
}

/** What the server refused, in the app's language, with its HTTP status (409: the diver may insist). */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

/** JSON request to the app's API; throws an ApiError with the reason, or what kept the request from going. */
export async function api<T>(url: string, method: string, body?: unknown): Promise<T> {
  const res = await send(url, {
    method,
    ...(method === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body ?? {}) }),
  }).catch((err: Error) => {
    throw new Error(errorText(err.message, readLang()));
  });
  const json = await res.json();
  if (!res.ok) throw new ApiError(errorText(json.error ?? `HTTP ${res.status}`, readLang()), res.status);
  return json as T;
}
