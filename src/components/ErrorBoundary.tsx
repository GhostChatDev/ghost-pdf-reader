import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { failed: boolean };

/** Shows a readable recovery screen instead of a blank page when any screen throws while rendering. */
export default class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('PipReader screen error', error, info.componentStack);
  }

  private reset = () => {
    try { localStorage.removeItem('pipreader.introSeen'); } catch { /* storage unavailable */ }
    window.location.reload();
  };

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="crash-screen" role="alert">
        <p className="intro-mark">PIP<span>READER</span></p>
        <h1>Something went wrong on this screen.</h1>
        <p>Your files were not uploaded anywhere. Reload to start again.</p>
        <button className="get-started" onClick={this.reset}>Reload PipReader</button>
      </main>
    );
  }
}
