import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Eye, Pencil, Trash2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import {
  delete_student,
  fetch_students,
  get_error_message,
  update_student,
} from '../api/api_client'
import type { Student_Summary_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Confirm_Delete_Modal } from '../components/Confirm_Delete_Modal'
import { Crud_Toolbar } from '../components/Crud_Toolbar'
import { Data_Table } from '../components/Data_Table'
import type { Table_Column } from '../components/Data_Table'
import { Modal_Dialog } from '../components/Modal_Dialog'
import { format_taka } from '../utils/dhaka_time'
import { export_table_to_excel, export_table_to_pdf } from '../utils/export_table'
import type { Export_Column } from '../utils/export_table'
import {
  MAX_MOBILE_LENGTH,
  MAX_STUDENT_NAME_LENGTH,
  validate_mobile_number,
  validate_required_text,
} from '../utils/validators'

const student_export_columns: Export_Column<Student_Summary_Response>[] = [
  { label: 'Student Name', get_value: (s) => s.name },
  { label: 'Mobile', get_value: (s) => s.mobile },
  { label: 'Branch', get_value: (s) => `${s.branch_name} (${s.branch_code})` },
  { label: 'Program', get_value: (s) => s.program_name },
  { label: 'Total Payable (Tk)', get_value: (s) => s.total_payable },
  { label: 'Total Paid (Tk)', get_value: (s) => s.total_paid },
  { label: 'Due (Tk)', get_value: (s) => s.due },
]

export function Student_List_Page() {
  const navigate = useNavigate()
  const [search_text, set_search_text] = useState('')
  const [students, set_students] = useState<Student_Summary_Response[]>([])
  const [is_loading, set_is_loading] = useState(true)
  const [error_message, set_error_message] = useState('')
  const [success_message, set_success_message] = useState('')

  const [editing_student, set_editing_student] = useState<Student_Summary_Response | null>(null)
  const [edit_name, set_edit_name] = useState('')
  const [edit_mobile, set_edit_mobile] = useState('')
  const [is_updating, set_is_updating] = useState(false)
  const [edit_error, set_edit_error] = useState('')
  const edit_lock_ref = useRef(false)

  const [deleting_student, set_deleting_student] = useState<Student_Summary_Response | null>(null)
  const [is_deleting, set_is_deleting] = useState(false)
  const [delete_error, set_delete_error] = useState('')
  const delete_lock_ref = useRef(false)

  useEffect(() => {
    void load_students('')
  }, [])

  async function load_students(query: string): Promise<void> {
    set_is_loading(true)
    set_error_message('')
    try {
      const list = await fetch_students(query)
      set_students(list)
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      set_is_loading(false)
    }
  }

  function handle_search_submit(event: FormEvent): void {
    event.preventDefault()
    void load_students(search_text)
  }

  function handle_clear_search(): void {
    set_search_text('')
    void load_students('')
  }

  async function handle_edit_submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!editing_student || edit_lock_ref.current || is_updating) {
      return
    }

    const name_error = validate_required_text(
      edit_name,
      'Student name',
      MAX_STUDENT_NAME_LENGTH,
    )
    if (name_error) {
      set_edit_error(name_error)
      return
    }

    const mobile_error = validate_mobile_number(edit_mobile)
    if (mobile_error) {
      set_edit_error(mobile_error)
      return
    }

    const trimmed_name = edit_name.trim()
    const trimmed_mobile = edit_mobile.trim()

    set_edit_error('')
    edit_lock_ref.current = true
    set_is_updating(true)

    try {
      const updated = await update_student(editing_student.id, {
        name: trimmed_name,
        mobile: trimmed_mobile,
      })
      set_editing_student(null)
      await load_students(search_text)
      set_success_message(`Updated student "${updated.name}".`)
    } catch (err) {
      set_edit_error(get_error_message(err))
    } finally {
      edit_lock_ref.current = false
      set_is_updating(false)
    }
  }

  async function handle_confirm_delete(): Promise<void> {
    if (!deleting_student || delete_lock_ref.current || is_deleting) {
      return
    }

    set_delete_error('')
    delete_lock_ref.current = true
    set_is_deleting(true)
    try {
      await delete_student(deleting_student.id)
      const deleted_name = deleting_student.name
      set_deleting_student(null)
      await load_students(search_text)
      set_success_message(`Deleted student enrollment "${deleted_name}".`)
    } catch (err) {
      set_delete_error(get_error_message(err))
    } finally {
      delete_lock_ref.current = false
      set_is_deleting(false)
    }
  }

  const columns: Table_Column<Student_Summary_Response>[] = [
    {
      key: 'name',
      label: 'Student',
      sortable: true,
      sort_value: (row) => row.name,
      render: (row) => (
        <Link to={`/students/${row.id}`} className="font-medium text-slate-900 underline decoration-slate-300 hover:decoration-slate-900">
          {row.name}
        </Link>
      ),
    },
    {
      key: 'mobile',
      label: 'Mobile',
      sortable: true,
      sort_value: (row) => row.mobile,
      render: (row) => <span className="font-mono text-slate-700">{row.mobile}</span>,
    },
    {
      key: 'branch_name',
      label: 'Branch',
      sortable: true,
      sort_value: (row) => row.branch_name,
      render: (row) => (
        <span className="text-slate-700">
          {row.branch_name} ({row.branch_code})
        </span>
      ),
    },
    {
      key: 'program_name',
      label: 'Program',
      sortable: true,
      sort_value: (row) => row.program_name,
      render: (row) => <span className="text-slate-700">{row.program_name}</span>,
    },
    {
      key: 'total_payable',
      label: 'Payable',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.total_payable,
      render: (row) => <span className="font-mono text-slate-900">{format_taka(row.total_payable)}</span>,
    },
    {
      key: 'total_paid',
      label: 'Paid',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.total_paid,
      render: (row) => <span className="font-mono text-emerald-700">{format_taka(row.total_paid)}</span>,
    },
    {
      key: 'due',
      label: 'Due',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.due,
      render: (row) => (
        <span
          className={
            row.due > 0
              ? 'rounded bg-amber-100 px-2 py-0.5 font-mono font-semibold text-amber-900'
              : 'rounded bg-emerald-100 px-2 py-0.5 font-mono font-semibold text-emerald-800'
          }
        >
          {format_taka(row.due)}
        </span>
      ),
    },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Student List (Student তালিকা)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Search students by name or mobile number, sort columns, export reports, or open full payment ledgers.
        </p>
      </div>

      {error_message ? (
        <Alert_Banner kind="error" message={error_message} on_dismiss={() => set_error_message('')} />
      ) : null}

      {success_message ? (
        <Alert_Banner kind="success" message={success_message} on_dismiss={() => set_success_message('')} />
      ) : null}

      <Data_Table
        columns={columns}
        rows={students}
        get_row_key={(row) => row.id}
        is_loading={is_loading}
        empty_message="No students found matching your criteria."
        render_toolbar={(sorted_rows) => (
          <Crud_Toolbar
            left_controls={
              <form onSubmit={handle_search_submit} className="flex flex-1 flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={search_text}
                  onChange={(event) => set_search_text(event.target.value)}
                  placeholder="Search by student name or mobile number..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-72"
                />
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Search
                </button>
                {search_text ? (
                  <button
                    type="button"
                    onClick={handle_clear_search}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Clear
                  </button>
                ) : null}
              </form>
            }
            create_label="New Admission"
            on_create_click={() => navigate('/admission')}
            export_disabled={sorted_rows.length === 0}
            on_export_pdf={() =>
              export_table_to_pdf({
                title: 'Student Fee & Due Directory',
                file_base_name: 'students-due-report',
                columns: student_export_columns,
                rows: sorted_rows,
              })
            }
            on_export_excel={() =>
              export_table_to_excel({
                title: 'Student Fee & Due Directory',
                file_base_name: 'students-due-report',
                columns: student_export_columns,
                rows: sorted_rows,
              })
            }
          />
        )}
        render_actions={(row) => (
          <>
            <Link
              to={`/students/${row.id}`}
              aria-label={`View details for ${row.name}`}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Details</span>
            </Link>
            <button
              type="button"
              aria-label={`Edit student ${row.name}`}
              onClick={() => {
                set_edit_error('')
                set_edit_name(row.name)
                set_edit_mobile(row.mobile)
                set_editing_student(row)
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              aria-label={`Delete student ${row.name}`}
              onClick={() => {
                set_delete_error('')
                set_deleting_student(row)
              }}
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </>
        )}
      />

      <Modal_Dialog
        title="Edit Student Details"
        is_open={editing_student !== null}
        disable_close={is_updating}
        on_close={() => set_editing_student(null)}
      >
        <form onSubmit={handle_edit_submit} noValidate className="space-y-4">
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Program: <span className="font-semibold text-slate-900">{editing_student?.program_name}</span>.
            Course fees, discount, and payable amounts remain frozen from enrollment.
          </p>

          <div>
            <label htmlFor="edit-student-name" className="block text-sm font-medium text-slate-700">
              Student Name
            </label>
            <input
              id="edit-student-name"
              type="text"
              maxLength={MAX_STUDENT_NAME_LENGTH}
              value={edit_name}
              onChange={(event) => set_edit_name(event.target.value)}
              disabled={is_updating}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-student-mobile" className="block text-sm font-medium text-slate-700">
              Mobile Number
            </label>
            <input
              id="edit-student-mobile"
              type="text"
              maxLength={MAX_MOBILE_LENGTH}
              value={edit_mobile}
              onChange={(event) => set_edit_mobile(event.target.value)}
              disabled={is_updating}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          {edit_error ? (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {edit_error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_updating}
              onClick={() => set_editing_student(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={is_updating}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_updating ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal_Dialog>

      <Confirm_Delete_Modal
        is_open={deleting_student !== null}
        title="Delete Student Enrollment"
        item_label={deleting_student ? `${deleting_student.name} (${deleting_student.mobile})` : ''}
        description="Only enrollments with zero payment receipts can be deleted. Students with payment or reversal history are protected for audit."
        is_deleting={is_deleting}
        error_message={delete_error}
        on_cancel={() => set_deleting_student(null)}
        on_confirm={handle_confirm_delete}
      />
    </div>
  )
}
