"use client";

import { LoadFailed } from "@/components/LoadFailed";
import { usePageTitle } from "@/components/LangAgent";
import { useT } from "@/lib/i18n/useLang";

/** An address that leads nowhere; on the phone too (App.tsx). */
export default function NotFound() {
  const t = useT();
  usePageTitle(t("errors.noPage"));
  return <LoadFailed error={t("errors.noPage")} back="/" />;
}
