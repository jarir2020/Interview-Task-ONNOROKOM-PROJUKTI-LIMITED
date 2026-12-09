import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Error_Boundary_Props {
  children: ReactNode
}

interface Error_Boundary_State {
  has_error: boolean
  error_message: string
}

export class Error_Boundary extends Component<Error_Boundary_Props, Error_Boundary_State> {
  state: Error_Boundary_State = {
    has_error: false,
    error_message: '',
  }

  static getDerivedStateFromError(error: Error): Error_Boundary_State {
    return {
      has_error: true,
      error_message: error.message || 'An unexpected UI error occurred.',
    }
  }

  componentDidCatch(_error: Error, _error_info: ErrorInfo): void {
    // Error is already surfaced to the user in the fallback UI below.
  }

  private handle_reload = (): void => {
    this.setState({ has_error: false, error_message: '' })
    window.location.href = '/'
  }

  render(): ReactNode {
    if (this.state.has_error) {
      return (
        <div className="mx-auto mt-16 max-w-lg rounded-lg border border-red-300 bg-red-50 p-6 text-red-900 shadow-sm">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 text-sm text-red-800">{this.state.error_message}</p>
          <button
            type="button"
            onClick={this.handle_reload}
            className="mt-4 rounded bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800"
          >
            Return to Home
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
