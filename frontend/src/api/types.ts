export interface Branch_Response {
  id: string
  code: string
  name: string
  created_at: string
}

export interface Course_Response {
  id: string
  program_id: string
  name: string
  fee: number
  created_at: string
  updated_at: string
}

export interface Program_Response {
  id: string
  name: string
  created_at: string
  courses: Course_Response[]
}

export interface Create_Course_Input {
  name: string
  fee: number
}

export interface Create_Program_Request {
  name: string
  courses: Create_Course_Input[]
}

export interface Create_Student_Request {
  name: string
  mobile: string
  branch_id: string
  program_id: string
  course_ids: string[]
  discount_percent: number
}

export interface Enrolled_Course_Snapshot {
  course_id: string
  course_name: string
  fee: number
}

export interface Student_Summary_Response {
  id: string
  name: string
  mobile: string
  branch_id: string
  branch_name: string
  branch_code: string
  program_id: string
  program_name: string
  total_fee: number
  discount_percent: number
  discount_amount: number
  total_payable: number
  total_paid: number
  due: number
  created_at: string
}

export interface Payment_Item_Response {
  id: string
  student_id: string
  branch_id: string
  branch_name: string
  branch_code: string
  receipt_number: string
  amount: number
  received_at: string
  created_at: string
  is_reversed: boolean
  reversed_at: string | null
  reversal_reason: string | null
  reversed_by_branch_id: string | null
}

export interface Student_Detail_Response extends Student_Summary_Response {
  courses: Enrolled_Course_Snapshot[]
  payments: Payment_Item_Response[]
}

export interface Create_Payment_Request {
  branch_id: string
  amount: number
  received_at?: string | null
}

export interface Record_Payment_Response {
  payment: Payment_Item_Response
  student_total_payable: number
  student_total_paid: number
  student_due: number
}

export interface Reverse_Payment_Request {
  reason: string
  branch_id?: string | null
}

export interface Reverse_Payment_Response {
  payment: Payment_Item_Response
  student_total_payable: number
  student_total_paid: number
  student_due: number
}

export interface Collection_Payment_Line {
  payment_id: string
  receipt_number: string
  student_id: string
  student_name: string
  student_mobile: string
  amount: number
  received_at: string
  is_reversed: boolean
  reversed_at: string | null
}

export interface Collection_Reversal_Line {
  payment_id: string
  receipt_number: string
  student_id: string
  student_name: string
  student_mobile: string
  amount: number
  original_received_at: string
  reversed_at: string
  reversal_reason: string
  reversed_by_branch_id: string | null
}

export interface Daily_Collection_Response {
  branch_id: string
  branch_code: string
  branch_name: string
  date: string
  timezone: string
  total_collected: number
  total_reversed: number
  net_collection: number
  payment_count: number
  reversal_count: number
  payments: Collection_Payment_Line[]
  reversals: Collection_Reversal_Line[]
}

export interface Program_Due_Item {
  program_id: string
  program_name: string
  student_count: number
  total_payable: number
  total_paid: number
  total_due: number
}

export interface Branch_Due_Report_Response {
  branch_id: string
  branch_code: string
  branch_name: string
  total_students: number
  total_payable: number
  total_paid: number
  total_due: number
  programs: Program_Due_Item[]
}
