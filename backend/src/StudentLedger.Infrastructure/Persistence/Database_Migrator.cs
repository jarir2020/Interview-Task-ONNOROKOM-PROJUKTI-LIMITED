using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace StudentLedger.Infrastructure.Persistence;

public static class Database_Migrator
{
    // Fixed advisory lock key so concurrent multi-instance startups serialize schema migrations safely.
    private const long migration_lock_id = 8421001;

    public static async Task migrate_with_advisory_lock_async(
        Student_Ledger_Db_Context db_context,
        NpgsqlDataSource data_source,
        CancellationToken cancellation_token)
    {
        await using NpgsqlConnection connection = await data_source.OpenConnectionAsync(cancellation_token);
        await using (NpgsqlCommand lock_cmd = new NpgsqlCommand($"SELECT pg_advisory_lock({migration_lock_id});", connection))
        {
            await lock_cmd.ExecuteNonQueryAsync(cancellation_token);
        }

        try
        {
            await db_context.Database.MigrateAsync(cancellation_token);
        }
        finally
        {
            await using NpgsqlCommand unlock_cmd = new NpgsqlCommand($"SELECT pg_advisory_unlock({migration_lock_id});", connection);
            await unlock_cmd.ExecuteNonQueryAsync(CancellationToken.None);
        }
    }
}
