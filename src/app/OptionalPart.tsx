import { Component, type ReactNode } from "react";

/**
 * A part of a page the page works without, such as the camera scanner (2026-12-25). If it fails,
 * or its code cannot be loaded, it is taken away and the page goes on.
 */
export class OptionalPart extends Component<
  { onFailed: () => void; children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch() {
    this.props.onFailed();
  }

  override render() {
    return this.state.failed ? null : this.props.children;
  }
}
