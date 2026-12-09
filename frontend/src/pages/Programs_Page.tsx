import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { BookOpen, Pencil, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  create_program,
  delete_program,
  fetch_programs,
  get_error_message,
  update_program,
} from '../api/api_client'
import type { Create_Course_Input, Program_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Confirm_Delete_Modal } from '../components/Confirm_Delete_Modal'
import { Course_Fee_Label } from '../components/Course_Fee_Label'
import { Crud_Toolbar } from '../components/Crud_Toolbar'
import { Data_Table } from '../components/Data_Table'
import type { Table_Column } from '../components/Data_Table'
import { Modal_Dialog } from '../components/Modal_Dialog'
import { format_course_fee, format_dhaka_datetime } from '../utils/dhaka_time'
import { export_table_to_excel, export_table_to_pdf } from '../utils/export_table'
import type { Export_Column } from '../utils/export_table'
import {
  MAX_COURSE_NAME_LENGTH,
  MAX_PROGRAM_NAME_LENGTH,
  parse_and_validate_course_fee,
  validate_required_text,
} from '../utils/validators'

interface Course_Draft_Row {
  local_id: string
  name: string
  fee: string
}

const program_export_columns: Export_Column<Program_Response>[] = [
  { label: 'Program Name', get_value: (p) => p.name },
  { label: 'Courses Count', get_value: (p) => p.courses.length },
  {
    label: 'Courses',
    get_value: (p) => p.courses.map((c) => `${c.name} (${format_course_fee(c.fee)})`).join(', '),
  },
  { label: 'Created At (Dhaka)', get_value: (p) => format_dhaka_datetime(p.created_at) },
]

export function Programs_Page() {
  const [programs, set_programs] = useState<Program_Response[]>([])
  const [is_loading, set_is_loading] = useState(true)
  const [search_text, set_search_text] = useState('')
  const [error_message, set_error_message] = useState('')
  const [success_message, set_success_message] = useState('')

  const [is_create_open, set_is_create_open] = useState(false)
  const [program_name, set_program_name] = useState('')
  const [course_rows, set_course_rows] = useState<Course_Draft_Row[]>([
    { local_id: 'row-1', name: '', fee: '' },
  ])
  const [is_creating_program, set_is_creating_program] = useState(false)
  const [create_error, set_create_error] = useState('')
  const create_lock_ref = useRef(false)

  const [editing_program, set_editing_program] = useState<Program_Response | null>(null)
  const [edit_program_name, set_edit_program_name] = useState('')
  const [is_updating_program, set_is_updating_program] = useState(false)
  const [edit_program_error, set_edit_program_error] = useState('')
  const edit_program_lock_ref = useRef(false)

  const [deleting_program, set_deleting_program] = useState<Program_Response | null>(null)
  const [is_deleting_program, set_is_deleting_program] = useState(false)
  const [delete_program_error, set_delete_program_error] = useState('')
  const delete_program_lock_ref = useRef(false)

  useEffect(() => {
    void load_programs()
  }, [])

  async function load_programs(): Promise<void> {
    set_is_loading(true)
    try {
      const list = await fetch_programs()
      set_programs(list)
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      set_is_loading(false)
    }
  }

  const trimmed_search = search_text.trim().toLowerCase()
  const filtered_programs = programs.filter((program) => {
    if (!trimmed_search) {
      return true
    }
    if (program.name.toLowerCase().includes(trimmed_search)) {
      return true
    }
    for (const course of program.courses) {
      if (course.name.toLowerCase().includes(trimmed_search)) {
        return true
      }
    }
    return false
  })

  const columns: Table_Column<Program_Response>[] = [
    {
      key: 'name',
      label: 'Program Name',
      sortable: true,
      sort_value: (row) => row.name,
      render: (row) => <span className="font-semibold text-slate-900">{row.name}</span>,
    },
    {
      key: 'courses',
      label: 'Courses',
      sortable: true,
      sort_value: (row) => row.courses.length,
      render: (row) => (
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-500">{row.courses.length} course(s)</p>
          <div className="flex flex-wrap gap-1.5">
            {row.courses.map((course) => (
              <span
                key={course.id}
                className="inline-flex items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs text-slate-700"
              >
                <span>{course.name}</span>
                <Course_Fee_Label fee={course.fee} />
              </span>
            ))}
          </div>
        </div>
      ),
    },
    {
      key: 'created_at',
      label: 'Created (Dhaka)',
      sortable: true,
      sort_value: (row) => new Date(row.created_at).getTime(),
      render: (row) => (
        <span className="text-xs text-slate-600">{format_dhaka_datetime(row.created_at)}</span>
      ),
    },
  ]

  function handle_add_course_row(): void {
    const next_id = `row-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    set_course_rows((prev) => [...prev, { local_id: next_id, name: '', fee: '' }])
  }

  function handle_remove_course_row(local_id: string): void {
    if (course_rows.length <= 1) {
      return
    }
    set_course_rows((prev) => prev.filter((row) => row.local_id !== local_id))
  }

  function handle_change_course_row(local_id: string, field: 'name' | 'fee', value: string): void {
    set_course_rows((prev) =>
      prev.map((row) => {
        if (row.local_id === local_id) {
          return { ...row, [field]: value }
        }
        return row
      }),
    )
  }

  async function handle_create_program(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (create_lock_ref.current || is_creating_program) {
      return
    }

    const name_error = validate_required_text(
      program_name,
      'Program name',
      MAX_PROGRAM_NAME_LENGTH,
    )
    if (name_error) {
      set_create_error(name_error)
      return
    }

    const trimmed_program = program_name.trim()
    const duplicate_program = programs.some(
      (p) => p.name.trim().toLowerCase() === trimmed_program.toLowerCase(),
    )
    if (duplicate_program) {
      set_create_error(`A program named "${trimmed_program}" already exists.`)
      return
    }

    if (course_rows.length === 0) {
      set_create_error('Add at least one initial course for the new program.')
      return
    }

    const parsed_courses: Create_Course_Input[] = []
    const seen_course_names = new Set<string>()
    for (const row of course_rows) {
      const course_name_error = validate_required_text(
        row.name,
        'Course name',
        MAX_COURSE_NAME_LENGTH,
      )
      if (course_name_error) {
        set_create_error(course_name_error)
        return
      }

      const trimmed_course = row.name.trim()
      const lower_course = trimmed_course.toLowerCase()
      if (seen_course_names.has(lower_course)) {
        set_create_error(`Duplicate initial course name "${trimmed_course}" in this program.`)
        return
      }
      seen_course_names.add(lower_course)

      const fee_check = parse_and_validate_course_fee(row.fee, trimmed_course)
      if (fee_check.error) {
        set_create_error(fee_check.error)
        return
      }

      parsed_courses.push({
        name: trimmed_course,
        fee: fee_check.value,
      })
    }

    set_create_error('')
    create_lock_ref.current = true
    set_is_creating_program(true)

    try {
      const created = await create_program({
        name: trimmed_program,
        courses: parsed_courses,
      })
      set_is_create_open(false)
      set_program_name('')
      set_course_rows([{ local_id: 'row-1', name: '', fee: '' }])
      await load_programs()
      set_error_message('')
      set_success_message(`Program "${created.name}" created with ${created.courses.length} course(s).`)
    } catch (err) {
      set_create_error(get_error_message(err))
    } finally {
      create_lock_ref.current = false
      set_is_creating_program(false)
    }
  }

  async function handle_edit_program(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!editing_program || edit_program_lock_ref.current || is_updating_program) {
      return
    }

    const name_error = validate_required_text(
      edit_program_name,
      'Program name',
      MAX_PROGRAM_NAME_LENGTH,
    )
    if (name_error) {
      set_edit_program_error(name_error)
      return
    }

    const trimmed_name = edit_program_name.trim()
    const duplicate_program = programs.some(
      (p) =>
        p.id !== editing_program.id &&
        p.name.trim().toLowerCase() === trimmed_name.toLowerCase(),
    )
    if (duplicate_program) {
      set_edit_program_error(`A program named "${trimmed_name}" already exists.`)
      return
    }

    set_edit_program_error('')
    edit_program_lock_ref.current = true
    set_is_updating_program(true)

    try {
      const updated = await update_program(editing_program.id, trimmed_name)
      set_editing_program(null)
      await load_programs()
      set_success_message(`Renamed program to "${updated.name}".`)
    } catch (err) {
      set_edit_program_error(get_error_message(err))
    } finally {
      edit_program_lock_ref.current = false
      set_is_updating_program(false)
    }
  }

  async function handle_confirm_delete_program(): Promise<void> {
    if (!deleting_program || delete_program_lock_ref.current || is_deleting_program) {
      return
    }

    set_delete_program_error('')
    delete_program_lock_ref.current = true
    set_is_deleting_program(true)
    try {
      await delete_program(deleting_program.id)
      const deleted_name = deleting_program.name
      set_deleting_program(null)
      await load_programs()
      set_success_message(`Program "${deleted_name}" deleted.`)
    } catch (err) {
      set_delete_program_error(get_error_message(err))
    } finally {
      delete_program_lock_ref.current = false
      set_is_deleting_program(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Programs</h1>
        <p className="mt-1 text-sm text-slate-600">
          Create training programs with initial courses, rename programs, or manage a program&apos;s courses.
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
        rows={filtered_programs}
        get_row_key={(row) => row.id}
        is_loading={is_loading}
        initial_sort_key="name"
        initial_sort_dir="asc"
        empty_message="No programs match your search. Click Create Program to add one."
        render_toolbar={(sorted_rows) => (
          <Crud_Toolbar
            left_controls={
              <input
                type="text"
                value={search_text}
                onChange={(event) => set_search_text(event.target.value)}
                placeholder="Search by program or course name..."
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-72"
              />
            }
            create_label="Create Program"
            on_create_click={() => {
              set_create_error('')
              set_program_name('')
              set_course_rows([{ local_id: 'row-1', name: '', fee: '' }])
              set_is_create_open(true)
            }}
            export_disabled={sorted_rows.length === 0}
            on_export_pdf={() =>
              export_table_to_pdf({
                title: 'Programs Directory',
                file_base_name: 'programs-directory',
                columns: program_export_columns,
                rows: sorted_rows,
              })
            }
            on_export_excel={() =>
              export_table_to_excel({
                title: 'Programs Directory',
                file_base_name: 'programs-directory',
                columns: program_export_columns,
                rows: sorted_rows,
              })
            }
          />
        )}
        render_actions={(row) => (
          <>
            <Link
              to={`/setup/courses?program_id=${row.id}`}
              aria-label={`Manage courses for ${row.name}`}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Courses</span>
            </Link>
            <button
              type="button"
              aria-label={`Edit program ${row.name}`}
              onClick={() => {
                set_edit_program_error('')
                set_edit_program_name(row.name)
                set_editing_program(row)
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              aria-label={`Delete program ${row.name}`}
              onClick={() => {
                set_delete_program_error('')
                set_deleting_program(row)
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
        title="Create Program with Initial Courses"
        is_open={is_create_open}
        disable_close={is_creating_program}
        on_close={() => set_is_create_open(false)}
      >
        <form onSubmit={handle_create_program} noValidate className="space-y-4">
          <div>
            <label htmlFor="modal-program-name" className="block text-sm font-medium text-slate-700">
              Program Name
            </label>
            <input
              id="modal-program-name"
              type="text"
              maxLength={MAX_PROGRAM_NAME_LENGTH}
              value={program_name}
              onChange={(event) => set_program_name(event.target.value)}
              placeholder="e.g., Web Development - Spring 2027 Batch"
              disabled={is_creating_program}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">
                Initial Courses &amp; Fees (0 = Free)
              </span>
              <button
                type="button"
                onClick={handle_add_course_row}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                + Add Row
              </button>
            </div>

            {course_rows.map((row, index) => (
              <div key={row.local_id} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  maxLength={MAX_COURSE_NAME_LENGTH}
                  value={row.name}
                  onChange={(event) => handle_change_course_row(row.local_id, 'name', event.target.value)}
                  placeholder={`Course ${index + 1} name`}
                  disabled={is_creating_program}
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={row.fee}
                  onChange={(event) => handle_change_course_row(row.local_id, 'fee', event.target.value)}
                  placeholder="Fee (Tk, 0 = Free)"
                  disabled={is_creating_program}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-40"
                />
                {course_rows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => handle_remove_course_row(row.local_id)}
                    className="rounded border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {create_error ? <Alert_Banner kind="error" message={create_error} /> : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_creating_program}
              onClick={() => set_is_create_open(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={is_creating_program}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_creating_program ? 'Saving...' : 'Save Program'}
            </button>
          </div>
        </form>
      </Modal_Dialog>

      <Modal_Dialog
        title="Rename Program"
        is_open={editing_program !== null}
        disable_close={is_updating_program}
        on_close={() => set_editing_program(null)}
      >
        <form onSubmit={handle_edit_program} noValidate className="space-y-4">
          <div>
            <label htmlFor="edit-program-name" className="block text-sm font-medium text-slate-700">
              Program Name
            </label>
            <input
              id="edit-program-name"
              type="text"
              maxLength={MAX_PROGRAM_NAME_LENGTH}
              value={edit_program_name}
              onChange={(event) => set_edit_program_name(event.target.value)}
              disabled={is_updating_program}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          {edit_program_error ? <Alert_Banner kind="error" message={edit_program_error} /> : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_updating_program}
              onClick={() => set_editing_program(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={is_updating_program}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_updating_program ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal_Dialog>

      <Confirm_Delete_Modal
        is_open={deleting_program !== null}
        title="Delete Program"
        item_label={deleting_program?.name ?? ''}
        description="Only programs with zero enrolled students can be deleted."
        is_deleting={is_deleting_program}
        error_message={delete_program_error}
        on_cancel={() => set_deleting_program(null)}
        on_confirm={handle_confirm_delete_program}
      />
    </div>
  )
}
