"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/useLang";
import { REVIEW_MAX } from "@/lib/record";
import { api } from "./useLive";

/** On the phone: Claude's answer, copied in its app, kept with the dive as its debrief. */
export function PasteDebrief({ id, replaces, onSaved }: { id: string; /** The dive has a debrief already. */ replaces: boolean; onSaved: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function save() {
    setBusy(true);
    setFailure(null);
    try {
      await api(`/api/dives/${id}/review`, "PUT", { markdown: text });
      setText("");
      setOpen(false);
      onSaved();
    } catch (err) {
      setFailure(t("common.notSaved", { reason: (err as Error).message }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="ask-claude" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{t("ask.paste")}</summary>
      <div className="stack" style={{ marginTop: "var(--space-3)" }}>
        <p className="muted">
          {t("ask.pasteHelp")} {replaces && t("ask.pasteReplaces")}
        </p>
        <label className="stack" style={{ gap: "var(--space-1)" }}>
          {t("ask.answer")}
          <textarea rows={6} value={text} maxLength={REVIEW_MAX} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="row">
          <button type="button" className="button primary" disabled={busy || !text.trim()} onClick={() => void save()}>
            {busy ? t("common.saving") : t("ask.pasteSave")}
          </button>
        </div>
        {failure && <div className="error" role="alert">{failure}</div>}
      </div>
    </details>
  );
}
