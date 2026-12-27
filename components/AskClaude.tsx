"use client";

import { useState } from "react";
import type { ClaudeTextOptions } from "@/lib/claudeText";
import { useLang, useT } from "@/lib/i18n/useLang";
import { onPhone } from "./phone";

/**
 * On the phone, instead of the companion: a question with the figures it needs, as text for the Claude
 * app. That app can't reach the dive log, so it only answers there; nothing comes back by itself.
 */
export function AskClaude({ title, about, defaultQuestion, personal = false, open = false }: { title: string; about: (o: ClaudeTextOptions) => string; defaultQuestion: string; personal?: boolean; open?: boolean }) {
  const t = useT();
  const lang = useLang();
  const [question, setQuestion] = useState("");
  const [withNotes, setWithNotes] = useState(false);
  const [copied, setCopied] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const text = () => about({ question: question.trim() || defaultQuestion, personal: withNotes, lang });
  const act = async (what: () => Promise<void> | undefined, done?: () => void) => {
    setFailure(null);
    try {
      await what();
      done?.();
    } catch (err) {
      setFailure((err as Error).message);
    }
  };
  return (
    <details className="ask-claude" open={open}>
      <summary>{t("ask.title")}</summary>
      <div className="stack" style={{ marginTop: "var(--space-3)" }}>
        <p className="muted" style={{ margin: 0 }}>
          {t("ask.intro")}
        </p>
        <label className="stack" style={{ gap: "var(--space-1)" }}>
          {t("ask.question")}
          <textarea
            rows={3}
            value={question}
            placeholder={defaultQuestion}
            onChange={(e) => {
              setQuestion(e.target.value);
              setCopied(false);
            }}
          />
        </label>
        {personal && (
          <label className="check-row">
            <input
              type="checkbox"
              checked={withNotes}
              onChange={(e) => {
                setWithNotes(e.target.checked);
                setCopied(false);
              }}
            />
            <span>{t("ask.personal")}</span>
          </label>
        )}
        <div className="row">
          <button type="button" className="button primary" onClick={() => void act(() => onPhone()?.shareText(text(), title))}>
            {t("ask.send")}
          </button>
          <button type="button" className="button" onClick={() => void act(() => navigator.clipboard.writeText(text()), () => setCopied(true))}>
            {copied ? t("common.copied") : t("common.copy")}
          </button>
        </div>
        {failure && <div className="error" role="alert">{failure}</div>}
      </div>
    </details>
  );
}
