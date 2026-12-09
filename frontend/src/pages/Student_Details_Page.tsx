import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { RotateCcw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import {
  fetch_student_detail,
  get_error_message,
  record_payment,
  reverse_payment,
} from '../api/api_client'
import type {
  Branch_Response,
  Enrolled_Course_Snapshot,
  Payment_Item_Response,
  Student_Detail_Response,
} from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Course_Fee_Label } from '../components/Course_Fee_Label'
import { Data_Table } from '../components/Data_Table'
import type { Table_Column } from '../components/Data_Table'
import { Export_Dropdown } from '../components/Export_Dropdown'
import { Reversal_Modal } from '../components/Reversal_Modal'
import {
  create_idempotency_key,
  dhaka_local_input_to_iso,
  format_dhaka_datetime,
  format_taka,
} from '../utils/dhaka_time'
import { export_table_to_excel, export_table_to_pdf } from '../utils/export_table'
import type { Export_Column } from '../utils/export_table'
import { parse_and_validate_payment_amount } from '../utils/validators'

interface Student_Details_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

const payment_export_columns: Export_Column<Payment_Item_Response>[] = [
  { label: 'Receipt #', get_value: (p) => p.receipt_number },
  { label: 'Branch', get_value: (p) => `${p.branch_name} (${p.branch_code})` },
  { label: 'Amount (Tk)', get_value: (p) => p.amount },
  { label: 'Received At (Dhaka)', get_value: (p) => format_dhaka_datetime(p.received_at) },
  { label: 'Status', get_value: (p) => (p.is_reversed ? 'Reversed' : 'Active') },
  { label: 'Reversal Reason', get_value: (p) => p.reversal_reason ?? '' },
  { label: 'Reversed At (Dhaka)', get_value: (p) => format_dhaka_datetime(p.reversed_at) },
]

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

    const amount_check = parse_and_validate_payment_amount(amount_text, student.due)
    if (amount_check.error) {
      set_action_error(amount_check.error)
      return
    }

    const parsed_amount = amount_check.value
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

  const course_columns: Table_Column<Enrolled_Course_Snapshot>[] = [
    {
      key: 'course_name',
      label: 'Course Name',
      sortable: true,
      sort_value: (row) => row.course_name,
      render: (row) => <span className="font-medium text-slate-900">{row.course_name}</span>,
    },
    {
      key: 'fee',
      label: 'Fee at Enrollment',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.fee,
      render: (row) => <Course_Fee_Label fee={row.fee} />,
    },
  ]

  const payment_columns: Table_Column<Payment_Item_Response>[] = [
    {
      key: 'receipt_number',
      label: 'Receipt #',
      sortable: true,
      sort_value: (row) => row.receipt_number,
      render: (row) => <span className="font-mono font-semibold text-slate-900">{row.receipt_number}</span>,
    },
    {
      key: 'branch_name',
      label: 'Branch',
      sortable: true,
      sort_value: (row) => row.branch_name,
      render: (row) => (
        <span>
          {row.branch_name} ({row.branch_code})
        </span>
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.amount,
      render: (row) => <span className="font-mono font-semibold text-slate-900">{format_taka(row.amount)}</span>,
    },
    {
      key: 'received_at',
      label: 'Received At (Dhaka)',
      sortable: true,
      sort_value: (row) => new Date(row.received_at).getTime(),
      render: (row) => <span className="text-xs">{format_dhaka_datetime(row.received_at)}</span>,
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      sort_value: (row) => (row.is_reversed ? 'Reversed' : 'Active'),
      render: (row) =>
        row.is_reversed ? (
          <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">
            Reversed
          </span>
        ) : (
          <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">
            Active
          </span>
        ),
    },
    {
      key: 'reversal',
      label: 'Reversal Details',
      sortable: false,
      render: (row) =>
        row.is_reversed ? (
          <div className="text-xs">
            <p className="font-medium text-slate-700">{row.reversal_reason}</p>
            <p className="text-slate-500">{format_dhaka_datetime(row.reversed_at)}</p>
          </div>
        ) : (
          <span className="text-xs text-slate-400">-</span>
        ),
    },
  ]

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
        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-900">Enrolled Courses (Fee Snapshot)</h2>
          <Data_Table
            columns={course_columns}
            rows={student.courses}
            get_row_key={(row) => row.course_id}
            initial_sort_key="course_name"
            initial_sort_dir="asc"
            empty_message="No courses recorded."
          />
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

      <section className="space-y-3">
        <Data_Table
          columns={payment_columns}
          rows={student.payments}
          get_row_key={(row) => row.id}
          initial_sort_key="received_at"
          initial_sort_dir="desc"
          empty_message="No payments recorded for this student yet."
          row_class_name={(row) => (row.is_reversed ? 'bg-slate-50/80 text-slate-500' : '')}
          render_toolbar={(sorted_rows) => (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Payments &amp; Reversals ({student.payments.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Payments cannot be edited or deleted; mistakes must be reversed.
                </p>
              </div>
              <Export_Dropdown
                disabled={sorted_rows.length === 0}
                on_export_pdf={() =>
                  export_table_to_pdf({
                    title: `Payment Ledger — ${student.name}`,
                    subtitle: `Mobile: ${student.mobile} | Payable: ${format_taka(student.total_payable)} | Due: ${format_taka(student.due)}`,
                    file_base_name: `student-ledger-${student.mobile}`,
                    columns: payment_export_columns,
                    rows: sorted_rows,
                  })
                }
                on_export_excel={() =>
                  export_table_to_excel({
                    title: `Payment Ledger - ${student.name}`,
                    file_base_name: `student-ledger-${student.mobile}`,
                    columns: payment_export_columns,
                    rows: sorted_rows,
                  })
                }
              />
            </div>
          )}
          render_actions={(payment) =>
            payment.is_reversed ? (
              <span className="text-xs text-slate-400">Reversed</span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  set_reversal_error('')
                  set_reversal_target(payment)
                }}
                className="inline-flex items-center gap-1 rounded border border-red-300 bg-white px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Reverse</span>
              </button>
            )
          }
        />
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
