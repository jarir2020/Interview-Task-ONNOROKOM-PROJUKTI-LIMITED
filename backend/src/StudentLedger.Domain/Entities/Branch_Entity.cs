using System;

namespace StudentLedger.Domain.Entities;

public class Branch_Entity
{
    public Guid id { get; set; }
    public string code { get; set; } = string.Empty;
    public string name { get; set; } = string.Empty;
    public DateTimeOffset created_at { get; set; }
}
