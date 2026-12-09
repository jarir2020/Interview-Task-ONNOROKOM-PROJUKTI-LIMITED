import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

interface Modal_Dialog_Props {
  title: string
  is_open: boolean
  disable_close?: boolean
  on_close: () => void
  children: ReactNode
}

export function Modal_Dialog(props: Modal_Dialog_Props) {
  const { is_open, disable_close, on_close } = props

  useEffect(() => {
    if (!is_open) {
      return
    }

    function handle_escape(event: KeyboardEvent): void {
      if (event.key === 'Escape' && !disable_close) {
        on_close()
      }
    }

    document.addEventListener('keydown', handle_escape)
    return () => {
      document.removeEventListener('keydown', handle_escape)
    }
  }, [is_open, disable_close, on_close])

  if (!is_open) {
    return null
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={props.title}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h2 className="text-lg font-semibold text-slate-900">{props.title}</h2>
          <button
            type="button"
            aria-label="Close dialog"
            disabled={props.disable_close}
            onClick={props.on_close}
            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4">{props.children}</div>
      </div>
    </div>
  )
}
