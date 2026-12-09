using System;

namespace StudentLedger.Domain.Entities;

public class Payment_Entity
{
    public Guid id { get; set; }
    public Guid student_id { get; set; }
    public Guid branch_id { get; set; }
    public string receipt_number { get; set; } = string.Empty;
    public long amount { get; set; }
    public DateTimeOffset received_at { get; set; }
    public DateTimeOffset created_at { get; set; }
    public DateTimeOffset? reversed_at { get; set; }
    public string? reversal_reason { get; set; }
    public Guid? reversed_by_branch_id { get; set; }
}
