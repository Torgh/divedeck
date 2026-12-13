/**
 * Nothing here yet: what goes here, in a sentence, and the one thing to do about it. Shared by the
 * web app and the phone app.
 */
export function EmptyState({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="card empty-state">
      <h2>{title}</h2>
      <div className="secondary">{children}</div>
      {action && <div className="row actions">{action}</div>}
    </section>
  );
}
