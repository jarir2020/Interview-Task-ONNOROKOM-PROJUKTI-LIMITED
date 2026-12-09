using System;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using Npgsql;
using StudentLedger.Application.Errors;

namespace StudentLedger.Api.Middleware;

public class Exception_Handling_Middleware
{
    private static readonly JsonSerializerOptions serializer_options = new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    private readonly RequestDelegate next;
    private readonly ILogger<Exception_Handling_Middleware> logger;

    public Exception_Handling_Middleware(RequestDelegate next, ILogger<Exception_Handling_Middleware> logger)
    {
        this.next = next;
        this.logger = logger;
    }

    public async Task InvokeAsync(HttpContext http_context)
    {
        try
        {
            await this.next(http_context);
        }
        catch (App_Exception app_ex)
        {
            await write_error_response_async(http_context, app_ex.status_code, app_ex.error_code, app_ex.Message);
        }
        catch (PostgresException pg_ex) when (pg_ex.SqlState == "23505")
        {
            await write_error_response_async(http_context, 409, "duplicate_record", "A record with the same unique value already exists.");
        }
        catch (PostgresException pg_ex) when (pg_ex.SqlState == "23503")
        {
            await write_error_response_async(http_context, 409, "record_in_use", "Cannot delete or modify this record because ledger entries depend on it.");
        }
        catch (Exception ex)
        {
            this.logger.LogError(ex, "Unhandled exception processing {Method} {Path}", http_context.Request.Method, http_context.Request.Path);
            await write_error_response_async(http_context, 500, "internal_error", "An unexpected server error occurred. Please try again.");
        }
    }

    private static async Task write_error_response_async(HttpContext http_context, int status_code, string error_code, string message)
    {
        if (http_context.Response.HasStarted)
        {
            return;
        }

        http_context.Response.StatusCode = status_code;
        http_context.Response.ContentType = "application/json; charset=utf-8";

        Error_Response payload = new Error_Response
        {
            error = message,
            code = error_code
        };

        string json = JsonSerializer.Serialize(payload, serializer_options);
        await http_context.Response.WriteAsync(json);
    }
}

public class Error_Response
{
    public string error { get; set; } = string.Empty;
    public string code { get; set; } = string.Empty;
}
