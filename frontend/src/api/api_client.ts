import type {
  Branch_Due_Report_Response,
  Branch_Response,
  Course_Response,
  Create_Payment_Request,
  Create_Program_Request,
  Create_Student_Request,
  Daily_Collection_Response,
  Program_Response,
  Record_Payment_Response,
  Reverse_Payment_Request,
  Reverse_Payment_Response,
  Student_Detail_Response,
  Student_Summary_Response,
} from './types'

const raw_base_url = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'
const api_base_url = raw_base_url.replace(/\/+$/, '')

export class Api_Client_Error extends Error {
  status_code: number
  error_code: string

  constructor(message: string, status_code: number, error_code: string) {
    super(message)
    this.name = 'Api_Client_Error'
    this.status_code = status_code
    this.error_code = error_code
  }
}

export function get_api_base_url(): string {
  return api_base_url
}

export function get_error_message(err: unknown): string {
  if (err instanceof Api_Client_Error) {
    return err.message
  }
  if (err instanceof Error) {
    return err.message
  }
  return 'An unexpected error occurred. Please try again.'
}

async function request_json<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const url = `${api_base_url}${path}`

  let response: Response
  try {
    response = await fetch(url, options)
  } catch {
    throw new Api_Client_Error(
      `Cannot connect to backend server at ${api_base_url}. Please ensure the backend service is running.`,
      0,
      'network_unreachable',
    )
  }

  const raw_text = await response.text()
  let parsed_body: Record<string, unknown> | null = null

  if (raw_text) {
    try {
      parsed_body = JSON.parse(raw_text) as Record<string, unknown>
    } catch {
      parsed_body = null
    }
  }

  if (!response.ok) {
    const server_message =
      parsed_body && typeof parsed_body.error === 'string'
        ? parsed_body.error
        : `Request failed with status ${response.status}.`
    const server_code =
      parsed_body && typeof parsed_body.code === 'string'
        ? parsed_body.code
        : `http_${response.status}`

    throw new Api_Client_Error(server_message, response.status, server_code)
  }

  if (response.status === 204 || !raw_text) {
    return undefined as T
  }

  if (parsed_body === null) {
    throw new Api_Client_Error('Received invalid JSON from server.', response.status, 'invalid_json')
  }

  return parsed_body as T
}

export async function fetch_branches(): Promise<Branch_Response[]> {
  return request_json<Branch_Response[]>('/branches')
}

export async function create_branch(name: string): Promise<Branch_Response> {
  return request_json<Branch_Response>('/branches', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function update_branch(branch_id: string, name: string): Promise<Branch_Response> {
  return request_json<Branch_Response>(`/branches/${branch_id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function delete_branch(branch_id: string): Promise<void> {
  await request_json<void>(`/branches/${branch_id}`, {
    method: 'DELETE',
  })
}

export async function fetch_programs(): Promise<Program_Response[]> {
  return request_json<Program_Response[]>('/programs')
}

export async function create_program(payload: Create_Program_Request): Promise<Program_Response> {
  return request_json<Program_Response>('/programs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function update_program(program_id: string, name: string): Promise<Program_Response> {
  return request_json<Program_Response>(`/programs/${program_id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name }),
  })
}

export async function delete_program(program_id: string): Promise<void> {
  await request_json<void>(`/programs/${program_id}`, {
    method: 'DELETE',
  })
}

export async function update_course(
  course_id: string,
  payload: { name?: string; fee: number },
): Promise<Course_Response> {
  return request_json<Course_Response>(`/courses/${course_id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function update_course_fee(course_id: string, fee: number): Promise<Course_Response> {
  return update_course(course_id, { fee })
}

export async function add_course_to_program(
  program_id: string,
  payload: { name: string; fee: number },
): Promise<Course_Response> {
  return request_json<Course_Response>(`/programs/${program_id}/courses`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function delete_course(course_id: string): Promise<void> {
  await request_json<void>(`/courses/${course_id}`, {
    method: 'DELETE',
  })
}

export async function enroll_student(payload: Create_Student_Request): Promise<Student_Detail_Response> {
  return request_json<Student_Detail_Response>('/students', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function fetch_students(search?: string): Promise<Student_Summary_Response[]> {
  const trimmed = search ? search.trim() : ''
  const path = trimmed ? `/students?search=${encodeURIComponent(trimmed)}` : '/students'
  return request_json<Student_Summary_Response[]>(path)
}

export async function fetch_student_detail(student_id: string): Promise<Student_Detail_Response> {
  return request_json<Student_Detail_Response>(`/students/${student_id}`)
}

export async function update_student(
  student_id: string,
  payload: { name: string; mobile: string },
): Promise<Student_Detail_Response> {
  return request_json<Student_Detail_Response>(`/students/${student_id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function delete_student(student_id: string): Promise<void> {
  await request_json<void>(`/students/${student_id}`, {
    method: 'DELETE',
  })
}

export async function record_payment(
  student_id: string,
  payload: Create_Payment_Request,
  idempotency_key: string,
): Promise<Record_Payment_Response> {
  return request_json<Record_Payment_Response>(`/students/${student_id}/payments`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotency_key,
    },
    body: JSON.stringify(payload),
  })
}

export async function reverse_payment(
  payment_id: string,
  payload: Reverse_Payment_Request,
): Promise<Reverse_Payment_Response> {
  return request_json<Reverse_Payment_Response>(`/payments/${payment_id}/reversal`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
}

export async function fetch_daily_collection(
  branch_id: string,
  date_string: string,
): Promise<Daily_Collection_Response> {
  const query = new URLSearchParams({ date: date_string }).toString()
  return request_json<Daily_Collection_Response>(`/branches/${branch_id}/collections?${query}`)
}

export async function fetch_branch_due_report(branch_id: string): Promise<Branch_Due_Report_Response> {
  return request_json<Branch_Due_Report_Response>(`/branches/${branch_id}/due-report`)
}
