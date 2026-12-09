using System;
using System.Threading;
using System.Threading.Tasks;

namespace StudentLedger.Application.Interfaces;

public interface IRedis_Cache_Service
{
    Task<T?> get_json_async<T>(string key, CancellationToken cancellation_token);
    Task set_json_async<T>(string key, T value, TimeSpan ttl, CancellationToken cancellation_token);
    Task remove_async(string key, CancellationToken cancellation_token);
    Task remove_by_prefix_async(string key_prefix, CancellationToken cancellation_token);
    Task<IAsyncDisposable?> acquire_student_lock_async(
        Guid student_id,
        TimeSpan lock_ttl,
        TimeSpan wait_timeout,
        CancellationToken cancellation_token);
}
