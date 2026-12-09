using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using StudentLedger.Application.DTOs;
using StudentLedger.Application.Errors;
using StudentLedger.Application.Interfaces;
using StudentLedger.Domain.Entities;
using StudentLedger.Domain.Helpers;
using StudentLedger.Infrastructure.Persistence;

namespace StudentLedger.Infrastructure.Services;

public class Branch_Service
{
    private const long branch_code_lock_id = 8421002;
    private static readonly TimeSpan branch_cache_ttl = TimeSpan.FromMinutes(10);

    private readonly Student_Ledger_Db_Context db_context;
    private readonly IRedis_Cache_Service cache_service;

    public Branch_Service(Student_Ledger_Db_Context db_context, IRedis_Cache_Service cache_service)
    {
        this.db_context = db_context;
        this.cache_service = cache_service;
    }

    public async Task<Branch_Response> create_branch_async(Create_Branch_Request request, CancellationToken cancellation_token)
    {
        string trimmed_name = request.name == null ? string.Empty : request.name.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_name))
        {
            throw App_Exception.bad_request("invalid_branch_name", "Branch name is required.");
        }

        if (trimmed_name.Length > 120)
        {
            throw App_Exception.bad_request("invalid_branch_name", "Branch name cannot exceed 120 characters.");
        }

        string lower_name = trimmed_name.ToLowerInvariant();
        bool duplicate_exists = await this.db_context.branches
            .AnyAsync(b => b.name.ToLower() == lower_name, cancellation_token);

        if (duplicate_exists)
        {
            throw App_Exception.conflict("duplicate_branch", $"A branch named '{trimmed_name}' already exists.");
        }

        await using IDbContextTransaction transaction = await this.db_context.Database.BeginTransactionAsync(IsolationLevel.ReadCommitted, cancellation_token);

        // Serialize branch code assignment across instances so branch codes stay sequential (001, 002, ...).
        await this.db_context.Database.ExecuteSqlRawAsync($"SELECT pg_advisory_xact_lock({branch_code_lock_id});", cancellation_token);

        int max_code_number = await read_max_branch_code_number_async(cancellation_token);
        int next_branch_number = max_code_number + 1;
        if (next_branch_number > Receipt_Formatter.max_branch_number)
        {
            throw App_Exception.unprocessable("branch_limit_reached", "Maximum supported number of branches (999) has been reached.");
        }

        string branch_code = Receipt_Formatter.format_branch_code(next_branch_number);
        DateTimeOffset now_utc = DateTimeOffset.UtcNow;

        Branch_Entity branch = new Branch_Entity
        {
            id = Guid.NewGuid(),
            code = branch_code,
            name = trimmed_name,
            created_at = now_utc
        };

        Branch_Receipt_Counter_Entity receipt_counter = new Branch_Receipt_Counter_Entity
        {
            branch_id = branch.id,
            last_seq = 0
        };

        this.db_context.branches.Add(branch);
        this.db_context.branch_receipt_counters.Add(receipt_counter);

        await this.db_context.SaveChangesAsync(cancellation_token);
        await transaction.CommitAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.branches_list, cancellation_token);

        return map_to_response(branch);
    }

    public async Task<List<Branch_Response>> get_all_branches_async(CancellationToken cancellation_token)
    {
        List<Branch_Response>? cached = await this.cache_service.get_json_async<List<Branch_Response>>(Cache_Keys.branches_list, cancellation_token);
        if (cached != null)
        {
            return cached;
        }

        List<Branch_Entity> entities = await this.db_context.branches
            .AsNoTracking()
            .OrderBy(b => b.code)
            .ToListAsync(cancellation_token);

        List<Branch_Response> results = new List<Branch_Response>();
        foreach (Branch_Entity entity in entities)
        {
            results.Add(map_to_response(entity));
        }

        await this.cache_service.set_json_async(Cache_Keys.branches_list, results, branch_cache_ttl, cancellation_token);
        return results;
    }

    public async Task<Branch_Response> update_branch_async(
        Guid branch_id,
        Update_Branch_Request request,
        CancellationToken cancellation_token)
    {
        string trimmed_name = request.name == null ? string.Empty : request.name.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_name))
        {
            throw App_Exception.bad_request("invalid_branch_name", "Branch name is required.");
        }

        if (trimmed_name.Length > 120)
        {
            throw App_Exception.bad_request("invalid_branch_name", "Branch name cannot exceed 120 characters.");
        }

        Branch_Entity? branch = await this.db_context.branches
            .FirstOrDefaultAsync(b => b.id == branch_id, cancellation_token);

        if (branch == null)
        {
            throw App_Exception.not_found("branch_not_found", $"Branch '{branch_id}' was not found.");
        }

        string lower_name = trimmed_name.ToLowerInvariant();
        bool duplicate_exists = await this.db_context.branches
            .AnyAsync(b => b.id != branch_id && b.name.ToLower() == lower_name, cancellation_token);

        if (duplicate_exists)
        {
            throw App_Exception.conflict("duplicate_branch", $"A branch named '{trimmed_name}' already exists.");
        }

        // Branch code stays immutable so issued 10-digit receipts never change meaning.
        branch.name = trimmed_name;
        await this.db_context.SaveChangesAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.branches_list, cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.branch_due_report(branch_id), cancellation_token);
        await this.cache_service.remove_by_prefix_async($"cache:collection:{branch_id}:", cancellation_token);

        return map_to_response(branch);
    }

    public async Task delete_branch_async(Guid branch_id, CancellationToken cancellation_token)
    {
        Branch_Entity? branch = await this.db_context.branches
            .FirstOrDefaultAsync(b => b.id == branch_id, cancellation_token);

        if (branch == null)
        {
            throw App_Exception.not_found("branch_not_found", $"Branch '{branch_id}' was not found.");
        }

        bool has_students = await this.db_context.students
            .AsNoTracking()
            .AnyAsync(s => s.branch_id == branch_id, cancellation_token);

        if (has_students)
        {
            throw App_Exception.conflict(
                "branch_in_use",
                $"Cannot delete branch '{branch.name}' because students are enrolled under it.");
        }

        bool has_payments = await this.db_context.payments
            .AsNoTracking()
            .AnyAsync(p => p.branch_id == branch_id || p.reversed_by_branch_id == branch_id, cancellation_token);

        if (has_payments)
        {
            throw App_Exception.conflict(
                "branch_has_payments",
                $"Cannot delete branch '{branch.name}' because payment receipts exist for it.");
        }

        await using IDbContextTransaction transaction = await this.db_context.Database.BeginTransactionAsync(
            IsolationLevel.ReadCommitted,
            cancellation_token);

        Branch_Receipt_Counter_Entity? counter = await this.db_context.branch_receipt_counters
            .FirstOrDefaultAsync(c => c.branch_id == branch_id, cancellation_token);

        if (counter != null)
        {
            this.db_context.branch_receipt_counters.Remove(counter);
        }

        this.db_context.branches.Remove(branch);
        await this.db_context.SaveChangesAsync(cancellation_token);
        await transaction.CommitAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.branches_list, cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.branch_due_report(branch_id), cancellation_token);
        await this.cache_service.remove_by_prefix_async($"cache:collection:{branch_id}:", cancellation_token);
    }

    private async Task<int> read_max_branch_code_number_async(CancellationToken cancellation_token)
    {
        DbConnection connection = this.db_context.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            await connection.OpenAsync(cancellation_token);
        }

        await using DbCommand command = connection.CreateCommand();
        command.Transaction = this.db_context.Database.CurrentTransaction?.GetDbTransaction();
        command.CommandText = "SELECT COALESCE(MAX(code::integer), 0) FROM branches;";

        object? scalar = await command.ExecuteScalarAsync(cancellation_token);
        if (scalar == null || scalar == DBNull.Value)
        {
            return 0;
        }

        return Convert.ToInt32(scalar);
    }

    private static Branch_Response map_to_response(Branch_Entity branch)
    {
        return new Branch_Response
        {
            id = branch.id,
            code = branch.code,
            name = branch.name,
            created_at = branch.created_at
        };
    }
}
