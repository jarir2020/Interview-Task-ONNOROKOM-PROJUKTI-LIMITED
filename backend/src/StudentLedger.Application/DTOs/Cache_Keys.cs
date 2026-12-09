using System;

namespace StudentLedger.Application.DTOs;

public static class Cache_Keys
{
    public const string branches_list = "cache:branches";
    public const string programs_list = "cache:programs";

    public static string daily_collection(Guid branch_id, string dhaka_date)
    {
        return $"cache:collection:{branch_id}:{dhaka_date}";
    }

    public static string branch_due_report(Guid branch_id)
    {
        return $"cache:due-report:{branch_id}";
    }

    public static string payment_idempotency(string idempotency_key)
    {
        return $"idem:payment:{idempotency_key}";
    }
}
