using System;

namespace StudentLedger.Application.DTOs;

public class Create_Branch_Request
{
    public string name { get; set; } = string.Empty;
}

public class Update_Branch_Request
{
    public string name { get; set; } = string.Empty;
}

public class Branch_Response
{
    public Guid id { get; set; }
    public string code { get; set; } = string.Empty;
    public string name { get; set; } = string.Empty;
    public DateTimeOffset created_at { get; set; }
}
