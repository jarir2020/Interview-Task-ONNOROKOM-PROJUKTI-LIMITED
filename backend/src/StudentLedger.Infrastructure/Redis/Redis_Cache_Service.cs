using System;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Logging;
using StackExchange.Redis;
using StudentLedger.Application.Interfaces;

namespace StudentLedger.Infrastructure.Redis;

public class Redis_Cache_Service : IRedis_Cache_Service
{
    private static readonly JsonSerializerOptions serializer_options = new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    // Atomic compare-and-delete Lua script so a slow worker never deletes another instance's lock.
    private const string release_lock_lua = @"
if redis.call('get', KEYS[1]) == ARGV[1] then
    return redis.call('del', KEYS[1])
else
    return 0
end";

    private readonly IConnectionMultiplexer redis_multiplexer;
    private readonly ILogger<Redis_Cache_Service> logger;

    public Redis_Cache_Service(IConnectionMultiplexer redis_multiplexer, ILogger<Redis_Cache_Service> logger)
    {
        this.redis_multiplexer = redis_multiplexer;
        this.logger = logger;
    }

    public async Task<T?> get_json_async<T>(string key, CancellationToken cancellation_token)
    {
        try
        {
            if (!this.redis_multiplexer.IsConnected)
            {
                return default;
            }

            IDatabase redis_db = this.redis_multiplexer.GetDatabase();
            RedisValue raw_value = await redis_db.StringGetAsync(key);
            if (!raw_value.HasValue)
            {
                return default;
            }

            return JsonSerializer.Deserialize<T>(raw_value.ToString(), serializer_options);
        }
        catch (Exception ex)
        {
            this.logger.LogWarning(ex, "Redis cache read failed for key {CacheKey}; falling back to PostgreSQL.", key);
            return default;
        }
    }

    public async Task set_json_async<T>(string key, T value, TimeSpan ttl, CancellationToken cancellation_token)
    {
        try
        {
            if (!this.redis_multiplexer.IsConnected)
            {
                return;
            }

            IDatabase redis_db = this.redis_multiplexer.GetDatabase();
            string json = JsonSerializer.Serialize(value, serializer_options);
            await redis_db.StringSetAsync(key, json, ttl);
        }
        catch (Exception ex)
        {
            this.logger.LogWarning(ex, "Redis cache write failed for key {CacheKey}; continuing without cache.", key);
        }
    }

    public async Task remove_async(string key, CancellationToken cancellation_token)
    {
        try
        {
            if (!this.redis_multiplexer.IsConnected)
            {
                return;
            }

            IDatabase redis_db = this.redis_multiplexer.GetDatabase();
            await redis_db.KeyDeleteAsync(key);
        }
        catch (Exception ex)
        {
            this.logger.LogWarning(ex, "Redis cache delete failed for key {CacheKey}.", key);
        }
    }

    public async Task remove_by_prefix_async(string key_prefix, CancellationToken cancellation_token)
    {
        try
        {
            if (!this.redis_multiplexer.IsConnected)
            {
                return;
            }

            IDatabase redis_db = this.redis_multiplexer.GetDatabase();
            foreach (var endpoint in this.redis_multiplexer.GetEndPoints())
            {
                IServer server = this.redis_multiplexer.GetServer(endpoint);
                if (server.IsReplica || !server.IsConnected)
                {
                    continue;
                }

                await foreach (RedisKey key in server.KeysAsync(database: redis_db.Database, pattern: $"{key_prefix}*"))
                {
                    await redis_db.KeyDeleteAsync(key);
                }
            }
        }
        catch (Exception ex)
        {
            this.logger.LogWarning(ex, "Redis cache prefix invalidation failed for prefix {KeyPrefix}.", key_prefix);
        }
    }

    public async Task<IAsyncDisposable?> acquire_student_lock_async(
        Guid student_id,
        TimeSpan lock_ttl,
        TimeSpan wait_timeout,
        CancellationToken cancellation_token)
    {
        if (!this.redis_multiplexer.IsConnected)
        {
            // Fall back to PostgreSQL row locking when Redis is temporarily disconnected.
            this.logger.LogWarning("Redis disconnected when acquiring lock for student {StudentId}; relying on PostgreSQL FOR UPDATE.", student_id);
            return new Noop_Lock_Handle();
        }

        string lock_key = $"lock:student:{student_id}";
        string lock_token = Guid.NewGuid().ToString("N");
        IDatabase redis_db = this.redis_multiplexer.GetDatabase();
        DateTime deadline_utc = DateTime.UtcNow.Add(wait_timeout);

        while (true)
        {
            try
            {
                bool acquired = await redis_db.StringSetAsync(lock_key, lock_token, lock_ttl, When.NotExists);
                if (acquired)
                {
                    return new Redis_Lock_Handle(redis_db, lock_key, lock_token, this.logger);
                }
            }
            catch (Exception ex)
            {
                this.logger.LogWarning(ex, "Redis lock attempt failed for student {StudentId}; relying on PostgreSQL FOR UPDATE.", student_id);
                return new Noop_Lock_Handle();
            }

            if (DateTime.UtcNow >= deadline_utc)
            {
                return null;
            }

            await Task.Delay(25, cancellation_token);
        }
    }

    private sealed class Redis_Lock_Handle : IAsyncDisposable
    {
        private readonly IDatabase redis_db;
        private readonly string lock_key;
        private readonly string lock_token;
        private readonly ILogger logger;
        private bool is_released;

        public Redis_Lock_Handle(IDatabase redis_db, string lock_key, string lock_token, ILogger logger)
        {
            this.redis_db = redis_db;
            this.lock_key = lock_key;
            this.lock_token = lock_token;
            this.logger = logger;
        }

        public async ValueTask DisposeAsync()
        {
            if (this.is_released)
            {
                return;
            }

            this.is_released = true;
            try
            {
                await this.redis_db.ScriptEvaluateAsync(
                    release_lock_lua,
                    new RedisKey[] { this.lock_key },
                    new RedisValue[] { this.lock_token });
            }
            catch (Exception ex)
            {
                this.logger.LogWarning(ex, "Failed to release Redis lock {LockKey}.", this.lock_key);
            }
        }
    }

    private sealed class Noop_Lock_Handle : IAsyncDisposable
    {
        public ValueTask DisposeAsync()
        {
            return ValueTask.CompletedTask;
        }
    }
}
