import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { fetch_students, get_error_message } from '../api/api_client'
import type { Student_Summary_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { format_taka } from '../utils/dhaka_time'

export function Student_List_Page() {
  const [search_text, set_search_text] = useState('')
  const [students, set_students] = useState<Student_Summary_Response[]>([])
  const [is_loading, set_is_loading] = useState(true)
  const [error_message, set_error_message] = useState('')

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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Student List (Student তালিকা)</h1>
          <p className="mt-1 text-sm text-slate-600">
            Search students by name or mobile number and open full fee &amp; payment ledgers.
          </p>
        </div>
        <Link
          to="/admission"
          className="inline-block rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          + New Admission
        </Link>
      </div>

      {error_message ? (
        <Alert_Banner kind="error" message={error_message} on_dismiss={() => set_error_message('')} />
      ) : null}

      <form onSubmit={handle_search_submit} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={search_text}
          onChange={(event) => set_search_text(event.target.value)}
          placeholder="Search by student name or mobile number..."
          className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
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
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Clear
          </button>
        ) : null}
      </form>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-xs">
        {is_loading ? (
          <p className="p-6 text-sm text-slate-500">Loading students...</p>
        ) : students.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No students found matching your criteria.</p>
        ) : (
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <th className="px-4 py-3">Student</th>
                <th className="px-4 py-3">Mobile</th>
                <th className="px-4 py-3">Branch</th>
                <th className="px-4 py-3">Program</th>
                <th className="px-4 py-3 text-right">Total Payable</th>
                <th className="px-4 py-3 text-right">Total Paid</th>
                <th className="px-4 py-3 text-right">Due</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody>
              {students.map((student) => (
                <tr key={student.id} className="border-b border-slate-100 hover:bg-slate-50">
                  <td className="px-4 py-3 font-medium text-slate-900">{student.name}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{student.mobile}</td>
                  <td className="px-4 py-3 text-slate-700">
                    {student.branch_name} ({student.branch_code})
                  </td>
                  <td className="px-4 py-3 text-slate-700">{student.program_name}</td>
                  <td className="px-4 py-3 text-right font-mono text-slate-900">
                    {format_taka(student.total_payable)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono text-emerald-700">
                    {format_taka(student.total_paid)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono font-semibold">
                    <span
                      className={
                        student.due > 0
                          ? 'rounded bg-amber-100 px-2 py-0.5 text-amber-900'
                          : 'rounded bg-emerald-100 px-2 py-0.5 text-emerald-800'
                      }
                    >
                      {format_taka(student.due)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      to={`/students/${student.id}`}
                      className="inline-block rounded border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                    >
                      Details
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
