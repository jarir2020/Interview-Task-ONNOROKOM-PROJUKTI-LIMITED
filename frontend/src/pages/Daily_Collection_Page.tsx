import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetch_daily_collection, get_error_message } from '../api/api_client'
import type {
  Branch_Response,
  Collection_Payment_Line,
  Collection_Reversal_Line,
  Daily_Collection_Response,
} from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Crud_Toolbar } from '../components/Crud_Toolbar'
import { Data_Table } from '../components/Data_Table'
import type { Table_Column } from '../components/Data_Table'
import { Export_Dropdown } from '../components/Export_Dropdown'
import { format_dhaka_datetime, format_taka, get_today_dhaka_date } from '../utils/dhaka_time'
import { export_table_to_excel, export_table_to_pdf } from '../utils/export_table'
import type { Export_Column } from '../utils/export_table'

interface Daily_Collection_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

const payment_line_export_columns: Export_Column<Collection_Payment_Line>[] = [
  { label: 'Receipt #', get_value: (line) => line.receipt_number },
  { label: 'Student', get_value: (line) => line.student_name },
  { label: 'Mobile', get_value: (line) => line.student_mobile },
  { label: 'Amount (Tk)', get_value: (line) => line.amount },
  { label: 'Received At (Dhaka)', get_value: (line) => format_dhaka_datetime(line.received_at) },
  {
    label: 'Status Note',
    get_value: (line) =>
      line.is_reversed ? `Reversed later (${format_dhaka_datetime(line.reversed_at)})` : 'Active',
  },
]

const reversal_line_export_columns: Export_Column<Collection_Reversal_Line>[] = [
  { label: 'Receipt #', get_value: (line) => line.receipt_number },
  { label: 'Student', get_value: (line) => line.student_name },
  { label: 'Mobile', get_value: (line) => line.student_mobile },
  { label: 'Reversed Amount (Tk)', get_value: (line) => line.amount },
  { label: 'Original Payment (Dhaka)', get_value: (line) => format_dhaka_datetime(line.original_received_at) },
  { label: 'Reversed At (Dhaka)', get_value: (line) => format_dhaka_datetime(line.reversed_at) },
  { label: 'Reason', get_value: (line) => line.reversal_reason },
]

export function Daily_Collection_Page(props: Daily_Collection_Page_Props) {
  const [selected_branch_id, set_selected_branch_id] = useState('')
  const [date_value, set_date_value] = useState(() => get_today_dhaka_date())
  const [report, set_report] = useState<Daily_Collection_Response | null>(null)
  const [is_loading, set_is_loading] = useState(false)
  const [error_message, set_error_message] = useState('')

  const effective_branch_id = selected_branch_id || props.active_branch_id

  useEffect(() => {
    if (effective_branch_id && date_value) {
      void load_report(effective_branch_id, date_value)
    }
  }, [effective_branch_id, date_value])

  async function load_report(target_branch_id: string, target_date: string): Promise<void> {
    set_is_loading(true)
    set_error_message('')
    try {
      const data = await fetch_daily_collection(target_branch_id, target_date)
      set_report(data)
    } catch (err) {
      set_error_message(get_error_message(err))
      set_report(null)
    } finally {
      set_is_loading(false)
    }
  }

  const payment_columns: Table_Column<Collection_Payment_Line>[] = [
    {
      key: 'receipt_number',
      label: 'Receipt #',
      sortable: true,
      sort_value: (row) => row.receipt_number,
      render: (row) => <span className="font-mono font-semibold text-slate-900">{row.receipt_number}</span>,
    },
    {
      key: 'student_name',
      label: 'Student',
      sortable: true,
      sort_value: (row) => row.student_name,
      render: (row) => (
        <Link to={`/students/${row.student_id}`} className="font-medium text-slate-900 underline">
          {row.student_name}
        </Link>
      ),
    },
    {
      key: 'student_mobile',
      label: 'Mobile',
      sortable: true,
      sort_value: (row) => row.student_mobile,
      render: (row) => <span className="font-mono text-slate-700">{row.student_mobile}</span>,
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.amount,
      render: (row) => (
        <span className="font-mono font-semibold text-emerald-700">{format_taka(row.amount)}</span>
      ),
    },
    {
      key: 'received_at',
      label: 'Received At (Dhaka)',
      sortable: true,
      sort_value: (row) => new Date(row.received_at).getTime(),
      render: (row) => <span className="text-xs text-slate-600">{format_dhaka_datetime(row.received_at)}</span>,
    },
    {
      key: 'note',
      label: 'Note',
      sortable: false,
      render: (row) => (
        <span className="text-xs text-slate-600">
          {row.is_reversed
            ? `Reversed later (${format_dhaka_datetime(row.reversed_at)})`
            : 'Active'}
        </span>
      ),
    },
  ]

  const reversal_columns: Table_Column<Collection_Reversal_Line>[] = [
    {
      key: 'receipt_number',
      label: 'Receipt #',
      sortable: true,
      sort_value: (row) => row.receipt_number,
      render: (row) => <span className="font-mono font-semibold text-slate-900">{row.receipt_number}</span>,
    },
    {
      key: 'student_name',
      label: 'Student',
      sortable: true,
      sort_value: (row) => row.student_name,
      render: (row) => (
        <Link to={`/students/${row.student_id}`} className="font-medium text-slate-900 underline">
          {row.student_name}
        </Link>
      ),
    },
    {
      key: 'amount',
      label: 'Amount',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.amount,
      render: (row) => (
        <span className="font-mono font-semibold text-red-700">-{format_taka(row.amount)}</span>
      ),
    },
    {
      key: 'original_received_at',
      label: 'Original Payment (Dhaka)',
      sortable: true,
      sort_value: (row) => new Date(row.original_received_at).getTime(),
      render: (row) => (
        <span className="text-xs text-slate-600">{format_dhaka_datetime(row.original_received_at)}</span>
      ),
    },
    {
      key: 'reversed_at',
      label: 'Reversed At (Dhaka)',
      sortable: true,
      sort_value: (row) => new Date(row.reversed_at).getTime(),
      render: (row) => <span className="text-xs text-slate-600">{format_dhaka_datetime(row.reversed_at)}</span>,
    },
    {
      key: 'reversal_reason',
      label: 'Reason',
      sortable: false,
      render: (row) => <span className="text-xs text-slate-800">{row.reversal_reason}</span>,
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Daily Collection Report (দৈনিক collection)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Daily cash reconciliation calculated using Bangladesh standard day boundaries (Asia/Dhaka, UTC+6).
        </p>
      </div>

      <Crud_Toolbar
        left_controls={
          <div className="flex flex-1 flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1">
              <label htmlFor="collection-branch-select" className="block text-xs font-semibold uppercase text-slate-600">
                Branch
              </label>
              <select
                id="collection-branch-select"
                value={effective_branch_id}
                onChange={(event) => set_selected_branch_id(event.target.value)}
                disabled={props.branches.length === 0}
                className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              >
                {props.branches.length === 0 ? (
                  <option value="">No branches available</option>
                ) : (
                  props.branches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.name} ({branch.code})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="collection-date-input" className="block text-xs font-semibold uppercase text-slate-600">
                Dhaka Date (YYYY-MM-DD)
              </label>
              <input
                id="collection-date-input"
                type="date"
                value={date_value}
                onChange={(event) => set_date_value(event.target.value)}
                className="mt-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                if (effective_branch_id && date_value) {
                  void load_report(effective_branch_id, date_value)
                }
              }}
              disabled={!effective_branch_id || is_loading}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              Refresh
            </button>
          </div>
        }
        export_disabled={!report || report.payments.length === 0}
        on_export_pdf={() => {
          if (!report) {
            return
          }
          export_table_to_pdf({
            title: `Daily Collection — ${report.branch_name} (${report.branch_code})`,
            subtitle: `Date: ${report.date} (Asia/Dhaka) | Collected: ${format_taka(report.total_collected)} | Reversed: ${format_taka(report.total_reversed)} | Net: ${format_taka(report.net_collection)}`,
            file_base_name: `daily-collection-${report.branch_code}-${report.date}`,
            columns: payment_line_export_columns,
            rows: report.payments,
          })
        }}
        on_export_excel={() => {
          if (!report) {
            return Promise.resolve()
          }
          return export_table_to_excel({
            title: `Collection ${report.branch_code} ${report.date}`,
            file_base_name: `daily-collection-${report.branch_code}-${report.date}`,
            columns: payment_line_export_columns,
            rows: report.payments,
          })
        }}
      />

      {error_message ? (
        <Alert_Banner kind="error" message={error_message} on_dismiss={() => set_error_message('')} />
      ) : null}

      {is_loading ? (
        <p className="text-sm text-slate-500">Loading collection report...</p>
      ) : report ? (
        <>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Total Collected ({report.payment_count} payments)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
                {format_taka(report.total_collected)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Total Reversed ({report.reversal_count} reversals)
              </p>
              <p className="mt-1 font-mono text-2xl font-bold text-red-700">
                -{format_taka(report.total_reversed)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-300 bg-slate-900 p-4 text-white">
              <p className="text-xs font-semibold uppercase text-slate-300">Net Cash Collection</p>
              <p className="mt-1 font-mono text-2xl font-bold">{format_taka(report.net_collection)}</p>
            </div>
          </div>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Payments Received on {report.date}
            </h2>
            <Data_Table
              columns={payment_columns}
              rows={report.payments}
              get_row_key={(row) => row.payment_id}
              initial_sort_key="received_at"
              initial_sort_dir="asc"
              empty_message="No payments received on this date."
            />
          </section>

          <section className="space-y-3">
            <Data_Table
              columns={reversal_columns}
              rows={report.reversals}
              get_row_key={(row) => row.payment_id}
              initial_sort_key="reversed_at"
              initial_sort_dir="asc"
              empty_message="No reversals counted on this date."
              render_toolbar={(sorted_reversals) => (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">
                    Reversals Processed on {report.date} (Original Branch: {report.branch_name})
                  </h2>
                  <Export_Dropdown
                    disabled={sorted_reversals.length === 0}
                    on_export_pdf={() =>
                      export_table_to_pdf({
                        title: `Daily Reversals — ${report.branch_name} (${report.branch_code})`,
                        subtitle: `Date: ${report.date} (Asia/Dhaka) | Total Reversed: ${format_taka(report.total_reversed)}`,
                        file_base_name: `daily-reversals-${report.branch_code}-${report.date}`,
                        columns: reversal_line_export_columns,
                        rows: sorted_reversals,
                      })
                    }
                    on_export_excel={() =>
                      export_table_to_excel({
                        title: `Reversals ${report.branch_code} ${report.date}`,
                        file_base_name: `daily-reversals-${report.branch_code}-${report.date}`,
                        columns: reversal_line_export_columns,
                        rows: sorted_reversals,
                      })
                    }
                  />
                </div>
              )}
            />
          </section>
        </>
      ) : null}
    </div>
  )
}
