import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  fetch_student_detail,
  get_error_message,
  record_payment,
  reverse_payment,
} from '../api/api_client'
import type {
  Branch_Response,
  Payment_Item_Response,
  Student_Detail_Response,
} from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Reversal_Modal } from '../components/Reversal_Modal'
import {
  create_idempotency_key,
  dhaka_local_input_to_iso,
  format_dhaka_datetime,
  format_taka,
} from '../utils/dhaka_time'

interface Student_Details_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

export function Student_Details_Page(props: Student_Details_Page_Props) {
  const params = useParams<{ studentId: string }>()
  const student_id = params.studentId ?? ''

  const [student, set_student] = useState<Student_Detail_Response | null>(null)
  const [is_loading, set_is_loading] = useState(true)
  const [load_error, set_load_error] = useState('')

  const [amount_text, set_amount_text] = useState('')
  const [received_at_input, set_received_at_input] = useState('')
  const [is_submitting_payment, set_is_submitting_payment] = useState(false)
  const payment_lock_ref = useRef(false)
  const idempotency_key_ref = useRef<string>(create_idempotency_key())

  const [action_error, set_action_error] = useState('')
  const [action_success, set_action_success] = useState('')

  const [reversal_target, set_reversal_target] = useState<Payment_Item_Response | null>(null)
  const [is_reversing, set_is_reversing] = useState(false)
  const [reversal_error, set_reversal_error] = useState('')

  useEffect(() => {
    idempotency_key_ref.current = create_idempotency_key()
  }, [student_id, props.active_branch_id, amount_text, received_at_input])

  useEffect(() => {
    if (student_id) {
      void load_student(student_id)
    }
  }, [student_id])

  async function load_student(target_id: string): Promise<void> {
    set_is_loading(true)
    set_load_error('')
    try {
      const detail = await fetch_student_detail(target_id)
      set_student(detail)
    } catch (err) {
      set_load_error(get_error_message(err))
    } finally {
      set_is_loading(false)
    }
  }

  let active_branch: Branch_Response | null = null
  for (const branch of props.branches) {
    if (branch.id === props.active_branch_id) {
      active_branch = branch
      break
    }
  }

  async function handle_take_payment(event: FormEvent): Promise<void> {
    event.preventDefault()

    // Synchronous ref lock prevents duplicate HTTP calls even when "টাকা নাও" is double-clicked rapidly.
    if (payment_lock_ref.current || is_submitting_payment) {
      return
    }

    if (!student) {
      return
    }

    if (!active_branch) {
      set_action_error('Please select an active branch in the top dropdown before taking a payment.')
      return
    }

    const trimmed_amount = amount_text.trim()
    if (!/^\d+$/.test(trimmed_amount) || Number(trimmed_amount) <= 0) {
      set_action_error('Payment amount must be a positive whole number (integer Taka).')
      return
    }

    const parsed_amount = Number(trimmed_amount)
    const received_at_iso = dhaka_local_input_to_iso(received_at_input)

    if (received_at_iso) {
      const parsed_time = new Date(received_at_iso)
      if (Number.isNaN(parsed_time.getTime())) {
        set_action_error('Please enter a valid payment date and time.')
        return
      }
      if (parsed_time.getTime() > Date.now()) {
        set_action_error('Payment time (received_at) cannot be in the future.')
        return
      }
    }

    set_action_error('')
    set_action_success('')
    payment_lock_ref.current = true
    set_is_submitting_payment(true)

    try {
      const result = await record_payment(
        student.id,
        {
          branch_id: active_branch.id,
          amount: parsed_amount,
          received_at: received_at_iso,
        },
        idempotency_key_ref.current,
      )

      idempotency_key_ref.current = create_idempotency_key()
      set_amount_text('')
      set_received_at_input('')
      set_action_success(
        `Payment of ${format_taka(result.payment.amount)} recorded at ${result.payment.branch_name}. Receipt #: ${result.payment.receipt_number}`,
      )
      await load_student(student.id)
    } catch (err) {
      set_action_error(get_error_message(err))
    } finally {
      payment_lock_ref.current = false
      set_is_submitting_payment(false)
    }
  }

  async function handle_confirm_reversal(reason: string): Promise<void> {
    if (!reversal_target || !student) {
      return
    }

    set_reversal_error('')
    set_is_reversing(true)

    try {
      const result = await reverse_payment(reversal_target.id, {
        reason,
        branch_id: active_branch ? active_branch.id : null,
      })

      set_reversal_target(null)
      set_action_error('')
      set_action_success(
        `Payment receipt ${result.payment.receipt_number} (${format_taka(result.payment.amount)}) reversed.`,
      )
      await load_student(student.id)
    } catch (err) {
      set_reversal_error(get_error_message(err))
    } finally {
      set_is_reversing(false)
    }
  }

  if (is_loading) {
    return <p className="py-8 text-sm text-slate-600">Loading student ledger...</p>
  }

  if (load_error || !student) {
    return (
      <div className="space-y-4">
        <Alert_Banner kind="error" message={load_error || 'Student record not found.'} />
        <Link to="/students" className="inline-block text-sm font-semibold text-slate-900 underline">
          &larr; Back to Student List
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link to="/students" className="text-xs font-semibold uppercase tracking-wide text-slate-500 hover:text-slate-800">
            &larr; Back to Student List
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{student.name}</h1>
          <p className="text-sm text-slate-600">
            Mobile: <span className="font-mono font-medium text-slate-900">{student.mobile}</span> · Program:{' '}
            <span className="font-medium text-slate-900">{student.program_name}</span> · Enrolled at:{' '}
            <span className="font-medium text-slate-900">
              {student.branch_name} ({student.branch_code})
            </span>
          </p>
        </div>
        <div className="text-xs text-slate-500">
          Enrolled (Dhaka): {format_dhaka_datetime(student.created_at)}
        </div>
      </div>

      {action_error ? (
        <Alert_Banner kind="error" message={action_error} on_dismiss={() => set_action_error('')} />
      ) : null}

      {action_success ? (
        <Alert_Banner kind="success" message={action_success} on_dismiss={() => set_action_success('')} />
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Course Total Fee</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{format_taka(student.total_fee)}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">
            Discount ({student.discount_percent}%)
          </p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            -{format_taka(student.discount_amount)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Total Payable</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {format_taka(student.total_payable)}
          </p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase text-slate-500">Total Paid</p>
          <p className="mt-1 font-mono text-xl font-bold text-emerald-700">
            {format_taka(student.total_paid)}
          </p>
        </div>
        <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase text-amber-800">Current Due</p>
          <p className="mt-1 font-mono text-xl font-bold text-amber-950">{format_taka(student.due)}</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Enrolled Courses (Fee Snapshot)</h2>
          <table className="mt-3 w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Course Name</th>
                <th className="py-2 text-right">Fee at Enrollment</th>
              </tr>
            </thead>
            <tbody>
              {student.courses.map((course) => (
                <tr key={course.course_id} className="border-b border-slate-100">
                  <td className="py-2 pr-3 font-medium text-slate-900">{course.course_name}</td>
                  <td className="py-2 text-right font-mono text-slate-800">{format_taka(course.fee)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">টাকা নাও (Take Payment)</h2>
          <p className="mt-1 text-xs text-slate-600">
            Receipt will be issued under active branch:{' '}
            <span className="font-semibold text-slate-900">
              {active_branch ? `${active_branch.name} (${active_branch.code})` : 'None selected'}
            </span>
          </p>

          <form onSubmit={handle_take_payment} noValidate className="mt-4 space-y-4">
            <div>
              <label htmlFor="payment-amount" className="block text-sm font-medium text-slate-700">
                Amount (Integer Taka)
              </label>
              <input
                id="payment-amount"
                type="number"
                min={1}
                step={1}
                value={amount_text}
                onChange={(event) => set_amount_text(event.target.value)}
                placeholder={student.due > 0 ? `Max ${student.due} Tk` : '0 Tk due'}
                disabled={is_submitting_payment}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="payment-received-at" className="block text-sm font-medium text-slate-700">
                Payment Time (Optional — Asia/Dhaka, UTC+6)
              </label>
              <input
                id="payment-received-at"
                type="datetime-local"
                value={received_at_input}
                onChange={(event) => set_received_at_input(event.target.value)}
                disabled={is_submitting_payment}
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
              <p className="mt-1 text-xs text-slate-500">
                Leave blank to record current time. Future times are rejected.
              </p>
            </div>

            <button
              type="submit"
              disabled={is_submitting_payment || !active_branch}
              className="rounded-md bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {is_submitting_payment ? 'Processing Payment...' : 'টাকা নাও (Record Payment)'}
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-lg font-semibold text-slate-900">
          Payments &amp; Reversals ({student.payments.length})
        </h2>

        {student.payments.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No payments recorded for this student yet.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                  <th className="px-3 py-2.5">Receipt #</th>
                  <th className="px-3 py-2.5">Branch</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5">Received At (Dhaka)</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Reversal Details</th>
                  <th className="px-3 py-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {student.payments.map((payment) => (
                  <tr
                    key={payment.id}
                    className={
                      payment.is_reversed
                        ? 'border-b border-slate-100 bg-slate-50/70 text-slate-500'
                        : 'border-b border-slate-100'
                    }
                  >
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                      {payment.receipt_number}
                    </td>
                    <td className="px-3 py-2.5">
                      {payment.branch_name} ({payment.branch_code})
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                      {format_taka(payment.amount)}
                    </td>
                    <td className="px-3 py-2.5 text-xs">{format_dhaka_datetime(payment.received_at)}</td>
                    <td className="px-3 py-2.5">
                      {payment.is_reversed ? (
                        <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
                          Reversed
                        </span>
                      ) : (
                        <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      {payment.is_reversed ? (
                        <div>
                          <p className="font-medium text-slate-700">{payment.reversal_reason}</p>
                          <p className="text-slate-500">{format_dhaka_datetime(payment.reversed_at)}</p>
                        </div>
                      ) : (
                        '-'
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      {payment.is_reversed ? (
                        <span className="text-xs text-slate-400">Reversed</span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            set_reversal_error('')
                            set_reversal_target(payment)
                          }}
                          className="rounded border border-red-300 bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
                        >
                          Reverse
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {reversal_target ? (
        <Reversal_Modal
          payment={reversal_target}
          is_submitting={is_reversing}
          error_message={reversal_error}
          on_cancel={() => {
            if (!is_reversing) {
              set_reversal_target(null)
              set_reversal_error('')
            }
          }}
          on_confirm={handle_confirm_reversal}
        />
      ) : null}
    </div>
  )
}
