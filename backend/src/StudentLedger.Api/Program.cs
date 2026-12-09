using System;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Npgsql;
using StackExchange.Redis;
using StudentLedger.Infrastructure.Configuration;

WebApplicationBuilder builder = WebApplication.CreateBuilder(args);

string? urls_env = Environment.GetEnvironmentVariable("ASPNETCORE_URLS");
if (string.IsNullOrWhiteSpace(urls_env))
{
    builder.WebHost.UseUrls("http://localhost:8080");
}

string postgres_connection = Connection_Config_Helper.get_postgres_connection_string(builder.Configuration);
string redis_connection = Connection_Config_Helper.get_redis_connection_string(builder.Configuration);

builder.Services.AddSingleton(_ =>
{
    NpgsqlDataSourceBuilder data_source_builder = new NpgsqlDataSourceBuilder(postgres_connection);
    return data_source_builder.Build();
});

builder.Services.AddSingleton<IConnectionMultiplexer>(_ =>
{
    return ConnectionMultiplexer.Connect(redis_connection);
});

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
    });

builder.Services.AddOpenApi();

WebApplication app = builder.Build();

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
