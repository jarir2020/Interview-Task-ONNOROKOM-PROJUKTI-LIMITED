import { useEffect, useRef, useState } from 'react'
import { ChevronDown, Download, FileSpreadsheet, FileText } from 'lucide-react'

interface Export_Dropdown_Props {
  disabled?: boolean
  on_export_pdf: () => Promise<void> | void
  on_export_excel: () => Promise<void> | void
}

export function Export_Dropdown(props: Export_Dropdown_Props) {
  const [is_open, set_is_open] = useState(false)
  const [is_exporting, set_is_exporting] = useState(false)
  const container_ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handle_outside_click(event: MouseEvent): void {
      if (container_ref.current && !container_ref.current.contains(event.target as Node)) {
        set_is_open(false)
      }
    }

    function handle_escape(event: KeyboardEvent): void {
      if (event.key === 'Escape') {
        set_is_open(false)
      }
    }

    document.addEventListener('mousedown', handle_outside_click)
    document.addEventListener('keydown', handle_escape)
    return () => {
      document.removeEventListener('mousedown', handle_outside_click)
      document.removeEventListener('keydown', handle_escape)
    }
  }, [])

  async function handle_pdf(): Promise<void> {
    set_is_open(false)
    set_is_exporting(true)
    try {
      await props.on_export_pdf()
    } finally {
      set_is_exporting(false)
    }
  }

  async function handle_excel(): Promise<void> {
    set_is_open(false)
    set_is_exporting(true)
    try {
      await props.on_export_excel()
    } finally {
      set_is_exporting(false)
    }
  }

  const is_disabled = Boolean(props.disabled) || is_exporting

  return (
    <div ref={container_ref} className="relative inline-block text-left">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={is_open}
        disabled={is_disabled}
        onClick={() => set_is_open((prev) => !prev)}
        className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        <Download className="h-4 w-4" />
        <span>{is_exporting ? 'Exporting...' : 'Export'}</span>
        <ChevronDown className="h-3.5 w-3.5" />
      </button>

      {is_open ? (
        <div
          role="menu"
          className="absolute right-0 z-20 mt-1.5 w-48 rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => void handle_pdf()}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
          >
            <FileText className="h-4 w-4 text-red-600" />
            <span>Export as PDF</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => void handle_excel()}
            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-left text-sm text-slate-700 hover:bg-slate-100"
          >
            <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
            <span>Export as Excel</span>
          </button>
        </div>
      ) : null}
    </div>
  )
}
