using System;

namespace StudentLedger.Domain.Helpers;

public static class Receipt_Formatter
{
    public const int max_branch_number = 999;
    public const long max_sequence_per_branch = 9_999_999;

    public static string format_branch_code(int branch_number)
    {
        if (branch_number < 1 || branch_number > max_branch_number)
        {
            throw new ArgumentOutOfRangeException(nameof(branch_number), "Branch number must be between 1 and 999.");
        }

        return branch_number.ToString("D3");
    }

    public static string format_receipt_number(string branch_code, long allocated_sequence)
    {
        if (string.IsNullOrWhiteSpace(branch_code) || branch_code.Length != 3)
        {
            throw new ArgumentException("Branch code must be exactly 3 digits.", nameof(branch_code));
        }

        foreach (char character in branch_code)
        {
            if (character < '0' || character > '9')
            {
                throw new ArgumentException("Branch code must contain numeric digits only.", nameof(branch_code));
            }
        }

        if (allocated_sequence < 1 || allocated_sequence > max_sequence_per_branch)
        {
            throw new ArgumentOutOfRangeException(nameof(allocated_sequence), "Receipt sequence must be between 1 and 9,999,999.");
        }

        string sequence_part = allocated_sequence.ToString("D7");
        return $"{branch_code}{sequence_part}";
    }
}
