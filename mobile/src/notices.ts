import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import { useEffect, useState } from "react";
import type { Lang } from "@/lib/i18n";
import { translate } from "@/lib/i18n";
import { localNow } from "@/lib/onTrip";
import type { LogContent } from "@/lib/phoneChanges";
import { phoneNotices } from "@/lib/phoneNotices";
import { go } from "./useHashPath";

/** Notifications the phone shows by itself (lib/phoneNotices.ts); off until the diver switches them on. */
const ON = "divedeck.notices";
const CHANNEL = "reminders";

export const canNotify = () => Capacitor.isNativePlatform();

const kept = () => {
  try {
    return localStorage.getItem(ON) === "1";
  } catch {
    return false;
  }
};

/** One plan after another: a newer log never mixes with the one before. */
let planning: Promise<void> = Promise.resolve();

function plan(log: LogContent | null, lang: Lang): Promise<void> {
  planning = planning
    .then(async () => {
      const { notifications: old } = await LocalNotifications.getPending();
      if (old.length) await LocalNotifications.cancel({ notifications: old.map(({ id }) => ({ id })) });
      if (!log) return;
      const next = phoneNotices(log, localNow(), lang);
      if (!next.length) return;
      await LocalNotifications.createChannel({ id: CHANNEL, name: translate(lang, "notices.title"), importance: 3 });
      await LocalNotifications.schedule({
        // To the minute isn't needed: Android may show it a little later, to save the battery.
        notifications: next.map(({ id, at, title, body, path }) => ({ id, title, body, channelId: CHANNEL, smallIcon: "ic_stat_dive", isExactNotification: false, schedule: { at: new Date(at), allowWhileIdle: true }, extra: { path } })),
      });
    })
    .catch((e) => console.warn("Notifications:", e));
  return planning;
}

/** Whether they are on, and the switch: answers false when Android doesn't allow them. */
export function useNotices(log: LogContent | null, lang: Lang): [boolean, (on: boolean) => Promise<boolean>] {
  const [on, setOn] = useState(() => canNotify() && kept());
  useEffect(() => {
    if (!canNotify()) return;
    const tapped = LocalNotifications.addListener("localNotificationActionPerformed", ({ notification }) => {
      const path = (notification.extra as { path?: unknown } | null)?.path;
      if (typeof path === "string" && path.startsWith("/")) go(path);
    });
    return () => void tapped.then((l) => l.remove());
  }, []);
  // Planned again whenever the log changes, once the changes settle.
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => void plan(log, lang), 1500);
    return () => clearTimeout(timer);
  }, [on, log, lang]);
  const change = async (next: boolean) => {
    if (next && (await LocalNotifications.requestPermissions()).display !== "granted") return false;
    try {
      localStorage.setItem(ON, next ? "1" : "0");
    } catch {
      // not kept: until the app closes
    }
    setOn(next);
    if (!next) await plan(null, lang);
    return true;
  };
  return [on, change];
}
