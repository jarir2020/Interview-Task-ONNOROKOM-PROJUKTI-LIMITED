using System;
using System.Collections.Generic;

namespace StudentLedger.Application.DTOs;

public class Create_Course_Input
{
    public string name { get; set; } = string.Empty;
    public long fee { get; set; }
}

public class Create_Program_Request
{
    public string name { get; set; } = string.Empty;
    public List<Create_Course_Input> courses { get; set; } = new List<Create_Course_Input>();
}

public class Update_Program_Request
{
    public string name { get; set; } = string.Empty;
}

public class Update_Course_Fee_Request
{
    public string? name { get; set; }
    public long fee { get; set; }
}

public class Course_Response
{
    public Guid id { get; set; }
    public Guid program_id { get; set; }
    public string name { get; set; } = string.Empty;
    public long fee { get; set; }
    public DateTimeOffset created_at { get; set; }
    public DateTimeOffset updated_at { get; set; }
}

public class Program_Response
{
    public Guid id { get; set; }
    public string name { get; set; } = string.Empty;
    public DateTimeOffset created_at { get; set; }
    public List<Course_Response> courses { get; set; } = new List<Course_Response>();
}
