import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  create_branch,
  create_program,
  fetch_programs,
  get_error_message,
  update_course_fee,
} from '../api/api_client'
import type { Branch_Response, Create_Course_Input, Program_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { format_dhaka_datetime, format_taka } from '../utils/dhaka_time'

interface Setup_Page_Props {
  branches: Branch_Response[]
  on_branch_created: (branch: Branch_Response) => void
}

interface Course_Draft_Row {
  local_id: string
  name: string
  fee: string
}

export function Setup_Page(props: Setup_Page_Props) {
  const [branch_name, set_branch_name] = useState('')
  const [is_creating_branch, set_is_creating_branch] = useState(false)
  const branch_lock_ref = useRef(false)

  const [program_name, set_program_name] = useState('')
  const [course_rows, set_course_rows] = useState<Course_Draft_Row[]>([
    { local_id: 'row-1', name: '', fee: '' },
  ])
  const [is_creating_program, set_is_creating_program] = useState(false)
  const program_lock_ref = useRef(false)

  const [programs, set_programs] = useState<Program_Response[]>([])
  const [is_loading_programs, set_is_loading_programs] = useState(true)
  const [editing_fees, set_editing_fees] = useState<Record<string, string>>({})
  const [saving_course_id, set_saving_course_id] = useState<string>('')

  const [error_message, set_error_message] = useState('')
  const [success_message, set_success_message] = useState('')

  useEffect(() => {
    void load_programs()
  }, [])

  async function load_programs(): Promise<void> {
    set_is_loading_programs(true)
    try {
      const list = await fetch_programs()
      set_programs(list)

      const fee_map: Record<string, string> = {}
      for (const program of list) {
        for (const course of program.courses) {
          fee_map[course.id] = String(course.fee)
        }
      }
      set_editing_fees(fee_map)
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      set_is_loading_programs(false)
    }
  }

  async function handle_create_branch(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (branch_lock_ref.current || is_creating_branch) {
      return
    }

    const trimmed = branch_name.trim()
    if (!trimmed) {
      set_error_message('Please enter a branch name.')
      return
    }

    set_error_message('')
    set_success_message('')
    branch_lock_ref.current = true
    set_is_creating_branch(true)

    try {
      const created = await create_branch(trimmed)
      props.on_branch_created(created)
      set_branch_name('')
      set_success_message(`Branch "${created.name}" created with code ${created.code}.`)
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      branch_lock_ref.current = false
      set_is_creating_branch(false)
    }
  }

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
    if (program_lock_ref.current || is_creating_program) {
      return
    }

    const trimmed_program = program_name.trim()
    if (!trimmed_program) {
      set_error_message('Please enter a program name.')
      return
    }

    const parsed_courses: Create_Course_Input[] = []
    for (const row of course_rows) {
      const trimmed_course_name = row.name.trim()
      if (!trimmed_course_name) {
        set_error_message('Every course row must have a course name.')
        return
      }

      const fee_text = row.fee.trim()
      if (!/^\d+$/.test(fee_text)) {
        set_error_message(`Fee for course "${trimmed_course_name}" must be a whole number (integer Taka >= 0).`)
        return
      }

      parsed_courses.push({
        name: trimmed_course_name,
        fee: Number(fee_text),
      })
    }

    set_error_message('')
    set_success_message('')
    program_lock_ref.current = true
    set_is_creating_program(true)

    try {
      const created = await create_program({
        name: trimmed_program,
        courses: parsed_courses,
      })
      set_program_name('')
      set_course_rows([{ local_id: 'row-1', name: '', fee: '' }])
      await load_programs()
      set_success_message(`Program "${created.name}" created with ${created.courses.length} course(s).`)
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      program_lock_ref.current = false
      set_is_creating_program(false)
    }
  }

  async function handle_save_course_fee(course_id: string, course_name: string): Promise<void> {
    if (saving_course_id) {
      return
    }

    const raw_fee = (editing_fees[course_id] ?? '').trim()
    if (!/^\d+$/.test(raw_fee)) {
      set_error_message(`New fee for "${course_name}" must be a whole number (integer Taka >= 0).`)
      return
    }

    set_error_message('')
    set_success_message('')
    set_saving_course_id(course_id)

    try {
      const updated = await update_course_fee(course_id, Number(raw_fee))
      await load_programs()
      set_success_message(
        `Updated fee for "${updated.name}" to ${format_taka(updated.fee)}. Existing enrolled students remain unaffected.`,
      )
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      set_saving_course_id('')
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admin Setup</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage institute branches, training programs, courses, and current course fees.
        </p>
      </div>

      {error_message ? (
        <Alert_Banner kind="error" message={error_message} on_dismiss={() => set_error_message('')} />
      ) : null}

      {success_message ? (
        <Alert_Banner kind="success" message={success_message} on_dismiss={() => set_success_message('')} />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Create Branch</h2>
          <form onSubmit={handle_create_branch} noValidate className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              value={branch_name}
              onChange={(event) => set_branch_name(event.target.value)}
              placeholder="e.g., Dhaka Main Branch"
              disabled={is_creating_branch}
              className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={is_creating_branch}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_creating_branch ? 'Creating...' : 'Create Branch'}
            </button>
          </form>

          <div className="mt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Existing Branches ({props.branches.length})
            </h3>
            {props.branches.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">No branches yet. Create your first branch above.</p>
            ) : (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 pr-3">Branch Name</th>
                      <th className="py-2">Created (Dhaka)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {props.branches.map((branch) => (
                      <tr key={branch.id} className="border-b border-slate-100">
                        <td className="py-2 pr-3 font-mono font-semibold text-slate-800">{branch.code}</td>
                        <td className="py-2 pr-3 font-medium text-slate-900">{branch.name}</td>
                        <td className="py-2 text-xs text-slate-600">
                          {format_dhaka_datetime(branch.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-lg font-semibold text-slate-900">Create Program with Courses</h2>
          <form onSubmit={handle_create_program} noValidate className="mt-4 space-y-4">
            <div>
              <label htmlFor="program-name-input" className="block text-sm font-medium text-slate-700">
                Program Name
              </label>
              <input
                id="program-name-input"
                type="text"
                value={program_name}
                onChange={(event) => set_program_name(event.target.value)}
                placeholder='e.g., Web Development - Spring 2027 Batch'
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
                    placeholder={`Course ${index + 1} name (e.g., Frontend)`}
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
                    className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-36"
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

            <button
              type="submit"
              disabled={is_creating_program}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_creating_program ? 'Saving Program...' : 'Create Program'}
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Programs &amp; Current Course Fees</h2>
          <p className="text-xs text-slate-500">
            Changing a course fee only affects future admissions; existing student ledgers stay locked.
          </p>
        </div>

        {is_loading_programs ? (
          <p className="mt-4 text-sm text-slate-500">Loading programs...</p>
        ) : programs.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No programs created yet.</p>
        ) : (
          <div className="mt-4 space-y-4">
            {programs.map((program) => (
              <div key={program.id} className="rounded-md border border-slate-200 p-4">
                <h3 className="text-base font-semibold text-slate-900">{program.name}</h3>
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <th className="py-2 pr-3">Course</th>
                        <th className="py-2 pr-3">Current Fee</th>
                        <th className="py-2 pr-3">Update Fee (Tk)</th>
                        <th className="py-2">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {program.courses.map((course) => (
                        <tr key={course.id} className="border-b border-slate-100">
                          <td className="py-2 pr-3 font-medium text-slate-900">{course.name}</td>
                          <td className="py-2 pr-3 text-slate-700">{format_taka(course.fee)}</td>
                          <td className="py-2 pr-3">
                            <input
                              type="number"
                              min={0}
                              step={1}
                              aria-label={`Fee for ${course.name}`}
                              value={editing_fees[course.id] ?? String(course.fee)}
                              onChange={(event) => {
                                const value = event.target.value
                                set_editing_fees((prev) => ({ ...prev, [course.id]: value }))
                              }}
                              className="w-36 rounded-md border border-slate-300 px-2.5 py-1 text-sm focus:border-slate-500 focus:outline-none"
                            />
                          </td>
                          <td className="py-2">
                            <button
                              type="button"
                              disabled={saving_course_id === course.id}
                              onClick={() => void handle_save_course_fee(course.id, course.name)}
                              className="rounded-md border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
                            >
                              {saving_course_id === course.id ? 'Updating...' : 'Update Fee'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
