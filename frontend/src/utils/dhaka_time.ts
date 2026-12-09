const dhaka_timezone = 'Asia/Dhaka'

const dhaka_datetime_formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: dhaka_timezone,
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
})

const dhaka_date_iso_formatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: dhaka_timezone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const dhaka_clock_formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: dhaka_timezone,
  year: 'numeric',
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true,
})

export function format_dhaka_datetime(iso_string: string | null | undefined): string {
  if (!iso_string) {
    return '-'
  }

  const parsed_date = new Date(iso_string)
  if (Number.isNaN(parsed_date.getTime())) {
    return iso_string
  }

  return dhaka_datetime_formatter.format(parsed_date)
}

export function format_dhaka_header_clock(now: Date): string {
  return dhaka_clock_formatter.format(now)
}

export function get_today_dhaka_date(): string {
  return dhaka_date_iso_formatter.format(new Date())
}

export function dhaka_local_input_to_iso(local_input_value: string): string | null {
  const trimmed = local_input_value.trim()
  if (!trimmed) {
    return null
  }

  // Interpret datetime-local inputs explicitly as Bangladesh time (+06:00) regardless of client OS timezone.
  if (trimmed.length === 16) {
    return `${trimmed}:00+06:00`
  }

  return `${trimmed}+06:00`
}

export function format_taka(amount: number): string {
  return `${amount.toLocaleString('en-US')} Tk`
}

export function format_course_fee(fee: number): string {
  if (fee === 0) {
    return 'Free'
  }
  return format_taka(fee)
}

export function calculate_discount_preview(total_fee: number, discount_percent: number): {
  discount_amount: number
  total_payable: number
} {
  if (total_fee <= 0 || Number.isNaN(discount_percent) || discount_percent <= 0) {
    return {
      discount_amount: 0,
      total_payable: Math.max(0, total_fee),
    }
  }

  const raw_discount = (total_fee * discount_percent) / 100
  // Math.round on non-negative values rounds .5 up (e.g., 87.5 -> 88), matching backend AwayFromZero.
  const discount_amount = Math.round(raw_discount)
  const total_payable = Math.max(0, total_fee - discount_amount)

  return {
    discount_amount,
    total_payable,
  }
}

export function create_idempotency_key(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  const random_part = Math.random().toString(36).slice(2, 12)
  return `idem-${Date.now()}-${random_part}`
}
