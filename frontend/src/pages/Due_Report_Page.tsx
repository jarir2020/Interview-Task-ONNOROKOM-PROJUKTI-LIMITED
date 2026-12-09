import { useEffect, useState } from 'react'
import { fetch_branch_due_report, get_error_message } from '../api/api_client'
import type {
  Branch_Due_Report_Response,
  Branch_Response,
  Program_Due_Item,
} from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Crud_Toolbar } from '../components/Crud_Toolbar'
import { Data_Table } from '../components/Data_Table'
import type { Table_Column } from '../components/Data_Table'
import { format_taka } from '../utils/dhaka_time'
import { export_table_to_excel, export_table_to_pdf } from '../utils/export_table'
import type { Export_Column } from '../utils/export_table'

interface Due_Report_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

const due_export_columns: Export_Column<Program_Due_Item>[] = [
  { label: 'Program', get_value: (item) => item.program_name },
  { label: 'Students', get_value: (item) => item.student_count },
  { label: 'Total Payable (Tk)', get_value: (item) => item.total_payable },
  { label: 'Total Paid (Tk)', get_value: (item) => item.total_paid },
  { label: 'Total Due (Tk)', get_value: (item) => item.total_due },
]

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

  const columns: Table_Column<Program_Due_Item>[] = [
    {
      key: 'program_name',
      label: 'Program',
      sortable: true,
      sort_value: (row) => row.program_name,
      render: (row) => <span className="font-medium text-slate-900">{row.program_name}</span>,
    },
    {
      key: 'student_count',
      label: 'Students',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.student_count,
      render: (row) => <span className="font-mono">{row.student_count}</span>,
    },
    {
      key: 'total_payable',
      label: 'Total Payable',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.total_payable,
      render: (row) => <span className="font-mono">{format_taka(row.total_payable)}</span>,
    },
    {
      key: 'total_paid',
      label: 'Total Paid',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.total_paid,
      render: (row) => <span className="font-mono text-emerald-700">{format_taka(row.total_paid)}</span>,
    },
    {
      key: 'total_due',
      label: 'Total Due',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.total_due,
      render: (row) => (
        <span className="font-mono font-semibold text-amber-900">{format_taka(row.total_due)}</span>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Branch Due Report (By Program)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Total payable, paid, and outstanding due across all students enrolled at the selected branch.
        </p>
      </div>

      {error_message ? (
        <Alert_Banner kind="error" message={error_message} on_dismiss={() => set_error_message('')} />
      ) : null}

      <Data_Table
        columns={columns}
        rows={report?.programs ?? []}
        get_row_key={(row) => row.program_id}
        is_loading={is_loading}
        initial_sort_key="total_due"
        initial_sort_dir="desc"
        empty_message="No students enrolled at this branch yet."
        render_toolbar={(sorted_rows) => (
          <div className="space-y-4">
            <Crud_Toolbar
              left_controls={
                <div className="flex flex-1 flex-wrap items-end gap-3">
                  <div className="min-w-[220px] flex-1">
                    <label htmlFor="due-report-branch" className="block text-xs font-semibold uppercase text-slate-600">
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
              }
              export_disabled={!report || sorted_rows.length === 0}
              on_export_pdf={() => {
                if (!report) {
                  return
                }
                export_table_to_pdf({
                  title: `Branch Due Report — ${report.branch_name} (${report.branch_code})`,
                  subtitle: `Students: ${report.total_students} | Payable: ${format_taka(report.total_payable)} | Paid: ${format_taka(report.total_paid)} | Total Due: ${format_taka(report.total_due)}`,
                  file_base_name: `branch-due-report-${report.branch_code}`,
                  columns: due_export_columns,
                  rows: sorted_rows,
                })
              }}
              on_export_excel={() => {
                if (!report) {
                  return Promise.resolve()
                }
                return export_table_to_excel({
                  title: `Due Report ${report.branch_code}`,
                  file_base_name: `branch-due-report-${report.branch_code}`,
                  columns: due_export_columns,
                  rows: sorted_rows,
                })
              }}
            />

            {report ? (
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
            ) : null}
          </div>
        )}
      />
    </div>
  )
}
