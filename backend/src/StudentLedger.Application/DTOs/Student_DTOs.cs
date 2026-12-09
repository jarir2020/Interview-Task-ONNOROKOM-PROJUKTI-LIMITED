using System;
using System.Collections.Generic;

namespace StudentLedger.Application.DTOs;

public class Create_Student_Request
{
    public string name { get; set; } = string.Empty;
    public string mobile { get; set; } = string.Empty;
    public Guid? branch_id { get; set; }
    public Guid program_id { get; set; }
    public List<Guid> course_ids { get; set; } = new List<Guid>();
    public decimal discount_percent { get; set; }
}

public class Update_Student_Request
{
    public string name { get; set; } = string.Empty;
    public string mobile { get; set; } = string.Empty;
}

public class Enrolled_Course_Snapshot_Response
{
    public Guid course_id { get; set; }
    public string course_name { get; set; } = string.Empty;
    public long fee { get; set; }
}

public class Student_Summary_Response
{
    public Guid id { get; set; }
    public string name { get; set; } = string.Empty;
    public string mobile { get; set; } = string.Empty;
    public Guid branch_id { get; set; }
    public string branch_name { get; set; } = string.Empty;
    public string branch_code { get; set; } = string.Empty;
    public Guid program_id { get; set; }
    public string program_name { get; set; } = string.Empty;
    public long total_fee { get; set; }
    public decimal discount_percent { get; set; }
    public long discount_amount { get; set; }
    public long total_payable { get; set; }
    public long total_paid { get; set; }
    public long due { get; set; }
    public DateTimeOffset created_at { get; set; }
}

public class Payment_Item_Response
{
    public Guid id { get; set; }
    public Guid student_id { get; set; }
    public Guid branch_id { get; set; }
    public string branch_name { get; set; } = string.Empty;
    public string branch_code { get; set; } = string.Empty;
    public string receipt_number { get; set; } = string.Empty;
    public long amount { get; set; }
    public DateTimeOffset received_at { get; set; }
    public DateTimeOffset created_at { get; set; }
    public bool is_reversed { get; set; }
    public DateTimeOffset? reversed_at { get; set; }
    public string? reversal_reason { get; set; }
    public Guid? reversed_by_branch_id { get; set; }
}

public class Student_Detail_Response
{
    public Guid id { get; set; }
    public string name { get; set; } = string.Empty;
    public string mobile { get; set; } = string.Empty;
    public Guid branch_id { get; set; }
    public string branch_name { get; set; } = string.Empty;
    public string branch_code { get; set; } = string.Empty;
    public Guid program_id { get; set; }
    public string program_name { get; set; } = string.Empty;
    public long total_fee { get; set; }
    public decimal discount_percent { get; set; }
    public long discount_amount { get; set; }
    public long total_payable { get; set; }
    public long total_paid { get; set; }
    public long due { get; set; }
    public DateTimeOffset created_at { get; set; }
    public List<Enrolled_Course_Snapshot_Response> courses { get; set; } = new List<Enrolled_Course_Snapshot_Response>();
    public List<Payment_Item_Response> payments { get; set; } = new List<Payment_Item_Response>();
}
