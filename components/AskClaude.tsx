"use client";

import { useState } from "react";
import type { ClaudeTextOptions } from "@/lib/claudeText";
import { useLang, useT } from "@/lib/i18n/useLang";
import { onPhone } from "./phone";

/**
 * On the phone, instead of the companion: a question with the figures it needs, as text for the Claude
 * app. That app can't reach the dive log, so it only answers there; nothing comes back by itself.
 */
export function AskClaude({ title, about, defaultQuestion, personal = false, open = false, questions = [] }: { title: string; about: (o: ClaudeTextOptions) => string; defaultQuestion: string; personal?: boolean; /** A page of its own: nothing to unfold. */ open?: boolean; /** Ideas to start from. */ questions?: string[] }) {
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
  const form = (
    <div className="stack" style={open ? undefined : { marginTop: "var(--space-3)" }}>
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
      {questions.length > 0 && (
        <div className="row" role="group" aria-label={t("ask.ideas")}>
          {questions.map((q) => (
            <button
              key={q}
              type="button"
              className="chip"
              aria-pressed={question === q}
              onClick={() => {
                setQuestion(question === q ? "" : q);
                setCopied(false);
              }}
            >
              {q}
            </button>
          ))}
        </div>
      )}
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
  );
  if (open) return form;
  return (
    <details className="ask-claude">
      <summary>{t("ask.title")}</summary>
      {form}
    </details>
  );
}
