using System;
using Microsoft.Extensions.Configuration;
using Npgsql;

namespace StudentLedger.Infrastructure.Configuration;

public static class Connection_Config_Helper
{
    public static string get_postgres_connection_string(IConfiguration configuration)
    {
        // Prefer explicit env var / URI formats first so container or reviewer overrides always win.
        string? database_url = Environment.GetEnvironmentVariable("DATABASE_URL");
        if (!string.IsNullOrWhiteSpace(database_url))
        {
            return parse_postgres_uri(database_url);
        }

        string? postgres_env = Environment.GetEnvironmentVariable("POSTGRES_CONNECTION");
        if (!string.IsNullOrWhiteSpace(postgres_env))
        {
            return postgres_env;
        }

        string? db_host = Environment.GetEnvironmentVariable("DB_HOST");
        string? db_port = Environment.GetEnvironmentVariable("DB_PORT");
        string? db_name = Environment.GetEnvironmentVariable("DB_NAME");
        string? db_user = Environment.GetEnvironmentVariable("DB_USER");
        string? db_password = Environment.GetEnvironmentVariable("DB_PASSWORD");

        bool has_individual_db_vars =
            !string.IsNullOrWhiteSpace(db_host) ||
            !string.IsNullOrWhiteSpace(db_port) ||
            !string.IsNullOrWhiteSpace(db_name) ||
            !string.IsNullOrWhiteSpace(db_user) ||
            !string.IsNullOrWhiteSpace(db_password);

        if (has_individual_db_vars)
        {
            NpgsqlConnectionStringBuilder builder = new NpgsqlConnectionStringBuilder();
            builder.Host = string.IsNullOrWhiteSpace(db_host) ? "127.0.0.1" : db_host;
            builder.Port = int.TryParse(db_port, out int parsed_port) ? parsed_port : 5432;
            builder.Database = string.IsNullOrWhiteSpace(db_name) ? "student_ledger" : db_name;
            builder.Username = string.IsNullOrWhiteSpace(db_user) ? "student_ledger" : db_user;
            builder.Password = db_password ?? "student_ledger_dev";
            return builder.ConnectionString;
        }

        string? configured_postgres = configuration.GetConnectionString("Postgres");
        if (!string.IsNullOrWhiteSpace(configured_postgres))
        {
            return configured_postgres;
        }

        throw new InvalidOperationException("PostgreSQL connection string is not configured.");
    }

    public static string get_redis_connection_string(IConfiguration configuration)
    {
        string? redis_env = Environment.GetEnvironmentVariable("REDIS_CONNECTION");
        if (!string.IsNullOrWhiteSpace(redis_env))
        {
            return ensure_abort_connect_false(redis_env);
        }

        string? redis_host = Environment.GetEnvironmentVariable("REDIS_HOST");
        string? redis_port = Environment.GetEnvironmentVariable("REDIS_PORT");
        if (!string.IsNullOrWhiteSpace(redis_host))
        {
            string port_text = string.IsNullOrWhiteSpace(redis_port) ? "6379" : redis_port;
            return ensure_abort_connect_false($"{redis_host}:{port_text}");
        }

        string? configured_redis = configuration.GetConnectionString("Redis");
        if (!string.IsNullOrWhiteSpace(configured_redis))
        {
            return ensure_abort_connect_false(configured_redis);
        }

        throw new InvalidOperationException("Redis connection string is not configured.");
    }

    private static string parse_postgres_uri(string database_url)
    {
        if (!database_url.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase) &&
            !database_url.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
        {
            return database_url;
        }

        Uri uri = new Uri(database_url);
        string[] user_parts = uri.UserInfo.Split(':', 2);
        string username = user_parts.Length > 0 ? Uri.UnescapeDataString(user_parts[0]) : string.Empty;
        string password = user_parts.Length > 1 ? Uri.UnescapeDataString(user_parts[1]) : string.Empty;

        NpgsqlConnectionStringBuilder builder = new NpgsqlConnectionStringBuilder();
        builder.Host = uri.Host;
        builder.Port = uri.Port > 0 ? uri.Port : 5432;
        builder.Database = uri.AbsolutePath.TrimStart('/');
        builder.Username = username;
        builder.Password = password;
        return builder.ConnectionString;
    }

    private static string ensure_abort_connect_false(string raw_connection)
    {
        // Keep API startup resilient if Redis restarts temporarily; callers handle fallback cleanly.
        if (raw_connection.Contains("abortConnect", StringComparison.OrdinalIgnoreCase))
        {
            return raw_connection;
        }

        return $"{raw_connection},abortConnect=false";
    }
}
