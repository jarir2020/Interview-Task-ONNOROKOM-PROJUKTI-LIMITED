export const MAX_BRANCH_NAME_LENGTH = 120
export const MAX_PROGRAM_NAME_LENGTH = 160
export const MAX_COURSE_NAME_LENGTH = 160
export const MAX_STUDENT_NAME_LENGTH = 160
export const MAX_MOBILE_LENGTH = 30
export const MAX_REVERSAL_REASON_LENGTH = 500
export const MAX_SAFE_TAKA = 9_000_000_000

export function validate_required_text(
  raw_value: string,
  label: string,
  max_length: number,
): string {
  const trimmed = raw_value.trim()
  if (!trimmed) {
    return `${label} is required.`
  }

  if (trimmed.length > max_length) {
    return `${label} cannot exceed ${max_length} characters.`
  }

  return ''
}

export function validate_mobile_number(raw_value: string): string {
  const trimmed = raw_value.trim()
  if (!trimmed) {
    return 'Mobile number is required.'
  }

  if (trimmed.length > MAX_MOBILE_LENGTH) {
    return `Mobile number cannot exceed ${MAX_MOBILE_LENGTH} characters.`
  }

  if (!/^[+\d\s()-]+$/.test(trimmed)) {
    return 'Mobile number can only contain digits, spaces, +, -, or parentheses.'
  }

  const digits_only = trimmed.replace(/\D/g, '')
  if (digits_only.length < 6 || digits_only.length > 15) {
    return 'Please enter a valid mobile number (6 to 15 digits, e.g., 01711000000).'
  }

  return ''
}

export function parse_and_validate_course_fee(
  raw_fee: string,
  course_label?: string,
): { error: string; value: number } {
  const prefix = course_label ? `Fee for "${course_label}"` : 'Course fee'
  const trimmed = raw_fee.trim()

  if (!trimmed) {
    return {
      error: `${prefix} is required (enter 0 for Free or whole Taka).`,
      value: 0,
    }
  }

  if (trimmed.startsWith('-')) {
    return {
      error: `${prefix} cannot be negative. Enter 0 for a Free course or a positive whole number in Taka.`,
      value: 0,
    }
  }

  if (!/^\d+$/.test(trimmed)) {
    return {
      error: `${prefix} must be a whole number in integer Taka (no decimals).`,
      value: 0,
    }
  }

  const parsed = Number(trimmed)
  if (!Number.isSafeInteger(parsed) || parsed > MAX_SAFE_TAKA) {
    return {
      error: `${prefix} is too large.`,
      value: 0,
    }
  }

  return { error: '', value: parsed }
}

export function parse_and_validate_payment_amount(
  raw_amount: string,
  remaining_due: number,
): { error: string; value: number } {
  const trimmed = raw_amount.trim()
  if (!trimmed) {
    return {
      error: 'Payment amount is required.',
      value: 0,
    }
  }

  if (!/^-?\d+$/.test(trimmed)) {
    return {
      error: 'Payment amount must be a whole number (integer Taka, no decimals).',
      value: 0,
    }
  }

  const parsed = Number(trimmed)
  if (parsed <= 0) {
    return {
      error: 'Payment amount must be greater than 0 Taka.',
      value: 0,
    }
  }

  if (!Number.isSafeInteger(parsed) || parsed > MAX_SAFE_TAKA) {
    return {
      error: 'Payment amount is too large.',
      value: 0,
    }
  }

  if (remaining_due <= 0) {
    return {
      error: 'This student has no remaining due (Current Due is 0 Tk).',
      value: 0,
    }
  }

  if (parsed > remaining_due) {
    return {
      error: `Payment amount (${parsed.toLocaleString('en-US')} Tk) cannot exceed Current Due (${remaining_due.toLocaleString('en-US')} Tk).`,
      value: 0,
    }
  }

  return { error: '', value: parsed }
}

export function parse_and_validate_discount_percent(
  raw_discount: string,
): { error: string; value: number } {
  const trimmed = raw_discount.trim() === '' ? '0' : raw_discount.trim()

  if (trimmed.startsWith('-')) {
    return {
      error: 'Discount percent cannot be negative (must be between 0 and 100).',
      value: 0,
    }
  }

  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return {
      error: 'Discount percent must be between 0 and 100 with at most 2 decimal places.',
      value: 0,
    }
  }

  const parsed = Number(trimmed)
  if (parsed < 0 || parsed > 100) {
    return {
      error: 'Discount percent must be between 0 and 100.',
      value: 0,
    }
  }

  return { error: '', value: parsed }
}
