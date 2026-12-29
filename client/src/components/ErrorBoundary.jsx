import { Component } from 'react';

// Without this, any error while drawing a page (for example a page file that failed to
// download) makes React remove everything, and the visitor sees a blank white page.
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Page error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <section className="empty-state" role="alert">
        <h1>Something went wrong</h1>
        <p>This page could not be shown. Reloading usually fixes it, for example after the site was updated.</p>
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </section>
    );
  }
}
