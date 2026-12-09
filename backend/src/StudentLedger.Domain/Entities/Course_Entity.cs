using System;

namespace StudentLedger.Domain.Entities;

public class Course_Entity
{
    public Guid id { get; set; }
    public Guid program_id { get; set; }
    public string name { get; set; } = string.Empty;
    public long fee { get; set; }
    public DateTimeOffset created_at { get; set; }
    public DateTimeOffset updated_at { get; set; }
}
