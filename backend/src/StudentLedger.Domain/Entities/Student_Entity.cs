using System;
using System.Collections.Generic;

namespace StudentLedger.Domain.Entities;

public class Student_Entity
{
    public Guid id { get; set; }
    public string name { get; set; } = string.Empty;
    public string mobile { get; set; } = string.Empty;
    public Guid branch_id { get; set; }
    public Guid program_id { get; set; }
    public long total_fee { get; set; }
    public decimal discount_percent { get; set; }
    public long discount_amount { get; set; }
    public long total_payable { get; set; }
    public DateTimeOffset created_at { get; set; }
    public List<Enrollment_Course_Entity> enrolled_courses { get; set; } = new List<Enrollment_Course_Entity>();
    public List<Payment_Entity> payments { get; set; } = new List<Payment_Entity>();
}
