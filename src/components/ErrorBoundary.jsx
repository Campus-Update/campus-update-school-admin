import React from 'react'

// A crash anywhere in the tree used to unmount React and leave a white page.
// This keeps the shell, prints the actual error, and gives the user a way out.
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { error: null, info: null }
  }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error, info) {
    this.setState({ info })
    // Keep it in the console for screenshots/support.
    console.error('Page crashed:', error, info?.componentStack)
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.routeKey !== this.props.routeKey) {
      this.setState({ error: null, info: null })
    }
  }

  render() {
    const { error, info } = this.state
    if (!error) return this.props.children
    return (
      <div className="m-3 rounded-xl border border-[#FDA29B] bg-white p-6 md:m-6">
        <h2 className="text-base font-semibold text-[#B42318]">This page could not be displayed</h2>
        <p className="mt-1 text-sm text-[#374151]">
          Something on this screen threw an error, so it was stopped instead of leaving a blank page.
          Reloading usually clears it — if it keeps happening, send this message to the team.
        </p>
        <pre className="mt-3 max-h-48 overflow-auto rounded-lg bg-[#FEF3F2] p-3 text-xs text-[#B42318] whitespace-pre-wrap">
          {String(error?.message || error)}
        </pre>
        {info?.componentStack && (
          <details className="mt-2 text-xs text-[#6B7280]">
            <summary className="cursor-pointer">Where it broke</summary>
            <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap">{info.componentStack}</pre>
          </details>
        )}
        <div className="mt-4 flex gap-2">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 rounded-lg bg-[#4F46E5] px-4 text-sm font-semibold text-white"
          >
            Reload the page
          </button>
          <button
            type="button"
            onClick={() => { window.location.hash = '#/overview'; this.setState({ error: null, info: null }) }}
            className="h-10 rounded-lg border border-[#E5E7EB] px-4 text-sm font-medium text-[#374151]"
          >
            Back to Overview
          </button>
        </div>
      </div>
    )
  }
}
