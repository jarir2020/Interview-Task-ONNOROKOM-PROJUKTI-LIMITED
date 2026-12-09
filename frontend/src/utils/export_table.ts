import type { Row } from 'write-excel-file/browser'
import { format_dhaka_datetime } from './dhaka_time'

export interface Export_Column<T> {
  label: string
  get_value: (row: T) => string | number
}

export interface Export_Options<T> {
  title: string
  subtitle?: string
  file_base_name: string
  columns: Export_Column<T>[]
  rows: T[]
}

export async function export_table_to_pdf<T>(options: Export_Options<T>): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const { default: autoTable } = await import('jspdf-autotable')

  const orientation = options.columns.length > 5 ? 'landscape' : 'portrait'
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4' })

  doc.setFontSize(14)
  doc.text(options.title, 40, 42)

  const exported_at_text = `Exported (Asia/Dhaka): ${format_dhaka_datetime(new Date().toISOString())}`
  const subtitle_line = options.subtitle ? `${options.subtitle}  |  ${exported_at_text}` : exported_at_text

  doc.setFontSize(9)
  doc.setTextColor(90, 98, 112)
  doc.text(subtitle_line, 40, 60)

  const head_row: string[] = []
  for (const col of options.columns) {
    head_row.push(col.label)
  }

  const body_rows: string[][] = []
  for (const row of options.rows) {
    const line: string[] = []
    for (const col of options.columns) {
      const value = col.get_value(row)
      line.push(String(value))
    }
    body_rows.push(line)
  }

  autoTable(doc, {
    startY: 74,
    head: [head_row],
    body: body_rows,
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    margin: { left: 40, right: 40 },
  })

  doc.save(`${options.file_base_name}.pdf`)
}

export async function export_table_to_excel<T>(options: Export_Options<T>): Promise<void> {
  const { default: writeXlsxFile } = await import('write-excel-file/browser')

  const sheet_rows: Row[] = []
  const max_lengths: number[] = []

  const header_row: Row = []
  for (const col of options.columns) {
    header_row.push({
      value: col.label,
      type: String,
      fontWeight: 'bold',
      backgroundColor: '#0F172A',
      textColor: '#FFFFFF',
    })
    max_lengths.push(col.label.length)
  }
  sheet_rows.push(header_row)

  for (const row of options.rows) {
    const data_row: Row = []
    for (let col_index = 0; col_index < options.columns.length; col_index++) {
      const col = options.columns[col_index]
      const value = col.get_value(row)
      if (typeof value === 'number') {
        data_row.push({
          value,
          type: Number,
        })
      } else {
        data_row.push({
          value: String(value),
          type: String,
        })
      }

      const text_len = String(value).length
      if (text_len > max_lengths[col_index]) {
        max_lengths[col_index] = text_len
      }
    }
    sheet_rows.push(data_row)
  }

  const column_widths: { width: number }[] = []
  for (const length of max_lengths) {
    column_widths.push({
      width: Math.min(48, Math.max(12, length + 4)),
    })
  }

  const safe_sheet_name = options.title.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Report'
  await writeXlsxFile(sheet_rows, {
    columns: column_widths,
    sheet: safe_sheet_name,
  }).toFile(`${options.file_base_name}.xlsx`)
}
