import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { Payment_Item_Response } from '../api/types'
import { format_dhaka_datetime, format_taka } from '../utils/dhaka_time'
import { MAX_REVERSAL_REASON_LENGTH, validate_required_text } from '../utils/validators'

interface Reversal_Modal_Props {
  payment: Payment_Item_Response
  is_submitting: boolean
  error_message: string
  on_cancel: () => void
  on_confirm: (reason: string) => Promise<void>
}

export function Reversal_Modal(props: Reversal_Modal_Props) {
  const [reason, set_reason] = useState('')
  const [local_error, set_local_error] = useState('')
  const submit_lock_ref = useRef(false)

  async function handle_submit(event: FormEvent): Promise<void> {
    event.preventDefault()

    // Synchronous ref lock guarantees a rapid double-click fires at most one reversal call.
    if (submit_lock_ref.current || props.is_submitting) {
      return
    }

    const reason_error = validate_required_text(
      reason,
      'Reversal reason',
      MAX_REVERSAL_REASON_LENGTH,
    )
    if (reason_error) {
      set_local_error(reason_error)
      return
    }

    const trimmed_reason = reason.trim()

    set_local_error('')
    submit_lock_ref.current = true
    try {
      await props.on_confirm(trimmed_reason)
    } finally {
      submit_lock_ref.current = false
    }
  }

  const display_error = local_error || props.error_message

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reversal-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
    >
      <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl">
        <h2 id="reversal-modal-title" className="text-lg font-semibold text-slate-900">
          Reverse Payment
        </h2>
        <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
          <p>
            <span className="font-semibold">Receipt #:</span>{' '}
            <span className="font-mono">{props.payment.receipt_number}</span>
          </p>
          <p className="mt-1">
            <span className="font-semibold">Amount:</span> {format_taka(props.payment.amount)}
          </p>
          <p className="mt-1">
            <span className="font-semibold">Received At:</span>{' '}
            {format_dhaka_datetime(props.payment.received_at)}
          </p>
        </div>

        <form onSubmit={handle_submit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="reversal-reason-input" className="block text-sm font-medium text-slate-800">
              Reversal Reason <span className="text-red-600">*</span>
            </label>
            <textarea
              id="reversal-reason-input"
              rows={3}
              maxLength={MAX_REVERSAL_REASON_LENGTH}
              value={reason}
              onChange={(event) => set_reason(event.target.value)}
              placeholder="e.g., Wrong student selected or incorrect cash amount entered"
              disabled={props.is_submitting}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
            />
          </div>

          {display_error ? (
            <p className="rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {display_error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={props.on_cancel}
              disabled={props.is_submitting}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={props.is_submitting}
              className="rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {props.is_submitting ? 'Reversing...' : 'Confirm Reversal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
