using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Npgsql;
using StackExchange.Redis;

namespace StudentLedger.Api.Controllers;

[ApiController]
public class Health_Controller : ControllerBase
{
    private readonly NpgsqlDataSource data_source;
    private readonly IConnectionMultiplexer redis_multiplexer;

    public Health_Controller(NpgsqlDataSource data_source, IConnectionMultiplexer redis_multiplexer)
    {
        this.data_source = data_source;
        this.redis_multiplexer = redis_multiplexer;
    }

    [HttpGet("/health")]
    public async Task<IActionResult> get_health(CancellationToken cancellation_token)
    {
        bool postgres_ok = false;
        bool redis_ok = false;

        try
        {
            await using NpgsqlConnection connection = await this.data_source.OpenConnectionAsync(cancellation_token);
            await using NpgsqlCommand command = new NpgsqlCommand("SELECT 1;", connection);
            object? result = await command.ExecuteScalarAsync(cancellation_token);
            postgres_ok = result != null && Convert.ToInt32(result) == 1;
        }
        catch
        {
            postgres_ok = false;
        }

        try
        {
            IDatabase redis_db = this.redis_multiplexer.GetDatabase();
            TimeSpan ping_duration = await redis_db.PingAsync();
            redis_ok = ping_duration >= TimeSpan.Zero;
        }
        catch
        {
            redis_ok = false;
        }

        Health_Status_Response payload = new Health_Status_Response
        {
            status = postgres_ok && redis_ok ? "healthy" : "unhealthy",
            postgres = postgres_ok ? "up" : "down",
            redis = redis_ok ? "up" : "down",
            utc_time = DateTimeOffset.UtcNow
        };

        if (!postgres_ok || !redis_ok)
        {
            return StatusCode(503, payload);
        }

        return Ok(payload);
    }
}

public class Health_Status_Response
{
    public string status { get; set; } = string.Empty;
    public string postgres { get; set; } = string.Empty;
    public string redis { get; set; } = string.Empty;
    public DateTimeOffset utc_time { get; set; }
}
