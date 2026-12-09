import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { enroll_student, fetch_programs, get_error_message } from '../api/api_client'
import type { Branch_Response, Program_Response, Student_Detail_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Course_Fee_Label } from '../components/Course_Fee_Label'
import { calculate_discount_preview, format_taka } from '../utils/dhaka_time'
import {
  MAX_MOBILE_LENGTH,
  MAX_STUDENT_NAME_LENGTH,
  parse_and_validate_discount_percent,
  validate_mobile_number,
  validate_required_text,
} from '../utils/validators'

interface Admission_Page_Props {
  branches: Branch_Response[]
  active_branch_id: string
}

export function Admission_Page(props: Admission_Page_Props) {
  const [programs, set_programs] = useState<Program_Response[]>([])
  const [is_loading, set_is_loading] = useState(true)

  const [student_name, set_student_name] = useState('')
  const [mobile, set_mobile] = useState('')
  const [selected_program_id, set_selected_program_id] = useState('')
  const [selected_course_ids, set_selected_course_ids] = useState<string[]>([])
  const [discount_percent_text, set_discount_percent_text] = useState('0')

  const [is_submitting, set_is_submitting] = useState(false)
  const submit_lock_ref = useRef(false)
  const [error_message, set_error_message] = useState('')
  const [enrolled_student, set_enrolled_student] = useState<Student_Detail_Response | null>(null)

  useEffect(() => {
    void load_programs()
  }, [])

  async function load_programs(): Promise<void> {
    set_is_loading(true)
    try {
      const list = await fetch_programs()
      set_programs(list)
      if (list.length > 0) {
        set_selected_program_id(list[0].id)
      }
    } catch (err) {
      set_error_message(get_error_message(err))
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

  let selected_program: Program_Response | null = null
  for (const program of programs) {
    if (program.id === selected_program_id) {
      selected_program = program
      break
    }
  }

  function handle_program_change(program_id: string): void {
    set_selected_program_id(program_id)
    set_selected_course_ids([])
  }

  function handle_toggle_course(course_id: string): void {
    set_selected_course_ids((prev) => {
      if (prev.includes(course_id)) {
        return prev.filter((id) => id !== course_id)
      }
      return [...prev, course_id]
    })
  }

  let preview_total_fee = 0
  if (selected_program) {
    for (const course of selected_program.courses) {
      if (selected_course_ids.includes(course.id)) {
        preview_total_fee += course.fee
      }
    }
  }

  const live_discount_check = parse_and_validate_discount_percent(discount_percent_text)
  const preview_calc = calculate_discount_preview(
    preview_total_fee,
    live_discount_check.error ? 0 : live_discount_check.value,
  )

  async function handle_submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (submit_lock_ref.current || is_submitting) {
      return
    }

    if (!active_branch) {
      set_error_message('Please select or create a branch first on the Branches page.')
      return
    }

    const name_error = validate_required_text(
      student_name,
      'Student name',
      MAX_STUDENT_NAME_LENGTH,
    )
    if (name_error) {
      set_error_message(name_error)
      return
    }

    const mobile_error = validate_mobile_number(mobile)
    if (mobile_error) {
      set_error_message(mobile_error)
      return
    }

    const trimmed_name = student_name.trim()
    const trimmed_mobile = mobile.trim()

    if (!selected_program_id) {
      set_error_message('Please select a program.')
      return
    }

    if (selected_course_ids.length === 0) {
      set_error_message('Please select at least one course.')
      return
    }

    const discount_check = parse_and_validate_discount_percent(discount_percent_text)
    if (discount_check.error) {
      set_error_message(discount_check.error)
      return
    }

    const discount_number = discount_check.value

    set_error_message('')
    submit_lock_ref.current = true
    set_is_submitting(true)

    try {
      const created = await enroll_student({
        name: trimmed_name,
        mobile: trimmed_mobile,
        branch_id: active_branch.id,
        program_id: selected_program_id,
        course_ids: selected_course_ids,
        discount_percent: discount_number,
      })
      set_enrolled_student(created)
      set_student_name('')
      set_mobile('')
      set_selected_course_ids([])
      set_discount_percent_text('0')
    } catch (err) {
      set_error_message(get_error_message(err))
    } finally {
      submit_lock_ref.current = false
      set_is_submitting(false)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Admission (ভর্তি)</h1>
        <p className="mt-1 text-sm text-slate-600">
          Enroll a student into a program with one or more courses and an optional percentage discount.
        </p>
      </div>

      {!active_branch ? (
        <Alert_Banner
          kind="warning"
          message="No active branch selected. Please create a branch in Setup before enrolling students."
        />
      ) : (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-700">
          Enrolling at branch:{' '}
          <span className="font-semibold text-slate-900">
            {active_branch.name} ({active_branch.code})
          </span>
        </div>
      )}

      {error_message ? (
        <Alert_Banner kind="error" message={error_message} on_dismiss={() => set_error_message('')} />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs lg:col-span-3">
          <h2 className="text-lg font-semibold text-slate-900">Student Enrollment Form</h2>

          {is_loading ? (
            <p className="mt-4 text-sm text-slate-500">Loading programs...</p>
          ) : programs.length === 0 ? (
            <p className="mt-4 text-sm text-slate-600">
              No programs found. Please create a program and courses in{' '}
              <Link to="/setup/programs" className="font-semibold text-slate-900 underline">
                Programs &amp; Courses
              </Link>
              .
            </p>
          ) : (
            <form onSubmit={handle_submit} noValidate className="mt-4 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="student-name" className="block text-sm font-medium text-slate-700">
                    Student Name
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    maxLength={MAX_STUDENT_NAME_LENGTH}
                    value={student_name}
                    onChange={(event) => set_student_name(event.target.value)}
                    placeholder="e.g., Tanvir Ahmed"
                    disabled={is_submitting}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="student-mobile" className="block text-sm font-medium text-slate-700">
                    Mobile Number
                  </label>
                  <input
                    id="student-mobile"
                    type="text"
                    maxLength={MAX_MOBILE_LENGTH}
                    value={mobile}
                    onChange={(event) => set_mobile(event.target.value)}
                    placeholder="e.g., 01711000000"
                    disabled={is_submitting}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="program-select" className="block text-sm font-medium text-slate-700">
                  Program
                </label>
                <select
                  id="program-select"
                  value={selected_program_id}
                  onChange={(event) => handle_program_change(event.target.value)}
                  disabled={is_submitting}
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
                <span className="block text-sm font-medium text-slate-700">Select Courses</span>
                {selected_program ? (
                  <div className="mt-2 space-y-2 rounded-md border border-slate-200 p-3">
                    {selected_program.courses.map((course) => {
                      const is_checked = selected_course_ids.includes(course.id)
                      return (
                        <label
                          key={course.id}
                          className="flex cursor-pointer items-center justify-between rounded px-2 py-1.5 hover:bg-slate-50"
                        >
                          <span className="flex items-center gap-2.5 text-sm text-slate-900">
                            <input
                              type="checkbox"
                              checked={is_checked}
                              onChange={() => handle_toggle_course(course.id)}
                              disabled={is_submitting}
                              className="h-4 w-4 rounded border-slate-300"
                            />
                            {course.name}
                          </span>
                          <span className="text-sm">
                            <Course_Fee_Label fee={course.fee} />
                          </span>
                        </label>
                      )
                    })}
                  </div>
                ) : null}
              </div>

              <div className="sm:w-56">
                <label htmlFor="discount-percent" className="block text-sm font-medium text-slate-700">
                  Discount % (0–100, max 2 decimals)
                </label>
                <input
                  id="discount-percent"
                  type="text"
                  inputMode="decimal"
                  value={discount_percent_text}
                  onChange={(event) => set_discount_percent_text(event.target.value)}
                  disabled={is_submitting}
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
                />
                {live_discount_check.error ? (
                  <p className="mt-1 text-xs font-medium text-red-700">{live_discount_check.error}</p>
                ) : null}
              </div>

              <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Selected Courses Total Fee:</span>
                  <span className="font-semibold text-slate-900">{format_taka(preview_total_fee)}</span>
                </div>
                <div className="mt-1 flex justify-between">
                  <span className="text-slate-600">Estimated Discount:</span>
                  <span className="font-semibold text-slate-900">
                    -{format_taka(preview_calc.discount_amount)}
                  </span>
                </div>
                <div className="mt-2 flex justify-between border-t border-slate-200 pt-2 text-base font-bold text-slate-900">
                  <span>Estimated Payable:</span>
                  <span>{format_taka(preview_calc.total_payable)}</span>
                </div>
              </div>

              <button
                type="submit"
                disabled={is_submitting || !active_branch}
                className="rounded-md bg-slate-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {is_submitting ? 'Saving Admission...' : 'Save Admission'}
              </button>
            </form>
          )}
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <h2 className="text-lg font-semibold text-slate-900">Saved Admission Summary</h2>
          {enrolled_student ? (
            <div className="mt-4 space-y-4">
              <Alert_Banner kind="success" message={`Enrolled "${enrolled_student.name}" successfully.`} />

              <div className="text-sm text-slate-700">
                <p>
                  <span className="font-semibold">Student:</span> {enrolled_student.name} ({enrolled_student.mobile})
                </p>
                <p className="mt-1">
                  <span className="font-semibold">Program:</span> {enrolled_student.program_name}
                </p>
                <p className="mt-1">
                  <span className="font-semibold">Branch:</span> {enrolled_student.branch_name} (
                  {enrolled_student.branch_code})
                </p>
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Course-wise Fee Breakdown
                </h3>
                <table className="mt-2 w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                      <th className="py-1.5 pr-2">Course</th>
                      <th className="py-1.5 text-right">Fee</th>
                    </tr>
                  </thead>
                  <tbody>
                    {enrolled_student.courses.map((course) => (
                      <tr key={course.course_id} className="border-b border-slate-100">
                        <td className="py-1.5 pr-2 text-slate-900">{course.course_name}</td>
                        <td className="py-1.5 text-right">
                          <Course_Fee_Label fee={course.fee} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-1 rounded-md bg-slate-50 p-3 text-sm">
                <div className="flex justify-between">
                  <span>Total Fee:</span>
                  <span className="font-medium">{format_taka(enrolled_student.total_fee)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Discount ({enrolled_student.discount_percent}%):</span>
                  <span className="font-medium">-{format_taka(enrolled_student.discount_amount)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-base font-bold text-slate-900">
                  <span>Total Payable:</span>
                  <span>{format_taka(enrolled_student.total_payable)}</span>
                </div>
              </div>

              <Link
                to={`/students/${enrolled_student.id}`}
                className="inline-block w-full rounded-md bg-emerald-700 px-4 py-2 text-center text-sm font-medium text-white hover:bg-emerald-800"
              >
                Open Student Details / Take Payment
              </Link>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">
              After saving an admission, course-wise fee, discount, and total payable will appear here.
            </p>
          )}
        </section>
      </div>
    </div>
  )
}
