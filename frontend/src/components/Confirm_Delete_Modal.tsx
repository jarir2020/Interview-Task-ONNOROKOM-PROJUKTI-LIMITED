import { useRef } from 'react'
import { Modal_Dialog } from './Modal_Dialog'

interface Confirm_Delete_Modal_Props {
  is_open: boolean
  title: string
  item_label: string
  description: string
  is_deleting: boolean
  error_message: string
  on_cancel: () => void
  on_confirm: () => Promise<void>
}

export function Confirm_Delete_Modal(props: Confirm_Delete_Modal_Props) {
  const lock_ref = useRef(false)

  async function handle_confirm(): Promise<void> {
    if (lock_ref.current || props.is_deleting) {
      return
    }

    lock_ref.current = true
    try {
      await props.on_confirm()
    } finally {
      lock_ref.current = false
    }
  }

  return (
    <Modal_Dialog
      title={props.title}
      is_open={props.is_open}
      disable_close={props.is_deleting}
      on_close={props.on_cancel}
    >
      <div className="space-y-4 text-sm text-slate-700">
        <p>
          Are you sure you want to delete{' '}
          <span className="font-semibold text-slate-900">{props.item_label}</span>?
        </p>
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {props.description}
        </p>

        {props.error_message ? (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
            {props.error_message}
          </p>
        ) : null}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={props.is_deleting}
            onClick={props.on_cancel}
            className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={props.is_deleting}
            onClick={() => void handle_confirm()}
            className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {props.is_deleting ? 'Deleting...' : 'Delete'}
          </button>
        </div>
      </div>
    </Modal_Dialog>
  )
}
