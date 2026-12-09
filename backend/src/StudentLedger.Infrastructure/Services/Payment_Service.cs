using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using StudentLedger.Application.DTOs;
using StudentLedger.Application.Errors;
using StudentLedger.Application.Interfaces;
using StudentLedger.Domain.Entities;
using StudentLedger.Domain.Helpers;
using StudentLedger.Infrastructure.Persistence;

namespace StudentLedger.Infrastructure.Services;

public class Payment_Service
{
    private static readonly JsonSerializerOptions serializer_options = new JsonSerializerOptions
    {
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower
    };

    private static readonly TimeSpan student_lock_ttl = TimeSpan.FromSeconds(10);
    private static readonly TimeSpan student_lock_wait_timeout = TimeSpan.FromSeconds(8);
    private static readonly TimeSpan idempotency_cache_ttl = TimeSpan.FromHours(24);

    private readonly Student_Ledger_Db_Context db_context;
    private readonly IRedis_Cache_Service cache_service;

    public Payment_Service(Student_Ledger_Db_Context db_context, IRedis_Cache_Service cache_service)
    {
        this.db_context = db_context;
        this.cache_service = cache_service;
    }

    public async Task<Record_Payment_Response> record_payment_async(
        Guid student_id,
        Create_Payment_Request request,
        string? idempotency_key,
        CancellationToken cancellation_token)
    {
        if (request.branch_id == Guid.Empty)
        {
            throw App_Exception.bad_request("invalid_branch_id", "Branch ID is required for payment.");
        }

        if (request.amount <= 0)
        {
            throw App_Exception.bad_request("invalid_payment_amount", "Payment amount must be greater than 0 Taka.");
        }

        string? normalized_idem_key = normalize_idempotency_key(idempotency_key);
        DateTimeOffset now_utc = DateTimeOffset.UtcNow;
        DateTimeOffset received_at_utc = request.received_at.HasValue
            ? request.received_at.Value.ToUniversalTime()
            : now_utc;

        if (Dhaka_Time_Helper.is_in_future(received_at_utc, now_utc))
        {
            throw App_Exception.bad_request("future_received_at", "Payment time (received_at) cannot be in the future.");
        }

        string request_hash = compute_payment_request_hash(student_id, request);

        if (normalized_idem_key != null)
        {
            Record_Payment_Response? cached_replay = await try_read_idempotent_cache_async(
                normalized_idem_key,
                request_hash,
                cancellation_token);
            if (cached_replay != null)
            {
                return cached_replay;
            }
        }

        await using IAsyncDisposable? lock_handle = await this.cache_service.acquire_student_lock_async(
            student_id,
            student_lock_ttl,
            student_lock_wait_timeout,
            cancellation_token);

        if (lock_handle == null)
        {
            throw App_Exception.conflict(
                "student_lock_timeout",
                "Another operation for this student is currently in progress. Please try again.");
        }

        await using IDbContextTransaction transaction = await this.db_context.Database.BeginTransactionAsync(
            IsolationLevel.ReadCommitted,
            cancellation_token);

        // Lock order invariant: always lock the student row BEFORE touching branch_receipt_counters.
        // This guarantees both strict per-student serialization and deadlock freedom across instances.
        Student_Entity? locked_student = await lock_and_load_student_async(student_id, cancellation_token);
        if (locked_student == null)
        {
            throw App_Exception.not_found("student_not_found", $"Student '{student_id}' was not found.");
        }

        if (normalized_idem_key != null)
        {
            Record_Payment_Response? db_replay = await try_read_idempotent_db_async(
                normalized_idem_key,
                request_hash,
                cancellation_token);
            if (db_replay != null)
            {
                return db_replay;
            }
        }

        Branch_Entity? payment_branch = await this.db_context.branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.id == request.branch_id, cancellation_token);

        if (payment_branch == null)
        {
            throw App_Exception.not_found("branch_not_found", $"Branch '{request.branch_id}' was not found.");
        }

        long current_paid = await sum_non_reversed_payments_async(student_id, cancellation_token);
        long remaining_due = Fee_Calculator.calculate_remaining_due(locked_student.total_payable, current_paid);

        if (request.amount > remaining_due)
        {
            throw App_Exception.unprocessable(
                "exceeds_due",
                $"Payment amount ({request.amount} Tk) exceeds remaining due ({remaining_due} Tk).");
        }

        // All validations have succeeded; only now allocate the next contiguous receipt sequence.
        // Any rollback or validation failure above leaves branch_receipt_counters completely untouched (0 gaps).
        long allocated_sequence = await increment_branch_receipt_counter_async(payment_branch.id, cancellation_token);
        if (allocated_sequence > Receipt_Formatter.max_sequence_per_branch)
        {
            throw App_Exception.unprocessable(
                "receipt_sequence_exhausted",
                $"Branch '{payment_branch.name}' has reached the 7-digit receipt sequence limit.");
        }

        string receipt_number = Receipt_Formatter.format_receipt_number(payment_branch.code, allocated_sequence);
        DateTimeOffset created_at_utc = DateTimeOffset.UtcNow;

        Payment_Entity payment_entity = new Payment_Entity
        {
            id = Guid.NewGuid(),
            student_id = locked_student.id,
            branch_id = payment_branch.id,
            receipt_number = receipt_number,
            amount = request.amount,
            received_at = received_at_utc,
            created_at = created_at_utc,
            reversed_at = null,
            reversal_reason = null,
            reversed_by_branch_id = null
        };

        this.db_context.payments.Add(payment_entity);

        long updated_total_paid = current_paid + payment_entity.amount;
        long updated_due = Fee_Calculator.calculate_remaining_due(locked_student.total_payable, updated_total_paid);

        Record_Payment_Response response = new Record_Payment_Response
        {
            payment = map_payment_item(payment_entity, payment_branch),
            student_total_payable = locked_student.total_payable,
            student_total_paid = updated_total_paid,
            student_due = updated_due
        };

        if (normalized_idem_key != null)
        {
            Idempotency_Record_Entity idem_record = new Idempotency_Record_Entity
            {
                idempotency_key = normalized_idem_key,
                endpoint = $"POST /students/{student_id}/payments",
                request_hash = request_hash,
                status_code = 201,
                response_json = JsonSerializer.Serialize(response, serializer_options),
                created_at = created_at_utc
            };

            this.db_context.idempotency_records.Add(idem_record);
        }

        await this.db_context.SaveChangesAsync(cancellation_token);
        await transaction.CommitAsync(cancellation_token);

        if (normalized_idem_key != null)
        {
            Cached_Idempotency_Entry cache_entry = new Cached_Idempotency_Entry
            {
                request_hash = request_hash,
                response = response
            };

            await this.cache_service.set_json_async(
                Cache_Keys.payment_idempotency(normalized_idem_key),
                cache_entry,
                idempotency_cache_ttl,
                cancellation_token);
        }

        string received_dhaka_date = Dhaka_Time_Helper.format_dhaka_date_string(received_at_utc);
        await this.cache_service.remove_async(
            Cache_Keys.daily_collection(payment_branch.id, received_dhaka_date),
            cancellation_token);
        await this.cache_service.remove_async(
            Cache_Keys.branch_due_report(locked_student.branch_id),
            cancellation_token);

        return response;
    }

    public async Task<Reverse_Payment_Response> reverse_payment_async(
        Guid payment_id,
        Reverse_Payment_Request request,
        CancellationToken cancellation_token)
    {
        string trimmed_reason = request.reason == null ? string.Empty : request.reason.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_reason))
        {
            throw App_Exception.bad_request("invalid_reversal_reason", "Reversal reason is required.");
        }

        if (trimmed_reason.Length > 500)
        {
            throw App_Exception.bad_request("invalid_reversal_reason", "Reversal reason cannot exceed 500 characters.");
        }

        if (request.branch_id.HasValue)
        {
            bool branch_exists = await this.db_context.branches
                .AsNoTracking()
                .AnyAsync(b => b.id == request.branch_id.Value, cancellation_token);

            if (!branch_exists)
            {
                throw App_Exception.not_found("branch_not_found", $"Branch '{request.branch_id.Value}' was not found.");
            }
        }

        Guid? owner_student_id = await this.db_context.payments
            .AsNoTracking()
            .Where(p => p.id == payment_id)
            .Select(p => (Guid?)p.student_id)
            .FirstOrDefaultAsync(cancellation_token);

        if (!owner_student_id.HasValue)
        {
            throw App_Exception.not_found("payment_not_found", $"Payment '{payment_id}' was not found.");
        }

        await using IAsyncDisposable? lock_handle = await this.cache_service.acquire_student_lock_async(
            owner_student_id.Value,
            student_lock_ttl,
            student_lock_wait_timeout,
            cancellation_token);

        if (lock_handle == null)
        {
            throw App_Exception.conflict(
                "student_lock_timeout",
                "Another operation for this student is currently in progress. Please try again.");
        }

        await using IDbContextTransaction transaction = await this.db_context.Database.BeginTransactionAsync(
            IsolationLevel.ReadCommitted,
            cancellation_token);

        // Lock the owning student first so reversals and payments on the same student never execute concurrently.
        Student_Entity? locked_student = await lock_and_load_student_async(owner_student_id.Value, cancellation_token);
        if (locked_student == null)
        {
            throw App_Exception.not_found("student_not_found", $"Student '{owner_student_id.Value}' was not found.");
        }

        Payment_Entity? payment = await this.db_context.payments
            .FirstOrDefaultAsync(p => p.id == payment_id, cancellation_token);

        if (payment == null)
        {
            throw App_Exception.not_found("payment_not_found", $"Payment '{payment_id}' was not found.");
        }

        if (payment.reversed_at != null)
        {
            throw App_Exception.conflict("already_reversed", "This payment has already been reversed.");
        }

        DateTimeOffset reversed_at_utc = DateTimeOffset.UtcNow;
        payment.reversed_at = reversed_at_utc;
        payment.reversal_reason = trimmed_reason;
        payment.reversed_by_branch_id = request.branch_id;

        await this.db_context.SaveChangesAsync(cancellation_token);
        await transaction.CommitAsync(cancellation_token);

        Branch_Entity? original_branch = await this.db_context.branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.id == payment.branch_id, cancellation_token);

        long updated_total_paid = await sum_non_reversed_payments_async(locked_student.id, cancellation_token);
        long updated_due = Fee_Calculator.calculate_remaining_due(locked_student.total_payable, updated_total_paid);

        // Reversal counts on the reversal's Dhaka date at the original payment's branch.
        // Also clear original received_at day cache so line-item status flags stay fresh while day totals stay unchanged.
        string reversal_dhaka_date = Dhaka_Time_Helper.format_dhaka_date_string(reversed_at_utc);
        string received_dhaka_date = Dhaka_Time_Helper.format_dhaka_date_string(payment.received_at);
        await this.cache_service.remove_async(
            Cache_Keys.daily_collection(payment.branch_id, reversal_dhaka_date),
            cancellation_token);
        if (!string.Equals(received_dhaka_date, reversal_dhaka_date, StringComparison.Ordinal))
        {
            await this.cache_service.remove_async(
                Cache_Keys.daily_collection(payment.branch_id, received_dhaka_date),
                cancellation_token);
        }
        await this.cache_service.remove_async(
            Cache_Keys.branch_due_report(locked_student.branch_id),
            cancellation_token);

        return new Reverse_Payment_Response
        {
            payment = map_payment_item(payment, original_branch),
            student_total_payable = locked_student.total_payable,
            student_total_paid = updated_total_paid,
            student_due = updated_due
        };
    }

    private async Task<Student_Entity?> lock_and_load_student_async(
        Guid student_id,
        CancellationToken cancellation_token)
    {
        DbConnection connection = this.db_context.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            await connection.OpenAsync(cancellation_token);
        }

        await using DbCommand lock_command = connection.CreateCommand();
        lock_command.Transaction = this.db_context.Database.CurrentTransaction?.GetDbTransaction();
        lock_command.CommandText = "SELECT id, branch_id, total_payable FROM students WHERE id = @student_id FOR UPDATE;";

        NpgsqlParameter param = new NpgsqlParameter("@student_id", student_id);
        lock_command.Parameters.Add(param);

        await using DbDataReader reader = await lock_command.ExecuteReaderAsync(cancellation_token);
        if (!await reader.ReadAsync(cancellation_token))
        {
            return null;
        }

        return new Student_Entity
        {
            id = reader.GetGuid(0),
            branch_id = reader.GetGuid(1),
            total_payable = reader.GetInt64(2)
        };
    }

    private async Task<long> sum_non_reversed_payments_async(Guid student_id, CancellationToken cancellation_token)
    {
        DbConnection connection = this.db_context.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            await connection.OpenAsync(cancellation_token);
        }

        await using DbCommand sum_command = connection.CreateCommand();
        sum_command.Transaction = this.db_context.Database.CurrentTransaction?.GetDbTransaction();
        sum_command.CommandText = @"
            SELECT COALESCE(SUM(amount), 0)::bigint
            FROM payments
            WHERE student_id = @student_id AND reversed_at IS NULL;";

        sum_command.Parameters.Add(new NpgsqlParameter("@student_id", student_id));

        object? scalar = await sum_command.ExecuteScalarAsync(cancellation_token);
        if (scalar == null || scalar == DBNull.Value)
        {
            return 0;
        }

        return Convert.ToInt64(scalar);
    }

    private async Task<long> increment_branch_receipt_counter_async(Guid branch_id, CancellationToken cancellation_token)
    {
        DbConnection connection = this.db_context.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            await connection.OpenAsync(cancellation_token);
        }

        await using DbCommand counter_command = connection.CreateCommand();
        counter_command.Transaction = this.db_context.Database.CurrentTransaction?.GetDbTransaction();
        counter_command.CommandText = @"
            UPDATE branch_receipt_counters
            SET last_seq = last_seq + 1
            WHERE branch_id = @branch_id
            RETURNING last_seq;";

        counter_command.Parameters.Add(new NpgsqlParameter("@branch_id", branch_id));

        object? scalar = await counter_command.ExecuteScalarAsync(cancellation_token);
        if (scalar == null || scalar == DBNull.Value)
        {
            throw App_Exception.not_found("branch_counter_missing", $"Receipt counter for branch '{branch_id}' was not found.");
        }

        return Convert.ToInt64(scalar);
    }

    private async Task<Record_Payment_Response?> try_read_idempotent_cache_async(
        string idempotency_key,
        string request_hash,
        CancellationToken cancellation_token)
    {
        Cached_Idempotency_Entry? entry = await this.cache_service.get_json_async<Cached_Idempotency_Entry>(
            Cache_Keys.payment_idempotency(idempotency_key),
            cancellation_token);

        if (entry == null)
        {
            return null;
        }

        if (!string.Equals(entry.request_hash, request_hash, StringComparison.Ordinal))
        {
            throw App_Exception.unprocessable(
                "idempotency_key_mismatch",
                "Idempotency-Key was already used with different payment parameters.");
        }

        return entry.response;
    }

    private async Task<Record_Payment_Response?> try_read_idempotent_db_async(
        string idempotency_key,
        string request_hash,
        CancellationToken cancellation_token)
    {
        Idempotency_Record_Entity? record = await this.db_context.idempotency_records
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.idempotency_key == idempotency_key, cancellation_token);

        if (record == null)
        {
            return null;
        }

        if (!string.Equals(record.request_hash, request_hash, StringComparison.Ordinal))
        {
            throw App_Exception.unprocessable(
                "idempotency_key_mismatch",
                "Idempotency-Key was already used with different payment parameters.");
        }

        return JsonSerializer.Deserialize<Record_Payment_Response>(record.response_json, serializer_options);
    }

    private static string? normalize_idempotency_key(string? idempotency_key)
    {
        if (string.IsNullOrWhiteSpace(idempotency_key))
        {
            return null;
        }

        string trimmed = idempotency_key.Trim();
        if (trimmed.Length > 128)
        {
            throw App_Exception.bad_request("invalid_idempotency_key", "Idempotency-Key cannot exceed 128 characters.");
        }

        return trimmed;
    }

    private static string compute_payment_request_hash(Guid student_id, Create_Payment_Request request)
    {
        string received_part = request.received_at.HasValue
            ? request.received_at.Value.ToUniversalTime().ToString("O")
            : "auto";
        string raw = $"{student_id}|{request.branch_id}|{request.amount}|{received_part}";
        byte[] bytes = SHA256.HashData(Encoding.UTF8.GetBytes(raw));
        return Convert.ToHexStringLower(bytes);
    }

    private static Payment_Item_Response map_payment_item(Payment_Entity payment, Branch_Entity? branch)
    {
        return new Payment_Item_Response
        {
            id = payment.id,
            student_id = payment.student_id,
            branch_id = payment.branch_id,
            branch_name = branch == null ? string.Empty : branch.name,
            branch_code = branch == null ? string.Empty : branch.code,
            receipt_number = payment.receipt_number,
            amount = payment.amount,
            received_at = payment.received_at,
            created_at = payment.created_at,
            is_reversed = payment.reversed_at != null,
            reversed_at = payment.reversed_at,
            reversal_reason = payment.reversal_reason,
            reversed_by_branch_id = payment.reversed_by_branch_id
        };
    }

    private sealed class Cached_Idempotency_Entry
    {
        public string request_hash { get; set; } = string.Empty;
        public Record_Payment_Response response { get; set; } = new Record_Payment_Response();
    }
}
