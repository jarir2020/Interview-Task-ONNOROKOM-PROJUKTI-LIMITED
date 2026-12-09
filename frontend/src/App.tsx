import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { fetch_branches, get_error_message } from './api/api_client'
import type { Branch_Response } from './api/types'
import { Error_Boundary } from './components/Error_Boundary'
import { Top_Navbar } from './components/Top_Navbar'
import { Admission_Page } from './pages/Admission_Page'
import { Daily_Collection_Page } from './pages/Daily_Collection_Page'
import { Due_Report_Page } from './pages/Due_Report_Page'
import { Setup_Page } from './pages/Setup_Page'
import { Student_Details_Page } from './pages/Student_Details_Page'
import { Student_List_Page } from './pages/Student_List_Page'

const branch_storage_key = 'student_ledger_active_branch_id'

function App_Shell() {
  const [branches, set_branches] = useState<Branch_Response[]>([])
  const [active_branch_id, set_active_branch_id] = useState<string>(() => {
    return window.localStorage.getItem(branch_storage_key) ?? ''
  })
  const [branches_error, set_branches_error] = useState('')

  useEffect(() => {
    void load_branches()
  }, [])

  async function load_branches(): Promise<void> {
    set_branches_error('')
    try {
      const list = await fetch_branches()
      set_branches(list)

      if (list.length > 0) {
        const stored = window.localStorage.getItem(branch_storage_key) ?? ''
        let found_stored = false
        for (const item of list) {
          if (item.id === stored) {
            found_stored = true
            break
          }
        }

        const next_id = found_stored ? stored : list[0].id
        set_active_branch_id(next_id)
        window.localStorage.setItem(branch_storage_key, next_id)
      }
    } catch (err) {
      set_branches_error(get_error_message(err))
    }
  }

  function handle_change_branch(next_branch_id: string): void {
    set_active_branch_id(next_branch_id)
    window.localStorage.setItem(branch_storage_key, next_branch_id)
  }

  function handle_branch_created(created: Branch_Response): void {
    set_branches((prev) => [...prev, created])
    if (!active_branch_id) {
      handle_change_branch(created.id)
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <Top_Navbar
        branches={branches}
        active_branch_id={active_branch_id}
        on_change_branch={handle_change_branch}
        branches_error={branches_error}
      />
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Routes>
          <Route path="/" element={<Navigate to="/students" replace />} />
          <Route
            path="/setup"
            element={<Setup_Page branches={branches} on_branch_created={handle_branch_created} />}
          />
          <Route
            path="/admission"
            element={<Admission_Page branches={branches} active_branch_id={active_branch_id} />}
          />
          <Route path="/students" element={<Student_List_Page />} />
          <Route
            path="/students/:studentId"
            element={<Student_Details_Page branches={branches} active_branch_id={active_branch_id} />}
          />
          <Route
            path="/collections"
            element={<Daily_Collection_Page branches={branches} active_branch_id={active_branch_id} />}
          />
          <Route
            path="/due-report"
            element={<Due_Report_Page branches={branches} active_branch_id={active_branch_id} />}
          />
          <Route
            path="*"
            element={
              <div className="rounded-lg border border-slate-200 bg-white p-6">
                <h1 className="text-lg font-semibold text-slate-900">Page Not Found</h1>
                <p className="mt-1 text-sm text-slate-600">
                  The requested page does not exist. Use the navigation bar above.
                </p>
              </div>
            }
          />
        </Routes>
      </main>
    </div>
  )
}

export function App() {
  return (
    <Error_Boundary>
      <BrowserRouter>
        <App_Shell />
      </BrowserRouter>
    </Error_Boundary>
  )
}

export default App
