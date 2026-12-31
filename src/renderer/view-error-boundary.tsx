import { Component, type ReactNode } from "react";

/** Keeps a crash in the studio from blanking the whole window. */
export class ViewErrorBoundary extends Component<
  { children: ReactNode },
  { error: Error | null; attempt: number }
> {
  override state = { error: null as Error | null, attempt: 0 };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  override componentDidCatch(error: Error) {
    console.error("[catkit] The studio view crashed:", error);
  }

  override render() {
    const { error, attempt } = this.state;
    if (!error)
      return (
        <div key={attempt} className="view-error-content">
          {this.props.children}
        </div>
      );
    return (
      <div className="view-error" role="alert">
        <strong>This view hit an error.</strong>
        <span>Your work is saved. {error.message}</span>
        <button type="button" onClick={() => this.setState({ error: null, attempt: attempt + 1 })}>
          Show the studio again
        </button>
      </div>
    );
  }
}
