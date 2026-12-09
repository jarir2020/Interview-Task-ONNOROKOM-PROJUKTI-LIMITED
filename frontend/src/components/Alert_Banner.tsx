interface Alert_Banner_Props {
  kind: 'error' | 'success' | 'warning'
  message: string
  on_dismiss?: () => void
}

export function Alert_Banner(props: Alert_Banner_Props) {
  let container_classes = 'border-red-300 bg-red-50 text-red-900'
  let button_classes = 'text-red-700 hover:bg-red-100'

  if (props.kind === 'success') {
    container_classes = 'border-emerald-300 bg-emerald-50 text-emerald-900'
    button_classes = 'text-emerald-700 hover:bg-emerald-100'
  } else if (props.kind === 'warning') {
    container_classes = 'border-amber-300 bg-amber-50 text-amber-900'
    button_classes = 'text-amber-700 hover:bg-amber-100'
  }

  return (
    <div
      role="alert"
      className={`flex items-start justify-between gap-3 rounded-md border px-4 py-3 text-sm ${container_classes}`}
    >
      <p className="font-medium leading-relaxed">{props.message}</p>
      {props.on_dismiss ? (
        <button
          type="button"
          onClick={props.on_dismiss}
          className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${button_classes}`}
        >
          Dismiss
        </button>
      ) : null}
    </div>
  )
}
