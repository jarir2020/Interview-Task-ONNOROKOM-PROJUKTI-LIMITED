using System;
using System.Collections.Generic;

namespace StudentLedger.Domain.Entities;

public class Program_Entity
{
    public Guid id { get; set; }
    public string name { get; set; } = string.Empty;
    public DateTimeOffset created_at { get; set; }
    public List<Course_Entity> courses { get; set; } = new List<Course_Entity>();
}
