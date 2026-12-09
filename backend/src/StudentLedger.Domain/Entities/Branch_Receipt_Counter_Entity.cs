using System;

namespace StudentLedger.Domain.Entities;

public class Branch_Receipt_Counter_Entity
{
    public Guid branch_id { get; set; }
    public long last_seq { get; set; }
}
