import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import {
  BarChart3,
  BookOpen,
  Building2,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Layers,
  Menu,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { Link, NavLink } from 'react-router-dom'
import type { Branch_Response } from '../api/types'
import { format_dhaka_header_clock } from '../utils/dhaka_time'

interface Dashboard_Layout_Props {
  branches: Branch_Response[]
  active_branch_id: string
  on_change_branch: (branch_id: string) => void
  branches_error: string
  children: ReactNode
}

export function Dashboard_Layout(props: Dashboard_Layout_Props) {
  const [is_collapsed, set_is_collapsed] = useState(false)
  const [is_mobile_open, set_is_mobile_open] = useState(false)
  const [now, set_now] = useState<Date>(() => new Date())

  useEffect(() => {
    const timer_id = window.setInterval(() => {
      set_now(new Date())
    }, 30000)

    return () => {
      window.clearInterval(timer_id)
    }
  }, [])

  function get_nav_link_class(is_active: boolean): string {
    const base =
      'flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors'
    if (is_active) {
      return `${base} bg-slate-900 text-white`
    }
    return `${base} text-slate-700 hover:bg-slate-100 hover:text-slate-900`
  }

  function render_sidebar_links(compact: boolean): ReactNode {
    return (
      <div className="space-y-6 px-3 py-4">
        <div>
          {!compact ? (
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Operations
            </p>
          ) : null}
          <div className="space-y-1">
            <NavLink
              to="/students"
              onClick={() => set_is_mobile_open(false)}
              title="Student List"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <Users className="h-4 w-4 shrink-0" />
              {!compact ? <span>Student List</span> : null}
            </NavLink>
            <NavLink
              to="/admission"
              onClick={() => set_is_mobile_open(false)}
              title="Admission (ভর্তি)"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              {!compact ? <span>Admission (ভর্তি)</span> : null}
            </NavLink>
          </div>
        </div>

        <div>
          {!compact ? (
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Reports
            </p>
          ) : null}
          <div className="space-y-1">
            <NavLink
              to="/collections"
              onClick={() => set_is_mobile_open(false)}
              title="Daily Collection"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <Calendar className="h-4 w-4 shrink-0" />
              {!compact ? <span>Daily Collection</span> : null}
            </NavLink>
            <NavLink
              to="/due-report"
              onClick={() => set_is_mobile_open(false)}
              title="Due Report"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <BarChart3 className="h-4 w-4 shrink-0" />
              {!compact ? <span>Due Report</span> : null}
            </NavLink>
          </div>
        </div>

        <div>
          {!compact ? (
            <p className="px-3 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Administration
            </p>
          ) : null}
          <div className="space-y-1">
            <NavLink
              to="/setup/branches"
              onClick={() => set_is_mobile_open(false)}
              title="Branches"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <Building2 className="h-4 w-4 shrink-0" />
              {!compact ? <span>Branches</span> : null}
            </NavLink>
            <NavLink
              to="/setup/programs"
              onClick={() => set_is_mobile_open(false)}
              title="Programs"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <Layers className="h-4 w-4 shrink-0" />
              {!compact ? <span>Programs</span> : null}
            </NavLink>
            <NavLink
              to="/setup/courses"
              onClick={() => set_is_mobile_open(false)}
              title="Courses"
              className={({ isActive }) => get_nav_link_class(isActive)}
            >
              <BookOpen className="h-4 w-4 shrink-0" />
              {!compact ? <span>Courses</span> : null}
            </NavLink>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Sidebar Navigation"
        className={`hidden shrink-0 flex-col border-r border-slate-200 bg-white transition-all duration-200 md:flex ${
          is_collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          {!is_collapsed ? (
            <Link to="/students" className="truncate font-bold tracking-tight text-slate-900">
              Student Ledger
            </Link>
          ) : null}
          <button
            type="button"
            aria-label={is_collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => set_is_collapsed((prev) => !prev)}
            className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            {is_collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto">{render_sidebar_links(is_collapsed)}</nav>

        {!is_collapsed ? (
          <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
            <p className="font-semibold text-slate-700">Timezone: Asia/Dhaka</p>
            <p className="mt-0.5">{format_dhaka_header_clock(now)}</p>
          </div>
        ) : null}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {is_mobile_open ? (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div
            className="fixed inset-0 bg-slate-900/50"
            onClick={() => set_is_mobile_open(false)}
          />
          <aside className="relative z-10 flex w-64 flex-col bg-white shadow-xl">
            <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
              <Link
                to="/students"
                onClick={() => set_is_mobile_open(false)}
                className="font-bold tracking-tight text-slate-900"
              >
                Student Ledger
              </Link>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => set_is_mobile_open(false)}
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto">{render_sidebar_links(false)}</nav>
            <div className="border-t border-slate-200 px-4 py-3 text-xs text-slate-500">
              <p className="font-semibold text-slate-700">Timezone: Asia/Dhaka</p>
              <p className="mt-0.5">{format_dhaka_header_clock(now)}</p>
            </div>
          </aside>
        </div>
      ) : null}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-6">
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation menu"
                onClick={() => set_is_mobile_open(true)}
                className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-100 md:hidden"
              >
                <Menu className="h-4 w-4" />
              </button>
              <span className="text-sm font-semibold text-slate-800">
                Student Fee &amp; Due Ledger
              </span>
              <span className="hidden rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600 sm:inline-block">
                Dhaka (UTC+6): {format_dhaka_header_clock(now)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="active-branch-select"
                className="text-xs font-semibold uppercase tracking-wide text-slate-600"
              >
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
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-6">
          {props.children}
        </main>
      </div>
    </div>
  )
}
