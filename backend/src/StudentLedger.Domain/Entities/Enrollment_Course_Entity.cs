using System;

namespace StudentLedger.Domain.Entities;

public class Enrollment_Course_Entity
{
    public Guid id { get; set; }
    public Guid student_id { get; set; }
    public Guid course_id { get; set; }
    public string course_name { get; set; } = string.Empty;
    public long fee_snapshot { get; set; }
}
