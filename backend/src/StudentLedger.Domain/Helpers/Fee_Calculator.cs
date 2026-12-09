using System;

namespace StudentLedger.Domain.Helpers;

public static class Fee_Calculator
{
    public static bool is_valid_discount_percent(decimal discount_percent)
    {
        if (discount_percent < 0m || discount_percent > 100m)
        {
            return false;
        }

        // Spec allows at most 2 decimal places for discount_percent.
        decimal rounded = decimal.Round(discount_percent, 2, MidpointRounding.AwayFromZero);
        return rounded == discount_percent;
    }

    public static long calculate_discount_amount(long total_fee, decimal discount_percent)
    {
        if (total_fee < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(total_fee), "Total fee cannot be negative.");
        }

        if (!is_valid_discount_percent(discount_percent))
        {
            throw new ArgumentOutOfRangeException(nameof(discount_percent), "Discount percent must be between 0 and 100 with up to 2 decimal places.");
        }

        decimal raw_discount = ((decimal)total_fee * discount_percent) / 100m;

        // Spec requires half-up rounding to integer Taka (e.g. 87.5 -> 88).
        decimal rounded_discount = Math.Round(raw_discount, 0, MidpointRounding.AwayFromZero);
        return (long)rounded_discount;
    }

    public static long calculate_total_payable(long total_fee, long discount_amount)
    {
        if (total_fee < 0)
        {
            throw new ArgumentOutOfRangeException(nameof(total_fee), "Total fee cannot be negative.");
        }

        if (discount_amount < 0 || discount_amount > total_fee)
        {
            throw new ArgumentOutOfRangeException(nameof(discount_amount), "Discount amount must be between 0 and total fee.");
        }

        return total_fee - discount_amount;
    }

    public static long calculate_remaining_due(long total_payable, long total_paid)
    {
        return total_payable - total_paid;
    }
}
