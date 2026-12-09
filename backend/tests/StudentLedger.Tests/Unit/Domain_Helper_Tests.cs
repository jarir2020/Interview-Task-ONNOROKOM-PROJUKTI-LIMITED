using System;
using StudentLedger.Domain.Helpers;

namespace StudentLedger.Tests.Unit;

public class Domain_Helper_Tests
{
    [Fact]
    public void calculate_discount_amount_rounds_half_up_away_from_zero()
    {
        long discount_for_87_5 = Fee_Calculator.calculate_discount_amount(1750, 5m);
        Assert.Equal(88, discount_for_87_5);

        long discount_for_86_5 = Fee_Calculator.calculate_discount_amount(1730, 5m);
        Assert.Equal(87, discount_for_86_5);

        long discount_for_87_4 = Fee_Calculator.calculate_discount_amount(1748, 5m);
        Assert.Equal(87, discount_for_87_4);
    }

    [Fact]
    public void calculate_discount_amount_handles_zero_and_hundred_percent()
    {
        Assert.Equal(0, Fee_Calculator.calculate_discount_amount(10000, 0m));
        Assert.Equal(10000, Fee_Calculator.calculate_discount_amount(10000, 100m));
        Assert.Equal(1500, Fee_Calculator.calculate_discount_amount(10000, 15.00m));
    }

    [Theory]
    [InlineData(-0.01)]
    [InlineData(100.01)]
    [InlineData(12.345)]
    [InlineData(0.001)]
    public void is_valid_discount_percent_rejects_out_of_range_or_more_than_two_decimals(decimal invalid_percent)
    {
        Assert.False(Fee_Calculator.is_valid_discount_percent(invalid_percent));
    }

    [Theory]
    [InlineData(0)]
    [InlineData(15)]
    [InlineData(12.5)]
    [InlineData(12.75)]
    [InlineData(100)]
    public void is_valid_discount_percent_accepts_valid_values(decimal valid_percent)
    {
        Assert.True(Fee_Calculator.is_valid_discount_percent(valid_percent));
    }

    [Fact]
    public void format_receipt_number_produces_ten_digit_branch_prefixed_code()
    {
        string branch_code = Receipt_Formatter.format_branch_code(1);
        Assert.Equal("001", branch_code);

        string first_receipt = Receipt_Formatter.format_receipt_number(branch_code, 1);
        Assert.Equal("0010000001", first_receipt);
        Assert.Equal(10, first_receipt.Length);

        string branch_12_receipt = Receipt_Formatter.format_receipt_number(Receipt_Formatter.format_branch_code(12), 456);
        Assert.Equal("0120000456", branch_12_receipt);
        Assert.Equal(10, branch_12_receipt.Length);
    }

    [Fact]
    public void dhaka_day_bounds_match_utc_plus_six_midnight()
    {
        DateOnly dhaka_date = new DateOnly(2026, 12, 9);
        (DateTimeOffset start_utc, DateTimeOffset end_utc_exclusive) = Dhaka_Time_Helper.get_dhaka_day_utc_bounds(dhaka_date);

        // 2026-12-09 00:00:00 +06:00 == 2026-12-08 18:00:00 Z
        Assert.Equal(new DateTimeOffset(2026, 12, 8, 18, 0, 0, TimeSpan.Zero), start_utc);
        // 2026-12-10 00:00:00 +06:00 == 2026-12-09 18:00:00 Z
        Assert.Equal(new DateTimeOffset(2026, 12, 9, 18, 0, 0, TimeSpan.Zero), end_utc_exclusive);

        // 2026-12-09 17:59:59 UTC is 2026-12-09 23:59:59 +06:00 -> still Dec 9 in Dhaka
        DateTimeOffset before_midnight_dhaka = new DateTimeOffset(2026, 12, 9, 17, 59, 59, TimeSpan.Zero);
        Assert.Equal("2026-12-09", Dhaka_Time_Helper.format_dhaka_date_string(before_midnight_dhaka));

        // 2026-12-09 18:00:00 UTC is 2026-12-10 00:00:00 +06:00 -> Dec 10 in Dhaka
        DateTimeOffset after_midnight_dhaka = new DateTimeOffset(2026, 12, 9, 18, 0, 0, TimeSpan.Zero);
        Assert.Equal("2026-12-10", Dhaka_Time_Helper.format_dhaka_date_string(after_midnight_dhaka));
    }
}
