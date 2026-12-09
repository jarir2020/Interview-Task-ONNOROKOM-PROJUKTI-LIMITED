import { useEffect, useState } from 'react'
import { fetch_branch_due_report, get_error_message } from '../api/api_client'
import type { Branch_Due_Report_Response, Branch_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { format_taka } from '../utils/dhaka_time'

interface Due_Report_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

export function Due_Report_Page(props: Due_Report_Page_Props) {
  const [selected_branch_id, set_selected_branch_id] = useState('')
  const [report, set_report] = useState<Branch_Due_Report_Response | null>(null)
  const [is_loading, set_is_loading] = useState(false)
  const [error_message, set_error_message] = useState('')

  const effective_branch_id = selected_branch_id || props.active_branch_id

  useEffect(() => {
    if (effective_branch_id) {
      void load_report(effective_branch_id)
    }
  }, [effective_branch_id])

  async function load_report(target_branch_id: string): Promise<void> {
    set_is_loading(true)
    set_error_message('')
    try {
      const data = await fetch_branch_due_report(target_branch_id)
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
        <h1 className="text-2xl font-bold text-slate-900">Branch Due Report (By Program)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Total payable, paid, and outstanding due across all students enrolled at the selected branch.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="due-report-branch" className="block text-sm font-medium text-slate-700">
            Branch
          </label>
          <select
            id="due-report-branch"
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

        <button
          type="button"
          onClick={() => {
            if (effective_branch_id) {
              void load_report(effective_branch_id)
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
        <p className="text-sm text-slate-500">Loading due report...</p>
      ) : report ? (
        <>
          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Enrolled Students</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900">{report.total_students}</p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Total Payable</p>
              <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
                {format_taka(report.total_payable)}
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">Total Paid</p>
              <p className="mt-1 font-mono text-2xl font-bold text-emerald-700">
                {format_taka(report.total_paid)}
              </p>
            </div>
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
              <p className="text-xs font-semibold uppercase text-amber-800">Total Outstanding Due</p>
              <p className="mt-1 font-mono text-2xl font-bold text-amber-950">
                {format_taka(report.total_due)}
              </p>
            </div>
          </div>

          <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-lg font-semibold text-slate-900">
              Program Breakdown — {report.branch_name} ({report.branch_code})
            </h2>
            {report.programs.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No students enrolled at this branch yet.</p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                      <th className="px-3 py-2">Program</th>
                      <th className="px-3 py-2 text-right">Students</th>
                      <th className="px-3 py-2 text-right">Total Payable</th>
                      <th className="px-3 py-2 text-right">Total Paid</th>
                      <th className="px-3 py-2 text-right">Total Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.programs.map((item) => (
                      <tr key={item.program_id} className="border-b border-slate-100">
                        <td className="px-3 py-2 font-medium text-slate-900">{item.program_name}</td>
                        <td className="px-3 py-2 text-right font-mono">{item.student_count}</td>
                        <td className="px-3 py-2 text-right font-mono">{format_taka(item.total_payable)}</td>
                        <td className="px-3 py-2 text-right font-mono text-emerald-700">
                          {format_taka(item.total_paid)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-semibold text-amber-900">
                          {format_taka(item.total_due)}
                        </td>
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
