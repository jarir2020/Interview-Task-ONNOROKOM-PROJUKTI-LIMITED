import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import {
  create_program,
  delete_course,
  delete_program,
  fetch_programs,
  get_error_message,
  update_course,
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

interface Course_Draft_Row {
  local_id: string
  name: string
  fee: string
}

interface Course_Table_Row {
  course_id: string
  program_id: string
  program_name: string
  course_name: string
  fee: number
  updated_at: string
}

const course_export_columns: Export_Column<Course_Table_Row>[] = [
  { label: 'Program', get_value: (row) => row.program_name },
  { label: 'Course', get_value: (row) => row.course_name },
  { label: 'Fee (Tk)', get_value: (row) => (row.fee === 0 ? 'Free' : row.fee) },
  { label: 'Updated At (Dhaka)', get_value: (row) => format_dhaka_datetime(row.updated_at) },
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

  const [editing_course, set_editing_course] = useState<Course_Table_Row | null>(null)
  const [edit_course_name, set_edit_course_name] = useState('')
  const [edit_course_fee, set_edit_course_fee] = useState('')
  const [is_updating_course, set_is_updating_course] = useState(false)
  const [edit_course_error, set_edit_course_error] = useState('')
  const edit_course_lock_ref = useRef(false)

  const [deleting_course, set_deleting_course] = useState<Course_Table_Row | null>(null)
  const [is_deleting_course, set_is_deleting_course] = useState(false)
  const [delete_course_error, set_delete_course_error] = useState('')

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
  const flat_courses: Course_Table_Row[] = []
  for (const program of programs) {
    for (const course of program.courses) {
      const matches =
        !trimmed_search ||
        program.name.toLowerCase().includes(trimmed_search) ||
        course.name.toLowerCase().includes(trimmed_search)

      if (matches) {
        flat_courses.push({
          course_id: course.id,
          program_id: program.id,
          program_name: program.name,
          course_name: course.name,
          fee: course.fee,
          updated_at: course.updated_at,
        })
      }
    }
  }

  const columns: Table_Column<Course_Table_Row>[] = [
    {
      key: 'program_name',
      label: 'Program',
      sortable: true,
      sort_value: (row) => row.program_name,
      render: (row) => <span className="font-medium text-slate-900">{row.program_name}</span>,
    },
    {
      key: 'course_name',
      label: 'Course',
      sortable: true,
      sort_value: (row) => row.course_name,
      render: (row) => <span className="text-slate-800">{row.course_name}</span>,
    },
    {
      key: 'fee',
      label: 'Current Fee',
      align: 'right',
      sortable: true,
      sort_value: (row) => row.fee,
      render: (row) => <Course_Fee_Label fee={row.fee} bold />,
    },
    {
      key: 'updated_at',
      label: 'Updated (Dhaka)',
      sortable: true,
      sort_value: (row) => new Date(row.updated_at).getTime(),
      render: (row) => (
        <span className="text-xs text-slate-600">{format_dhaka_datetime(row.updated_at)}</span>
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
        if (row.local_id !== local_id) {
          return row
        }
        if (field === 'name') {
          return { ...row, name: value }
        }
        return { ...row, fee: value }
      }),
    )
  }

  async function handle_create_program(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (create_lock_ref.current || is_creating_program) {
      return
    }

    const trimmed_program = program_name.trim()
    if (!trimmed_program) {
      set_create_error('Program name is required.')
      return
    }

    const parsed_courses: Create_Course_Input[] = []
    for (const row of course_rows) {
      const trimmed_course = row.name.trim()
      if (!trimmed_course) {
        set_create_error('Every course row must have a course name.')
        return
      }

      const fee_text = row.fee.trim()
      if (!/^\d+$/.test(fee_text)) {
        set_create_error(`Fee for "${trimmed_course}" must be a whole number (integer Taka >= 0).`)
        return
      }

      parsed_courses.push({
        name: trimmed_course,
        fee: Number(fee_text),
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

    const trimmed = edit_program_name.trim()
    if (!trimmed) {
      set_edit_program_error('Program name is required.')
      return
    }

    set_edit_program_error('')
    edit_program_lock_ref.current = true
    set_is_updating_program(true)

    try {
      const updated = await update_program(editing_program.id, trimmed)
      set_editing_program(null)
      await load_programs()
      set_success_message(`Program renamed to "${updated.name}".`)
    } catch (err) {
      set_edit_program_error(get_error_message(err))
    } finally {
      edit_program_lock_ref.current = false
      set_is_updating_program(false)
    }
  }

  async function handle_confirm_delete_program(): Promise<void> {
    if (!deleting_program) {
      return
    }

    set_delete_program_error('')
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
      set_is_deleting_program(false)
    }
  }

  async function handle_edit_course(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!editing_course || edit_course_lock_ref.current || is_updating_course) {
      return
    }

    const trimmed_name = edit_course_name.trim()
    if (!trimmed_name) {
      set_edit_course_error('Course name is required.')
      return
    }

    const trimmed_fee = edit_course_fee.trim()
    if (!/^\d+$/.test(trimmed_fee)) {
      set_edit_course_error('Course fee must be a whole number (integer Taka >= 0).')
      return
    }

    set_edit_course_error('')
    edit_course_lock_ref.current = true
    set_is_updating_course(true)

    try {
      const updated = await update_course(editing_course.course_id, {
        name: trimmed_name,
        fee: Number(trimmed_fee),
      })
      set_editing_course(null)
      await load_programs()
      set_success_message(
        `Updated "${updated.name}" (${format_course_fee(updated.fee)}). Existing enrolled student snapshots remain unchanged.`,
      )
    } catch (err) {
      set_edit_course_error(get_error_message(err))
    } finally {
      edit_course_lock_ref.current = false
      set_is_updating_course(false)
    }
  }

  async function handle_confirm_delete_course(): Promise<void> {
    if (!deleting_course) {
      return
    }

    set_delete_course_error('')
    set_is_deleting_course(true)
    try {
      await delete_course(deleting_course.course_id)
      const deleted_name = deleting_course.course_name
      set_deleting_course(null)
      await load_programs()
      set_success_message(`Course "${deleted_name}" deleted.`)
    } catch (err) {
      set_delete_course_error(get_error_message(err))
    } finally {
      set_is_deleting_course(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Programs &amp; Courses</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage programs and course fees. Updating a course affects future admissions only.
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
        rows={flat_courses}
        get_row_key={(row) => row.course_id}
        is_loading={is_loading}
        initial_sort_key="program_name"
        initial_sort_dir="asc"
        empty_message="No courses match your search. Click Create Program to add one."
        render_toolbar={(sorted_rows) => (
          <Crud_Toolbar
            left_controls={
              <input
                type="text"
                value={search_text}
                onChange={(event) => set_search_text(event.target.value)}
                placeholder="Search by program or course name..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-80"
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
                title: 'Programs & Courses Catalog',
                file_base_name: 'programs-courses-report',
                columns: course_export_columns,
                rows: sorted_rows,
              })
            }
            on_export_excel={() =>
              export_table_to_excel({
                title: 'Programs & Courses Catalog',
                file_base_name: 'programs-courses-report',
                columns: course_export_columns,
                rows: sorted_rows,
              })
            }
          />
        )}
        render_actions={(row) => (
          <>
            <button
              type="button"
              aria-label={`Edit course ${row.course_name}`}
              onClick={() => {
                set_edit_course_error('')
                set_edit_course_name(row.course_name)
                set_edit_course_fee(String(row.fee))
                set_editing_course(row)
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              aria-label={`Delete course ${row.course_name}`}
              onClick={() => {
                set_delete_course_error('')
                set_deleting_course(row)
              }}
              className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </button>
          </>
        )}
      />

      {programs.length > 0 ? (
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-base font-semibold text-slate-900">Programs Summary ({programs.length})</h2>
          <div className="mt-3 divide-y divide-slate-100">
            {programs.map((program) => (
              <div
                key={program.id}
                className="flex flex-col gap-2 py-2.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{program.name}</p>
                  <p className="text-xs text-slate-500">{program.courses.length} course(s)</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`Edit program ${program.name}`}
                    onClick={() => {
                      set_edit_program_error('')
                      set_edit_program_name(program.name)
                      set_editing_program(program)
                    }}
                    className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span>Rename Program</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete program ${program.name}`}
                    onClick={() => {
                      set_delete_program_error('')
                      set_deleting_program(program)
                    }}
                    className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete Program</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <Modal_Dialog
        title="Create Program with Courses"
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
              value={program_name}
              onChange={(event) => set_program_name(event.target.value)}
              placeholder="e.g., Web Development - Spring 2027 Batch"
              disabled={is_creating_program}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-700">Courses &amp; Fees (Integer Taka)</span>
              <button
                type="button"
                onClick={handle_add_course_row}
                className="rounded border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                + Add Course
              </button>
            </div>

            {course_rows.map((row, index) => (
              <div key={row.local_id} className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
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
                  placeholder="Fee (Tk)"
                  disabled={is_creating_program}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-32"
                />
                {course_rows.length > 1 ? (
                  <button
                    type="button"
                    onClick={() => handle_remove_course_row(row.local_id)}
                    className="rounded-md border border-red-200 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
          </div>

          {create_error ? (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {create_error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_creating_program}
              onClick={() => set_is_create_open(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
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
        title="Edit Program"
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
              value={edit_program_name}
              onChange={(event) => set_edit_program_name(event.target.value)}
              disabled={is_updating_program}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          {edit_program_error ? (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {edit_program_error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_updating_program}
              onClick={() => set_editing_program(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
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

      <Modal_Dialog
        title="Edit Course"
        is_open={editing_course !== null}
        disable_close={is_updating_course}
        on_close={() => set_editing_course(null)}
      >
        <form onSubmit={handle_edit_course} noValidate className="space-y-4">
          <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            Program: <span className="font-semibold text-slate-900">{editing_course?.program_name}</span>.
            Changes apply to future admissions only; existing student fee snapshots remain unchanged.
          </p>

          <div>
            <label htmlFor="edit-course-name" className="block text-sm font-medium text-slate-700">
              Course Name
            </label>
            <input
              id="edit-course-name"
              type="text"
              value={edit_course_name}
              onChange={(event) => set_edit_course_name(event.target.value)}
              disabled={is_updating_course}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-course-fee" className="block text-sm font-medium text-slate-700">
              Course Fee (Integer Taka)
            </label>
            <input
              id="edit-course-fee"
              type="number"
              min={0}
              step={1}
              value={edit_course_fee}
              onChange={(event) => set_edit_course_fee(event.target.value)}
              disabled={is_updating_course}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          {edit_course_error ? (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {edit_course_error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_updating_course}
              onClick={() => set_editing_course(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={is_updating_course}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_updating_course ? 'Saving...' : 'Save Changes'}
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

      <Confirm_Delete_Modal
        is_open={deleting_course !== null}
        title="Delete Course"
        item_label={deleting_course ? `${deleting_course.course_name} (${deleting_course.program_name})` : ''}
        description="Courses referenced by existing student enrollments or the last course in a program cannot be deleted."
        is_deleting={is_deleting_course}
        error_message={delete_course_error}
        on_cancel={() => set_deleting_course(null)}
        on_confirm={handle_confirm_delete_course}
      />
    </div>
  )
}
