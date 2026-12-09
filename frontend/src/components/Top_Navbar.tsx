import { useEffect, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import type { Branch_Response } from '../api/types'
import { format_dhaka_header_clock } from '../utils/dhaka_time'

interface Top_Navbar_Props {
  branches: Branch_Response[]
  active_branch_id: string
  on_change_branch: (branch_id: string) => void
  branches_error: string
}

export function Top_Navbar(props: Top_Navbar_Props) {
  const [now, set_now] = useState<Date>(() => new Date())

  useEffect(() => {
    const timer_id = window.setInterval(() => {
      set_now(new Date())
    }, 30000)

    return () => {
      window.clearInterval(timer_id)
    }
  }, [])

  function nav_link_class(state: { isActive: boolean }): string {
    if (state.isActive) {
      return 'rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white'
    }
    return 'rounded-md px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-200'
  }

  return (
    <header className="border-b border-slate-200 bg-white shadow-xs">
      <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-4">
          <Link to="/students" className="text-lg font-bold tracking-tight text-slate-900">
            Student Fee &amp; Due Ledger
          </Link>
          <span className="rounded bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700">
            Dhaka (UTC+6): {format_dhaka_header_clock(now)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="active-branch-select" className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            Cashier Branch:
          </label>
          <select
            id="active-branch-select"
            aria-label="Cashier Branch"
            value={props.active_branch_id}
            onChange={(event) => props.on_change_branch(event.target.value)}
            disabled={props.branches.length === 0}
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 shadow-xs focus:border-slate-500 focus:outline-none disabled:bg-slate-100"
          >
            {props.branches.length === 0 ? (
              <option value="">No branches created</option>
            ) : (
              props.branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name} ({branch.code})
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {props.branches_error ? (
        <div className="border-t border-red-200 bg-red-50 px-4 py-2 text-center text-xs font-medium text-red-800">
          {props.branches_error}
        </div>
      ) : null}

      <nav className="border-t border-slate-100 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-wrap gap-1.5 px-4 py-2">
          <NavLink to="/setup" className={nav_link_class}>
            Setup (Admin)
          </NavLink>
          <NavLink to="/admission" className={nav_link_class}>
            Admission (ভর্তি)
          </NavLink>
          <NavLink to="/students" className={nav_link_class}>
            Student List
          </NavLink>
          <NavLink to="/collections" className={nav_link_class}>
            Daily Collection
          </NavLink>
          <NavLink to="/due-report" className={nav_link_class}>
            Due Report
          </NavLink>
        </div>
      </nav>
    </header>
  )
}
