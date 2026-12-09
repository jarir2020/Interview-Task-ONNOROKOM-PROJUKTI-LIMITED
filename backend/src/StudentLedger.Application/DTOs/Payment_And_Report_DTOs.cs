using System;
using System.Collections.Generic;

namespace StudentLedger.Application.DTOs;

public class Create_Payment_Request
{
    public Guid branch_id { get; set; }
    public long amount { get; set; }
    public DateTimeOffset? received_at { get; set; }
}

public class Record_Payment_Response
{
    public Payment_Item_Response payment { get; set; } = new Payment_Item_Response();
    public long student_total_payable { get; set; }
    public long student_total_paid { get; set; }
    public long student_due { get; set; }
}

public class Reverse_Payment_Request
{
    public string reason { get; set; } = string.Empty;
    public Guid? branch_id { get; set; }
}

public class Reverse_Payment_Response
{
    public Payment_Item_Response payment { get; set; } = new Payment_Item_Response();
    public long student_total_payable { get; set; }
    public long student_total_paid { get; set; }
    public long student_due { get; set; }
}

public class Collection_Payment_Line_Response
{
    public Guid payment_id { get; set; }
    public string receipt_number { get; set; } = string.Empty;
    public Guid student_id { get; set; }
    public string student_name { get; set; } = string.Empty;
    public string student_mobile { get; set; } = string.Empty;
    public long amount { get; set; }
    public DateTimeOffset received_at { get; set; }
    public bool is_reversed { get; set; }
    public DateTimeOffset? reversed_at { get; set; }
}

public class Collection_Reversal_Line_Response
{
    public Guid payment_id { get; set; }
    public string receipt_number { get; set; } = string.Empty;
    public Guid student_id { get; set; }
    public string student_name { get; set; } = string.Empty;
    public string student_mobile { get; set; } = string.Empty;
    public long amount { get; set; }
    public DateTimeOffset original_received_at { get; set; }
    public DateTimeOffset reversed_at { get; set; }
    public string reversal_reason { get; set; } = string.Empty;
    public Guid? reversed_by_branch_id { get; set; }
}

public class Daily_Collection_Response
{
    public Guid branch_id { get; set; }
    public string branch_code { get; set; } = string.Empty;
    public string branch_name { get; set; } = string.Empty;
    public string date { get; set; } = string.Empty;
    public string timezone { get; set; } = "Asia/Dhaka";
    public long total_collected { get; set; }
    public long total_reversed { get; set; }
    public long net_collection { get; set; }
    public int payment_count { get; set; }
    public int reversal_count { get; set; }
    public List<Collection_Payment_Line_Response> payments { get; set; } = new List<Collection_Payment_Line_Response>();
    public List<Collection_Reversal_Line_Response> reversals { get; set; } = new List<Collection_Reversal_Line_Response>();
}

public class Program_Due_Item_Response
{
    public Guid program_id { get; set; }
    public string program_name { get; set; } = string.Empty;
    public int student_count { get; set; }
    public long total_payable { get; set; }
    public long total_paid { get; set; }
    public long total_due { get; set; }
}

public class Branch_Due_Report_Response
{
    public Guid branch_id { get; set; }
    public string branch_code { get; set; } = string.Empty;
    public string branch_name { get; set; } = string.Empty;
    public int total_students { get; set; }
    public long total_payable { get; set; }
    public long total_paid { get; set; }
    public long total_due { get; set; }
    public List<Program_Due_Item_Response> programs { get; set; } = new List<Program_Due_Item_Response>();
}
