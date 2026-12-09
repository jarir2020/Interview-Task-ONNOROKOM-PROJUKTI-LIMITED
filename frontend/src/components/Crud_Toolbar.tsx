import type { ReactNode } from 'react'
import { Plus } from 'lucide-react'
import { Export_Dropdown } from './Export_Dropdown'

interface Crud_Toolbar_Props {
  left_controls?: ReactNode
  create_label?: string
  on_create_click?: () => void
  create_disabled?: boolean
  on_export_pdf?: () => Promise<void> | void
  on_export_excel?: () => Promise<void> | void
  export_disabled?: boolean
}

export function Crud_Toolbar(props: Crud_Toolbar_Props) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
      <div className="flex flex-1 flex-wrap items-center gap-2">
        {props.left_controls}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {props.on_export_pdf && props.on_export_excel ? (
          <Export_Dropdown
            disabled={props.export_disabled}
            on_export_pdf={props.on_export_pdf}
            on_export_excel={props.on_export_excel}
          />
        ) : null}

        {props.create_label && props.on_create_click ? (
          <button
            type="button"
            disabled={props.create_disabled}
            onClick={props.on_create_click}
            className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            <span>{props.create_label}</span>
          </button>
        ) : null}
      </div>
    </div>
  )
}
