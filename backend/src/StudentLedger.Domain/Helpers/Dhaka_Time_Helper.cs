using System;

namespace StudentLedger.Domain.Helpers;

public static class Dhaka_Time_Helper
{
    private static readonly TimeZoneInfo dhaka_time_zone = resolve_dhaka_time_zone();

    public static TimeZoneInfo get_time_zone()
    {
        return dhaka_time_zone;
    }

    public static (DateTimeOffset start_utc, DateTimeOffset end_utc_exclusive) get_dhaka_day_utc_bounds(DateOnly dhaka_date)
    {
        DateTime start_local = dhaka_date.ToDateTime(TimeOnly.MinValue);
        DateTime end_local = dhaka_date.AddDays(1).ToDateTime(TimeOnly.MinValue);

        TimeSpan start_offset = dhaka_time_zone.GetUtcOffset(start_local);
        TimeSpan end_offset = dhaka_time_zone.GetUtcOffset(end_local);

        DateTimeOffset start_utc = new DateTimeOffset(start_local, start_offset).ToUniversalTime();
        DateTimeOffset end_utc_exclusive = new DateTimeOffset(end_local, end_offset).ToUniversalTime();

        return (start_utc, end_utc_exclusive);
    }

    public static DateOnly to_dhaka_date(DateTimeOffset timestamp)
    {
        DateTimeOffset dhaka_time = TimeZoneInfo.ConvertTime(timestamp, dhaka_time_zone);
        return DateOnly.FromDateTime(dhaka_time.DateTime);
    }

    public static string format_dhaka_date_string(DateTimeOffset timestamp)
    {
        DateOnly dhaka_date = to_dhaka_date(timestamp);
        return dhaka_date.ToString("yyyy-MM-dd");
    }

    public static DateOnly get_today_dhaka_date(DateTimeOffset current_utc)
    {
        return to_dhaka_date(current_utc);
    }

    public static bool is_in_future(DateTimeOffset candidate_timestamp, DateTimeOffset current_utc)
    {
        return candidate_timestamp.ToUniversalTime() > current_utc.ToUniversalTime();
    }

    private static TimeZoneInfo resolve_dhaka_time_zone()
    {
        string[] candidate_ids = new[] { "Asia/Dhaka", "Bangladesh Standard Time" };
        foreach (string zone_id in candidate_ids)
        {
            try
            {
                return TimeZoneInfo.FindSystemTimeZoneById(zone_id);
            }
            catch (TimeZoneNotFoundException)
            {
            }
            catch (InvalidTimeZoneException)
            {
            }
        }

        // Bangladesh uses fixed UTC+6 without daylight saving time.
        return TimeZoneInfo.CreateCustomTimeZone("Asia/Dhaka", TimeSpan.FromHours(6), "Asia/Dhaka", "Asia/Dhaka");
    }
}
