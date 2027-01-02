import { Component, type ReactNode } from "react";
import { Icon } from "@/components/Icons";
import { appVersion } from "@/lib/appVersion";

type Props = { children: ReactNode; title: string; retry: string };

/**
 * A screen that fails (its file doesn't load, or it throws while drawing) shows what went wrong
 * instead of taking the whole app down to an empty screen; the tabs stay, and the error can be
 * read out to fix it. Keyed by the screen's address in App, so another tab starts afresh.
 */
export class ScreenError extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: unknown) {
    console.error("DiveDeck screen:", error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <div className="stack">
        <div className="state-card warn" role="alert">
          {Icon.alert}
          <span>{this.props.title}</span>
        </div>
        <pre className="screen-error">{`DiveDeck ${appVersion() || "?"}\n`}{error.stack?.includes(error.message) ? error.stack : `${error.name}: ${error.message}\n${error.stack ?? ""}`}</pre>
        {/* A screen's file that failed to load is only asked for again after a reload. */}
        <button type="button" className="button primary" onClick={() => window.location.reload()}>
          {this.props.retry}
        </button>
      </div>
    );
  }
}
