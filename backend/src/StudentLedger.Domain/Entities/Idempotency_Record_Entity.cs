using System;

namespace StudentLedger.Domain.Entities;

public class Idempotency_Record_Entity
{
    public string idempotency_key { get; set; } = string.Empty;
    public string endpoint { get; set; } = string.Empty;
    public string request_hash { get; set; } = string.Empty;
    public int status_code { get; set; }
    public string response_json { get; set; } = string.Empty;
    public DateTimeOffset created_at { get; set; }
}
