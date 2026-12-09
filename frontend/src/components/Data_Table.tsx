import { useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

export interface Table_Column<T> {
  key: string
  label: string
  align?: 'left' | 'right'
  sortable?: boolean
  sort_value?: (row: T) => string | number
  render: (row: T) => ReactNode
}

interface Data_Table_Props<T> {
  columns: Table_Column<T>[]
  rows: T[]
  get_row_key: (row: T) => string
  render_actions?: (row: T) => ReactNode
  actions_header?: string
  render_toolbar?: (sorted_rows: T[]) => ReactNode
  empty_message?: string
  is_loading?: boolean
  initial_sort_key?: string
  initial_sort_dir?: 'asc' | 'desc'
  row_class_name?: (row: T) => string
}

function sort_rows_list<T>(
  rows: T[],
  columns: Table_Column<T>[],
  sort_key: string,
  sort_dir: 'asc' | 'desc',
): T[] {
  if (!sort_key) {
    return rows
  }

  let target_column: Table_Column<T> | null = null
  for (const column of columns) {
    if (column.key === sort_key && column.sortable && column.sort_value) {
      target_column = column
      break
    }
  }

  if (!target_column || !target_column.sort_value) {
    return rows
  }

  const get_value = target_column.sort_value
  const copied = [...rows]
  copied.sort((a, b) => {
    const val_a = get_value(a)
    const val_b = get_value(b)

    let comparison = 0
    if (typeof val_a === 'number' && typeof val_b === 'number') {
      comparison = val_a - val_b
    } else {
      comparison = String(val_a).localeCompare(String(val_b), undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    }

    if (sort_dir === 'desc') {
      return -comparison
    }
    return comparison
  })

  return copied
}

export function Data_Table<T>(props: Data_Table_Props<T>) {
  const [sort_key, set_sort_key] = useState(props.initial_sort_key ?? '')
  const [sort_dir, set_sort_dir] = useState<'asc' | 'desc'>(props.initial_sort_dir ?? 'asc')
  const [page_size, set_page_size] = useState(10)
  const [current_page, set_current_page] = useState(1)

  function handle_toggle_sort(column_key: string): void {
    if (sort_key !== column_key) {
      set_sort_key(column_key)
      set_sort_dir('asc')
      set_current_page(1)
      return
    }

    if (sort_dir === 'asc') {
      set_sort_dir('desc')
      set_current_page(1)
      return
    }

    set_sort_key('')
    set_sort_dir('asc')
    set_current_page(1)
  }

  const sorted_rows = sort_rows_list(props.rows, props.columns, sort_key, sort_dir)
  const total_count = sorted_rows.length
  const total_pages = Math.max(1, Math.ceil(total_count / page_size))
  const safe_page = Math.min(current_page, total_pages)
  const start_index = (safe_page - 1) * page_size
  const end_index = Math.min(start_index + page_size, total_count)
  const paged_rows = sorted_rows.slice(start_index, end_index)

  const page_numbers: number[] = []
  const max_visible_pages = 5
  let page_start = Math.max(1, safe_page - 2)
  const page_end = Math.min(total_pages, page_start + max_visible_pages - 1)
  page_start = Math.max(1, page_end - max_visible_pages + 1)

  for (let p = page_start; p <= page_end; p++) {
    page_numbers.push(p)
  }

  return (
    <div className="space-y-4">
      {props.render_toolbar ? props.render_toolbar(sorted_rows) : null}

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-xs">
        {props.is_loading ? (
          <p className="p-6 text-sm text-slate-500">Loading records...</p>
        ) : total_count === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            {props.empty_message ?? 'No matching records found.'}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                    {props.columns.map((column) => {
                      const is_sorted = sort_key === column.key
                      let aria_sort: 'ascending' | 'descending' | 'none' | undefined
                      if (column.sortable) {
                        if (is_sorted) {
                          aria_sort = sort_dir === 'asc' ? 'ascending' : 'descending'
                        } else {
                          aria_sort = 'none'
                        }
                      }

                      return (
                        <th
                          key={column.key}
                          aria-sort={aria_sort}
                          className={`px-4 py-3 ${column.align === 'right' ? 'text-right' : 'text-left'}`}
                        >
                          {column.sortable ? (
                            <button
                              type="button"
                              onClick={() => handle_toggle_sort(column.key)}
                              className={`inline-flex items-center gap-1 font-semibold uppercase hover:text-slate-900 ${
                                column.align === 'right' ? 'flex-row-reverse' : ''
                              }`}
                            >
                              <span>{column.label}</span>
                              {is_sorted ? (
                                sort_dir === 'asc' ? (
                                  <ArrowUp className="h-3.5 w-3.5 text-slate-900" />
                                ) : (
                                  <ArrowDown className="h-3.5 w-3.5 text-slate-900" />
                                )
                              ) : (
                                <ArrowUpDown className="h-3.5 w-3.5 text-slate-400" />
                              )}
                            </button>
                          ) : (
                            <span className="font-semibold">{column.label}</span>
                          )}
                        </th>
                      )
                    })}

                    {props.render_actions ? (
                      <th className="px-4 py-3 text-right font-semibold">
                        {props.actions_header ?? 'Actions'}
                      </th>
                    ) : null}
                  </tr>
                </thead>
                <tbody>
                  {paged_rows.map((row) => {
                    const custom_class = props.row_class_name ? props.row_class_name(row) : ''
                    return (
                      <tr
                        key={props.get_row_key(row)}
                        className={`border-b border-slate-100 hover:bg-slate-50 ${custom_class}`}
                      >
                        {props.columns.map((column) => (
                          <td
                            key={column.key}
                            className={`px-4 py-3 ${column.align === 'right' ? 'text-right' : 'text-left'}`}
                          >
                            {column.render(row)}
                          </td>
                        ))}

                        {props.render_actions ? (
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {props.render_actions(row)}
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-col gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Showing <span className="font-semibold text-slate-900">{start_index + 1}</span>–
                  <span className="font-semibold text-slate-900">{end_index}</span> of{' '}
                  <span className="font-semibold text-slate-900">{total_count}</span> entries
                </span>

                <label className="inline-flex items-center gap-1.5">
                  <span>Rows per page:</span>
                  <select
                    aria-label="Rows per page"
                    value={page_size}
                    onChange={(event) => {
                      set_page_size(Number(event.target.value))
                      set_current_page(1)
                    }}
                    className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:outline-none"
                  >
                    <option value={10}>10</option>
                    <option value={25}>25</option>
                    <option value={50}>50</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => set_current_page(1)}
                  disabled={safe_page <= 1}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  First
                </button>
                <button
                  type="button"
                  onClick={() => set_current_page((p) => Math.max(1, p - 1))}
                  disabled={safe_page <= 1}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Prev
                </button>

                {page_numbers.map((page_num) => (
                  <button
                    key={page_num}
                    type="button"
                    onClick={() => set_current_page(page_num)}
                    className={
                      page_num === safe_page
                        ? 'rounded border border-slate-900 bg-slate-900 px-2.5 py-1 font-semibold text-white'
                        : 'rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100'
                    }
                  >
                    {page_num}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => set_current_page((p) => Math.min(total_pages, p + 1))}
                  disabled={safe_page >= total_pages}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
                <button
                  type="button"
                  onClick={() => set_current_page(total_pages)}
                  disabled={safe_page >= total_pages}
                  className="rounded border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Last
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
