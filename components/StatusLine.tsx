import { Icon } from "./Icons";

/** The outcome of an action: done, or what went wrong. */
export type Outcome = { ok: boolean; text: string } | null;

export const done = (text: string): Outcome => ({ ok: true, text });
export const failed = (err: unknown): Outcome => ({ ok: false, text: err instanceof Error ? err.message : String(err) });

/** One line under the buttons that caused it, the same way on every settings card. */
export function StatusLine({ outcome, className = "" }: { outcome: Outcome; className?: string }) {
  if (!outcome) return null;
  return (
    <p className={`status-line ${outcome.ok ? "ok" : "bad"} ${className}`} role={outcome.ok ? "status" : "alert"}>
      {outcome.ok ? Icon.check : Icon.stop}
      <span>{outcome.text}</span>
    </p>
  );
}

/** A state that is fine (connected, installed): an icon and a line, not an emoji. */
export function OkLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="status-line ok">
      {Icon.check}
      <span>{children}</span>
    </p>
  );
}

/** A state to look at (another server registered, a Python server). */
export function WarnLine({ children }: { children: React.ReactNode }) {
  return (
    <p className="status-line warn">
      {Icon.alert}
      <span>{children}</span>
    </p>
  );
}
