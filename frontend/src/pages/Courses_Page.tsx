import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  add_course_to_program,
  delete_course,
  fetch_programs,
  get_error_message,
  update_course,
} from '../api/api_client'
import type { Program_Response } from '../api/types'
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
  parse_and_validate_course_fee,
  validate_required_text,
} from '../utils/validators'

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

export function Courses_Page() {
  const [search_params, set_search_params] = useSearchParams()
  const selected_program_filter = search_params.get('program_id') ?? ''

  const [programs, set_programs] = useState<Program_Response[]>([])
  const [is_loading, set_is_loading] = useState(true)
  const [search_text, set_search_text] = useState('')
  const [error_message, set_error_message] = useState('')
  const [success_message, set_success_message] = useState('')

  const [is_add_open, set_is_add_open] = useState(false)
  const [add_program_id, set_add_program_id] = useState('')
  const [add_course_name, set_add_course_name] = useState('')
  const [add_course_fee, set_add_course_fee] = useState('')
  const [is_adding_course, set_is_adding_course] = useState(false)
  const [add_course_error, set_add_course_error] = useState('')
  const add_course_lock_ref = useRef(false)

  const [editing_course, set_editing_course] = useState<Course_Table_Row | null>(null)
  const [edit_course_name, set_edit_course_name] = useState('')
  const [edit_course_fee, set_edit_course_fee] = useState('')
  const [is_updating_course, set_is_updating_course] = useState(false)
  const [edit_course_error, set_edit_course_error] = useState('')
  const edit_course_lock_ref = useRef(false)

  const [deleting_course, set_deleting_course] = useState<Course_Table_Row | null>(null)
  const [is_deleting_course, set_is_deleting_course] = useState(false)
  const [delete_course_error, set_delete_course_error] = useState('')
  const delete_course_lock_ref = useRef(false)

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

  function handle_change_program_filter(next_program_id: string): void {
    if (next_program_id) {
      set_search_params({ program_id: next_program_id })
    } else {
      set_search_params({})
    }
  }

  const trimmed_search = search_text.trim().toLowerCase()
  const flat_courses: Course_Table_Row[] = []
  for (const program of programs) {
    if (selected_program_filter && program.id !== selected_program_filter) {
      continue
    }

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

  function open_add_course_modal(): void {
    if (programs.length === 0) {
      set_error_message('Please create a program on the Programs page before adding courses.')
      return
    }

    let default_program_id = programs[0].id
    if (selected_program_filter && programs.some((p) => p.id === selected_program_filter)) {
      default_program_id = selected_program_filter
    }

    set_add_course_error('')
    set_add_program_id(default_program_id)
    set_add_course_name('')
    set_add_course_fee('')
    set_is_add_open(true)
  }

  async function handle_add_course(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (add_course_lock_ref.current || is_adding_course) {
      return
    }

    if (!add_program_id) {
      set_add_course_error('Please select a target program.')
      return
    }

    const name_error = validate_required_text(
      add_course_name,
      'Course name',
      MAX_COURSE_NAME_LENGTH,
    )
    if (name_error) {
      set_add_course_error(name_error)
      return
    }

    const trimmed_name = add_course_name.trim()
    const target_program = programs.find((p) => p.id === add_program_id)
    if (
      target_program &&
      target_program.courses.some(
        (c) => c.name.trim().toLowerCase() === trimmed_name.toLowerCase(),
      )
    ) {
      set_add_course_error(
        `A course named "${trimmed_name}" already exists in "${target_program.name}".`,
      )
      return
    }

    const fee_check = parse_and_validate_course_fee(add_course_fee)
    if (fee_check.error) {
      set_add_course_error(fee_check.error)
      return
    }

    set_add_course_error('')
    add_course_lock_ref.current = true
    set_is_adding_course(true)

    try {
      const created = await add_course_to_program(add_program_id, {
        name: trimmed_name,
        fee: fee_check.value,
      })
      set_is_add_open(false)
      await load_programs()
      set_error_message('')
      const program_label = target_program ? target_program.name : 'program'
      set_success_message(
        `Added course "${created.name}" (${format_course_fee(created.fee)}) to "${program_label}".`,
      )
    } catch (err) {
      set_add_course_error(get_error_message(err))
    } finally {
      add_course_lock_ref.current = false
      set_is_adding_course(false)
    }
  }

  async function handle_edit_course(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!editing_course || edit_course_lock_ref.current || is_updating_course) {
      return
    }

    const name_error = validate_required_text(
      edit_course_name,
      'Course name',
      MAX_COURSE_NAME_LENGTH,
    )
    if (name_error) {
      set_edit_course_error(name_error)
      return
    }

    const trimmed_name = edit_course_name.trim()
    const parent_program = programs.find((p) => p.id === editing_course.program_id)
    if (
      parent_program &&
      parent_program.courses.some(
        (c) =>
          c.id !== editing_course.course_id &&
          c.name.trim().toLowerCase() === trimmed_name.toLowerCase(),
      )
    ) {
      set_edit_course_error(
        `Another course named "${trimmed_name}" already exists in "${parent_program.name}".`,
      )
      return
    }

    const fee_check = parse_and_validate_course_fee(edit_course_fee)
    if (fee_check.error) {
      set_edit_course_error(fee_check.error)
      return
    }

    set_edit_course_error('')
    edit_course_lock_ref.current = true
    set_is_updating_course(true)

    try {
      const updated = await update_course(editing_course.course_id, {
        name: trimmed_name,
        fee: fee_check.value,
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
    if (!deleting_course || delete_course_lock_ref.current || is_deleting_course) {
      return
    }

    set_delete_course_error('')
    delete_course_lock_ref.current = true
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
      delete_course_lock_ref.current = false
      set_is_deleting_course(false)
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Courses</h1>
          <p className="mt-1 text-sm text-slate-600">
            Introduce new courses into existing programs, update course names or fees (0 = Free), or remove unused courses.
          </p>
        </div>
        <Link
          to="/setup/programs"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
        >
          Manage Programs
        </Link>
      </div>

      {!is_loading && programs.length === 0 ? (
        <Alert_Banner
          kind="warning"
          message="No programs exist yet. Create a program on the Programs page first before adding standalone courses."
        />
      ) : null}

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
        empty_message="No courses match your filters. Click Add Course to introduce a new course."
        render_toolbar={(sorted_rows) => (
          <Crud_Toolbar
            left_controls={
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={search_text}
                  onChange={(event) => set_search_text(event.target.value)}
                  placeholder="Search by course or program name..."
                  className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-64"
                />
                <select
                  aria-label="Filter by Program"
                  value={selected_program_filter}
                  onChange={(event) => handle_change_program_filter(event.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-slate-500 focus:outline-none"
                >
                  <option value="">All Programs ({programs.length})</option>
                  {programs.map((program) => (
                    <option key={program.id} value={program.id}>
                      {program.name}
                    </option>
                  ))}
                </select>
              </div>
            }
            create_label="Add Course"
            on_create_click={open_add_course_modal}
            export_disabled={sorted_rows.length === 0}
            on_export_pdf={() =>
              export_table_to_pdf({
                title: 'Program Courses & Fees',
                file_base_name: 'courses-directory',
                columns: course_export_columns,
                rows: sorted_rows,
              })
            }
            on_export_excel={() =>
              export_table_to_excel({
                title: 'Program Courses',
                file_base_name: 'courses-directory',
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

      <Modal_Dialog
        title="Add Course to Program"
        is_open={is_add_open}
        disable_close={is_adding_course}
        on_close={() => set_is_add_open(false)}
      >
        <form onSubmit={handle_add_course} noValidate className="space-y-4">
          <div>
            <label htmlFor="add-course-program" className="block text-sm font-medium text-slate-700">
              Program
            </label>
            <select
              id="add-course-program"
              value={add_program_id}
              onChange={(event) => set_add_program_id(event.target.value)}
              disabled={is_adding_course}
              className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            >
              {programs.map((program) => (
                <option key={program.id} value={program.id}>
                  {program.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="add-course-name" className="block text-sm font-medium text-slate-700">
              Course Name
            </label>
            <input
              id="add-course-name"
              type="text"
              maxLength={MAX_COURSE_NAME_LENGTH}
              value={add_course_name}
              onChange={(event) => set_add_course_name(event.target.value)}
              placeholder="e.g., System Design"
              disabled={is_adding_course}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="add-course-fee" className="block text-sm font-medium text-slate-700">
              Course Fee (Integer Taka — 0 = Free)
            </label>
            <input
              id="add-course-fee"
              type="number"
              min={0}
              step={1}
              value={add_course_fee}
              onChange={(event) => set_add_course_fee(event.target.value)}
              placeholder="e.g., 5000 (or 0 for Free)"
              disabled={is_adding_course}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          {add_course_error ? <Alert_Banner kind="error" message={add_course_error} /> : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_adding_course}
              onClick={() => set_is_add_open(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={is_adding_course}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_adding_course ? 'Saving...' : 'Save Course'}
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
          <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Program: <span className="font-semibold">{editing_course?.program_name}</span>. Updating a
            course name or fee applies only to future enrollments; existing student fee snapshots stay frozen.
          </div>

          <div>
            <label htmlFor="edit-course-name" className="block text-sm font-medium text-slate-700">
              Course Name
            </label>
            <input
              id="edit-course-name"
              type="text"
              maxLength={MAX_COURSE_NAME_LENGTH}
              value={edit_course_name}
              onChange={(event) => set_edit_course_name(event.target.value)}
              disabled={is_updating_course}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="edit-course-fee" className="block text-sm font-medium text-slate-700">
              Course Fee (Integer Taka — 0 = Free)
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

          {edit_course_error ? <Alert_Banner kind="error" message={edit_course_error} /> : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_updating_course}
              onClick={() => set_editing_course(null)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60"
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
