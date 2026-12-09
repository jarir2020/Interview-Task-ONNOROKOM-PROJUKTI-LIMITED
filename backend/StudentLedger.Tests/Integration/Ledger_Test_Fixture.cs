using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.Configuration;
using Npgsql;
using StackExchange.Redis;

namespace StudentLedger.Tests.Integration;

[CollectionDefinition("PostgresRedis", DisableParallelization = true)]
public class Postgres_Redis_Collection : ICollectionFixture<Ledger_Test_Fixture>
{
}

public class Ledger_Test_Fixture : IAsyncLifetime
{
    public static readonly JsonSerializerOptions json_options = new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    public string postgres_connection { get; }
    public string redis_connection { get; }

    public Ledger_Test_Fixture()
    {
        string? env_pg = Environment.GetEnvironmentVariable("TEST_POSTGRES_CONNECTION");
        this.postgres_connection = string.IsNullOrWhiteSpace(env_pg)
            ? "Host=127.0.0.1;Port=5432;Database=student_ledger_test;Username=student_ledger;Password=student_ledger_dev"
            : env_pg;

        string? env_redis = Environment.GetEnvironmentVariable("TEST_REDIS_CONNECTION");
        this.redis_connection = string.IsNullOrWhiteSpace(env_redis)
            ? "127.0.0.1:6379,defaultDatabase=15,allowAdmin=true,abortConnect=false"
            : env_redis;
    }

    public async Task InitializeAsync()
    {
        using Ledger_App_Factory factory = create_factory();
        using HttpClient client = factory.CreateClient();
        HttpResponseMessage health_response = await client.GetAsync("/health");
        health_response.EnsureSuccessStatusCode();
        await reset_state_async();
    }

    public Task DisposeAsync()
    {
        return Task.CompletedTask;
    }

    public Ledger_App_Factory create_factory()
    {
        return new Ledger_App_Factory(this.postgres_connection, this.redis_connection);
    }

    public async Task reset_state_async()
    {
        await using NpgsqlConnection pg_conn = new NpgsqlConnection(this.postgres_connection);
        await pg_conn.OpenAsync();
        await using NpgsqlCommand truncate_cmd = new NpgsqlCommand(@"
            TRUNCATE TABLE
                idempotency_records,
                payments,
                enrollment_courses,
                students,
                courses,
                programs,
                branch_receipt_counters,
                branches
            CASCADE;", pg_conn);
        await truncate_cmd.ExecuteNonQueryAsync();

        await using ConnectionMultiplexer redis = await ConnectionMultiplexer.ConnectAsync(this.redis_connection);
        foreach (var endpoint in redis.GetEndPoints())
        {
            IServer server = redis.GetServer(endpoint);
            await server.FlushDatabaseAsync(15);
        }
    }
}

public class Ledger_App_Factory : WebApplicationFactory<Program>
{
    private readonly string postgres_connection;
    private readonly string redis_connection;

    public Ledger_App_Factory(string postgres_connection, string redis_connection)
    {
        this.postgres_connection = postgres_connection;
        this.redis_connection = redis_connection;
    }

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        builder.UseEnvironment("Testing");
        builder.ConfigureAppConfiguration((_, config_builder) =>
        {
            Dictionary<string, string?> overrides = new Dictionary<string, string?>
            {
                ["ConnectionStrings:Postgres"] = this.postgres_connection,
                ["ConnectionStrings:Redis"] = this.redis_connection
            };
            config_builder.AddInMemoryCollection(overrides);
        });
    }
}
