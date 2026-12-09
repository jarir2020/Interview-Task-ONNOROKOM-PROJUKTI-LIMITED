using System;
using System.Collections.Generic;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;
using StackExchange.Redis;
using StudentLedger.Api.Middleware;
using StudentLedger.Application.Interfaces;
using StudentLedger.Infrastructure.Configuration;
using StudentLedger.Infrastructure.Persistence;
using StudentLedger.Infrastructure.Redis;
using StudentLedger.Infrastructure.Services;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

string? urls_env = Environment.GetEnvironmentVariable("ASPNETCORE_URLS");
if (string.IsNullOrWhiteSpace(urls_env))
{
    builder.WebHost.UseUrls("http://localhost:8080");
}

builder.Services.AddSingleton(service_provider =>
{
    IConfiguration configuration = service_provider.GetRequiredService<IConfiguration>();
    string postgres_connection = Connection_Config_Helper.get_postgres_connection_string(configuration);
    NpgsqlDataSourceBuilder data_source_builder = new NpgsqlDataSourceBuilder(postgres_connection);
    return data_source_builder.Build();
});

builder.Services.AddDbContext<Student_Ledger_Db_Context>((service_provider, options) =>
{
    NpgsqlDataSource data_source = service_provider.GetRequiredService<NpgsqlDataSource>();
    options.UseNpgsql(data_source, npgsql =>
    {
        npgsql.MigrationsAssembly(typeof(Student_Ledger_Db_Context).Assembly.FullName);
    });
});

builder.Services.AddSingleton<IConnectionMultiplexer>(service_provider =>
{
    IConfiguration configuration = service_provider.GetRequiredService<IConfiguration>();
    string redis_connection = Connection_Config_Helper.get_redis_connection_string(configuration);
    return ConnectionMultiplexer.Connect(redis_connection);
});

builder.Services.AddSingleton<IRedis_Cache_Service, Redis_Cache_Service>();
builder.Services.AddScoped<Branch_Service>();
builder.Services.AddScoped<Program_Service>();
builder.Services.AddScoped<Student_Service>();
builder.Services.AddScoped<Payment_Service>();
builder.Services.AddScoped<Report_Service>();

builder.Services.AddCors(options =>
{
    options.AddDefaultPolicy(policy =>
    {
        policy.AllowAnyOrigin()
              .AllowAnyMethod()
              .AllowAnyHeader();
    });
});

builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower;
        options.JsonSerializerOptions.DictionaryKeyPolicy = JsonNamingPolicy.SnakeCaseLower;
    })
    .ConfigureApiBehaviorOptions(options =>
    {
        options.InvalidModelStateResponseFactory = context =>
        {
            List<string> messages = new List<string>();
            foreach (var entry in context.ModelState.Values)
            {
                foreach (var error in entry.Errors)
                {
                    if (!string.IsNullOrWhiteSpace(error.ErrorMessage))
                    {
                        messages.Add(error.ErrorMessage);
                    }
                }
            }

            string combined_message = messages.Count > 0
                ? string.Join(" ", messages)
                : "Invalid request payload.";

            Error_Response error_payload = new Error_Response
            {
                error = combined_message,
                code = "validation_error"
            };

            return new BadRequestObjectResult(error_payload);
        };
    });

builder.Services.AddOpenApi();

WebApplication app = builder.Build();

await using (AsyncServiceScope startup_scope = app.Services.CreateAsyncScope())
{
    Student_Ledger_Db_Context db_context = startup_scope.ServiceProvider.GetRequiredService<Student_Ledger_Db_Context>();
    NpgsqlDataSource data_source = startup_scope.ServiceProvider.GetRequiredService<NpgsqlDataSource>();
    await Database_Migrator.migrate_with_advisory_lock_async(db_context, data_source, app.Lifetime.ApplicationStopping);
}

app.UseMiddleware<Exception_Handling_Middleware>();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

app.UseCors();
app.UseAuthorization();
app.MapControllers();

app.Run();

public partial class Program
{
}
