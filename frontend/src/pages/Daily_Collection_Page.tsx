import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetch_daily_collection, get_error_message } from '../api/api_client'
import type { Branch_Response, Daily_Collection_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { format_dhaka_datetime, format_taka, get_today_dhaka_date } from '../utils/dhaka_time'

interface Daily_Collection_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Daily Collection Report (দৈনিক collection)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Daily cash reconciliation calculated using Bangladesh standard day boundaries (Asia/Dhaka, UTC+6).
        </p>
      </div>

      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="collection-branch-select" className="block text-sm font-medium text-slate-700">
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
          <label htmlFor="collection-date-input" className="block text-sm font-medium text-slate-700">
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

          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-lg font-semibold text-slate-900">
              Payments Received on {report.date}
            </h2>
            {report.payments.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No payments received on this date.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                      <th className="px-3 py-2">Receipt #</th>
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2">Mobile</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Received At (Dhaka)</th>
                      <th className="px-3 py-2">Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.payments.map((line) => (
                      <tr key={line.payment_id} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                          {line.receipt_number}
                        </td>
                        <td className="px-3 py-2">
                          <Link
                            to={`/students/${line.student_id}`}
                            className="font-medium text-slate-900 underline"
                          >
                            {line.student_name}
                          </Link>
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700">{line.student_mobile}</td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-emerald-700">
                          {format_taka(line.amount)}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {format_dhaka_datetime(line.received_at)}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {line.is_reversed
                            ? `Reversed later (${format_dhaka_datetime(line.reversed_at)})`
                            : 'Active'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-lg font-semibold text-slate-900">
              Reversals Processed on {report.date} (Original Branch: {report.branch_name})
            </h2>
            {report.reversals.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No reversals counted on this date.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                      <th className="px-3 py-2">Receipt #</th>
                      <th className="px-3 py-2">Student</th>
                      <th className="px-3 py-2 text-right">Amount</th>
                      <th className="px-3 py-2">Original Payment (Dhaka)</th>
                      <th className="px-3 py-2">Reversed At (Dhaka)</th>
                      <th className="px-3 py-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.reversals.map((line) => (
                      <tr key={line.payment_id} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                          {line.receipt_number}
                        </td>
                        <td className="px-3 py-2">
                          <Link
                            to={`/students/${line.student_id}`}
                            className="font-medium text-slate-900 underline"
                          >
                            {line.student_name}
                          </Link>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-red-700">
                          -{format_taka(line.amount)}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {format_dhaka_datetime(line.original_received_at)}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-600">
                          {format_dhaka_datetime(line.reversed_at)}
                        </td>
                        <td className="px-3 py-2 text-xs text-slate-800">{line.reversal_reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
