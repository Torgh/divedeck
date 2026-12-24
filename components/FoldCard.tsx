import { type ReactNode, useState } from "react";

/** A long card that is looked at now and then: open on a wide screen, folded to its title on a phone. */
export function FoldCard({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  const [open] = useState(() => typeof window === "undefined" || !window.matchMedia("(max-width: 600px)").matches);
  return (
    <details className="card fold-card" open={open}>
      <summary>
        <h2 id={id}>{title}</h2>
      </summary>
      <div className="stack">{children}</div>
    </details>
  );
}
