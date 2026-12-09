import { format_course_fee } from '../utils/dhaka_time'

interface Course_Fee_Label_Props {
  fee: number
  bold?: boolean
}

export function Course_Fee_Label(props: Course_Fee_Label_Props) {
  if (props.fee === 0) {
    return (
      <span className="inline-flex rounded bg-emerald-50 px-2 py-0.5 font-sans text-xs font-semibold text-emerald-700">
        {format_course_fee(props.fee)}
      </span>
    )
  }

  const text_class = props.bold ? 'font-semibold text-slate-900' : 'text-slate-800'
  return <span className={`font-mono ${text_class}`}>{format_course_fee(props.fee)}</span>
}
