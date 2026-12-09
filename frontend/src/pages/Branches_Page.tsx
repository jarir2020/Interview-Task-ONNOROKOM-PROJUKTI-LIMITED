import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import {
  create_branch,
  delete_branch,
  get_error_message,
  update_branch,
} from '../api/api_client'
import type { Branch_Response } from '../api/types'
import { Alert_Banner } from '../components/Alert_Banner'
import { Confirm_Delete_Modal } from '../components/Confirm_Delete_Modal'
import { Crud_Toolbar } from '../components/Crud_Toolbar'
import { Data_Table } from '../components/Data_Table'
import type { Table_Column } from '../components/Data_Table'
import { Modal_Dialog } from '../components/Modal_Dialog'
import { format_dhaka_datetime } from '../utils/dhaka_time'
import { export_table_to_excel, export_table_to_pdf } from '../utils/export_table'
import type { Export_Column } from '../utils/export_table'
import { MAX_BRANCH_NAME_LENGTH, validate_required_text } from '../utils/validators'

interface Branches_Page_Props {
  branches: Branch_Response[]
  on_branch_created: (branch: Branch_Response) => void
  on_branch_updated: (branch: Branch_Response) => void
  on_branch_deleted: (branch_id: string) => void
}

const branch_export_columns: Export_Column<Branch_Response>[] = [
  { label: 'Branch Code', get_value: (b) => b.code },
  { label: 'Branch Name', get_value: (b) => b.name },
  { label: 'Created At (Dhaka)', get_value: (b) => format_dhaka_datetime(b.created_at) },
]

export function Branches_Page(props: Branches_Page_Props) {
  const [search_text, set_search_text] = useState('')
  const [error_message, set_error_message] = useState('')
  const [success_message, set_success_message] = useState('')

  const [is_create_open, set_is_create_open] = useState(false)
  const [create_name, set_create_name] = useState('')
  const [is_creating, set_is_creating] = useState(false)
  const [create_error, set_create_error] = useState('')
  const create_lock_ref = useRef(false)

  const [editing_branch, set_editing_branch] = useState<Branch_Response | null>(null)
  const [edit_name, set_edit_name] = useState('')
  const [is_updating, set_is_updating] = useState(false)
  const [edit_error, set_edit_error] = useState('')
  const edit_lock_ref = useRef(false)

  const [deleting_branch, set_deleting_branch] = useState<Branch_Response | null>(null)
  const [is_deleting, set_is_deleting] = useState(false)
  const [delete_error, set_delete_error] = useState('')
  const delete_lock_ref = useRef(false)

  const trimmed_search = search_text.trim().toLowerCase()
  const filtered_branches: Branch_Response[] = []
  for (const branch of props.branches) {
    if (!trimmed_search) {
      filtered_branches.push(branch)
    } else if (
      branch.name.toLowerCase().includes(trimmed_search) ||
      branch.code.toLowerCase().includes(trimmed_search)
    ) {
      filtered_branches.push(branch)
    }
  }

  const columns: Table_Column<Branch_Response>[] = [
    {
      key: 'code',
      label: 'Code',
      sortable: true,
      sort_value: (row) => row.code,
      render: (row) => <span className="font-mono font-semibold text-slate-900">{row.code}</span>,
    },
    {
      key: 'name',
      label: 'Branch Name',
      sortable: true,
      sort_value: (row) => row.name,
      render: (row) => <span className="font-medium text-slate-900">{row.name}</span>,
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

  async function handle_create_submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (create_lock_ref.current || is_creating) {
      return
    }

    const name_error = validate_required_text(
      create_name,
      'Branch name',
      MAX_BRANCH_NAME_LENGTH,
    )
    if (name_error) {
      set_create_error(name_error)
      return
    }

    const trimmed = create_name.trim()
    const duplicate = props.branches.some(
      (b) => b.name.trim().toLowerCase() === trimmed.toLowerCase(),
    )
    if (duplicate) {
      set_create_error(`A branch named "${trimmed}" already exists.`)
      return
    }

    set_create_error('')
    create_lock_ref.current = true
    set_is_creating(true)

    try {
      const created = await create_branch(trimmed)
      props.on_branch_created(created)
      set_create_name('')
      set_is_create_open(false)
      set_error_message('')
      set_success_message(`Branch "${created.name}" created with code ${created.code}.`)
    } catch (err) {
      set_create_error(get_error_message(err))
    } finally {
      create_lock_ref.current = false
      set_is_creating(false)
    }
  }

  async function handle_edit_submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!editing_branch || edit_lock_ref.current || is_updating) {
      return
    }

    const name_error = validate_required_text(
      edit_name,
      'Branch name',
      MAX_BRANCH_NAME_LENGTH,
    )
    if (name_error) {
      set_edit_error(name_error)
      return
    }

    const trimmed = edit_name.trim()
    const duplicate = props.branches.some(
      (b) => b.id !== editing_branch.id && b.name.trim().toLowerCase() === trimmed.toLowerCase(),
    )
    if (duplicate) {
      set_edit_error(`A branch named "${trimmed}" already exists.`)
      return
    }

    set_edit_error('')
    edit_lock_ref.current = true
    set_is_updating(true)

    try {
      const updated = await update_branch(editing_branch.id, trimmed)
      props.on_branch_updated(updated)
      set_editing_branch(null)
      set_error_message('')
      set_success_message(`Branch "${updated.name}" (${updated.code}) updated.`)
    } catch (err) {
      set_edit_error(get_error_message(err))
    } finally {
      edit_lock_ref.current = false
      set_is_updating(false)
    }
  }

  async function handle_confirm_delete(): Promise<void> {
    if (!deleting_branch || delete_lock_ref.current || is_deleting) {
      return
    }

    set_delete_error('')
    delete_lock_ref.current = true
    set_is_deleting(true)
    try {
      await delete_branch(deleting_branch.id)
      props.on_branch_deleted(deleting_branch.id)
      set_success_message(`Branch "${deleting_branch.name}" (${deleting_branch.code}) deleted.`)
      set_deleting_branch(null)
    } catch (err) {
      set_delete_error(get_error_message(err))
    } finally {
      delete_lock_ref.current = false
      set_is_deleting(false)
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Branches</h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage institute branches. Each branch gets an immutable 3-digit receipt prefix code.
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
        rows={filtered_branches}
        get_row_key={(row) => row.id}
        initial_sort_key="code"
        initial_sort_dir="asc"
        empty_message="No branches match your search. Click Create Branch to add one."
        render_toolbar={(sorted_rows) => (
          <Crud_Toolbar
            left_controls={
              <input
                type="text"
                value={search_text}
                onChange={(event) => set_search_text(event.target.value)}
                placeholder="Search by branch name or code..."
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none sm:w-72"
              />
            }
            create_label="Create Branch"
            on_create_click={() => {
              set_create_error('')
              set_create_name('')
              set_is_create_open(true)
            }}
            export_disabled={sorted_rows.length === 0}
            on_export_pdf={() =>
              export_table_to_pdf({
                title: 'Institute Branches',
                file_base_name: 'branches-report',
                columns: branch_export_columns,
                rows: sorted_rows,
              })
            }
            on_export_excel={() =>
              export_table_to_excel({
                title: 'Institute Branches',
                file_base_name: 'branches-report',
                columns: branch_export_columns,
                rows: sorted_rows,
              })
            }
          />
        )}
        render_actions={(row) => (
          <>
            <button
              type="button"
              aria-label={`Edit branch ${row.name}`}
              onClick={() => {
                set_edit_error('')
                set_edit_name(row.name)
                set_editing_branch(row)
              }}
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Pencil className="h-3.5 w-3.5" />
              <span>Edit</span>
            </button>
            <button
              type="button"
              aria-label={`Delete branch ${row.name}`}
              onClick={() => {
                set_delete_error('')
                set_deleting_branch(row)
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
        title="Create Branch"
        is_open={is_create_open}
        disable_close={is_creating}
        on_close={() => set_is_create_open(false)}
      >
        <form onSubmit={handle_create_submit} noValidate className="space-y-4">
          <div>
            <label htmlFor="create-branch-name" className="block text-sm font-medium text-slate-700">
              Branch Name
            </label>
            <input
              id="create-branch-name"
              type="text"
              maxLength={MAX_BRANCH_NAME_LENGTH}
              value={create_name}
              onChange={(event) => set_create_name(event.target.value)}
              placeholder="e.g., Dhaka Main Branch"
              disabled={is_creating}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-slate-500 focus:outline-none"
            />
          </div>

          {create_error ? (
            <p role="alert" className="rounded bg-red-50 px-3 py-2 text-sm font-medium text-red-800">
              {create_error}
            </p>
          ) : null}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={is_creating}
              onClick={() => set_is_create_open(false)}
              className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={is_creating}
              className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {is_creating ? 'Creating...' : 'Save Branch'}
            </button>
          </div>
        </form>
      </Modal_Dialog>

      <Modal_Dialog
        title="Edit Branch"
        is_open={editing_branch !== null}
        disable_close={is_updating}
        on_close={() => set_editing_branch(null)}
      >
        <form onSubmit={handle_edit_submit} noValidate className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500">
              Branch Code (Immutable)
            </label>
            <p className="mt-1 font-mono text-sm font-semibold text-slate-900">
              {editing_branch?.code}
            </p>
          </div>

          <div>
            <label htmlFor="edit-branch-name" className="block text-sm font-medium text-slate-700">
              Branch Name
            </label>
            <input
              id="edit-branch-name"
              type="text"
              maxLength={MAX_BRANCH_NAME_LENGTH}
              value={edit_name}
              onChange={(event) => set_edit_name(event.target.value)}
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
              onClick={() => set_editing_branch(null)}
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
        is_open={deleting_branch !== null}
        title="Delete Branch"
        item_label={deleting_branch ? `${deleting_branch.name} (${deleting_branch.code})` : ''}
        description="Only branches with no enrolled students and no payment receipts can be deleted."
        is_deleting={is_deleting}
        error_message={delete_error}
        on_cancel={() => set_deleting_branch(null)}
        on_confirm={handle_confirm_delete}
      />
    </div>
  )
}
