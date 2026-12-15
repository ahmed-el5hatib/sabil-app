import { Component, type ReactNode } from 'react'

interface State {
  failed: boolean
  detail: string
}

/** Never a blank or white screen: any unexpected render error shows a clear Arabic recovery card. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false, detail: '' }

  static getDerivedStateFromError(error: unknown): State {
    return {
      failed: true,
      detail: error instanceof Error ? error.message : String(error ?? '')
    }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <section className="page">
          <article className="card">
            <h2 className="card-title">حصلت مشكلة في الشاشة دي</h2>
            <p className="card-body">الشاشة وقفت بسبب خطأ غير متوقّع. دوس «جرّب تاني» أو بدّل لشاشة تانية.</p>
            <div className="row" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="primary small"
                onClick={() => this.setState({ failed: false, detail: '' })}
              >
                جرّب تاني
              </button>
            </div>
          </article>
        </section>
      )
    }
    return this.props.children
  }
}
