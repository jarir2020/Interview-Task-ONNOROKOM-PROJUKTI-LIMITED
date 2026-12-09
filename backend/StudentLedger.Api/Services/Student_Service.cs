using System;
using System.Collections.Generic;
using System.Data;
using System.Data.Common;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using StudentLedger.Api.DTOs;
using StudentLedger.Api.Helpers;
using StudentLedger.Api.Entities;
using StudentLedger.Api.Data;

namespace StudentLedger.Api.Services;

public class Student_Service
{
    private readonly Student_Ledger_Db_Context db_context;
    private readonly IRedis_Cache_Service cache_service;

    public Student_Service(Student_Ledger_Db_Context db_context, IRedis_Cache_Service cache_service)
    {
        this.db_context = db_context;
        this.cache_service = cache_service;
    }

    public async Task<Student_Detail_Response> enroll_student_async(
        Create_Student_Request request,
        CancellationToken cancellation_token)
    {
        (string trimmed_name, string trimmed_mobile) = validate_and_normalize_student_identity(
            request.name,
            request.mobile);

        if (request.course_ids == null || request.course_ids.Count == 0)
        {
            throw App_Exception.bad_request("invalid_courses", "Please select at least one course for enrollment.");
        }

        if (!Fee_Calculator.is_valid_discount_percent(request.discount_percent))
        {
            throw App_Exception.bad_request(
                "invalid_discount_percent",
                "Discount percent must be between 0 and 100 with at most 2 decimal places.");
        }

        Branch_Entity branch = await resolve_enrollment_branch_async(request.branch_id, cancellation_token);

        Program_Entity? program = await this.db_context.programs
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.id == request.program_id, cancellation_token);

        if (program == null)
        {
            throw App_Exception.not_found("program_not_found", $"Program '{request.program_id}' was not found.");
        }

        List<Guid> unique_course_ids = new List<Guid>();
        HashSet<Guid> seen_course_ids = new HashSet<Guid>();
        foreach (Guid course_id in request.course_ids)
        {
            if (seen_course_ids.Add(course_id))
            {
                unique_course_ids.Add(course_id);
            }
        }

        List<Course_Entity> selected_courses = await this.db_context.courses
            .AsNoTracking()
            .Where(c => unique_course_ids.Contains(c.id))
            .OrderBy(c => c.created_at)
            .ThenBy(c => c.name)
            .ToListAsync(cancellation_token);

        if (selected_courses.Count != unique_course_ids.Count)
        {
            throw App_Exception.unprocessable("course_not_found", "One or more selected courses do not exist.");
        }

        long total_fee = 0;
        Guid student_id = Guid.NewGuid();
        List<Enrollment_Course_Entity> snapshot_rows = new List<Enrollment_Course_Entity>();

        foreach (Course_Entity course in selected_courses)
        {
            if (course.program_id != program.id)
            {
                throw App_Exception.unprocessable(
                    "course_program_mismatch",
                    $"Course '{course.name}' does not belong to program '{program.name}'.");
            }

            total_fee += course.fee;
            snapshot_rows.Add(new Enrollment_Course_Entity
            {
                id = Guid.NewGuid(),
                student_id = student_id,
                course_id = course.id,
                course_name = course.name,
                fee_snapshot = course.fee
            });
        }

        long discount_amount = Fee_Calculator.calculate_discount_amount(total_fee, request.discount_percent);
        long total_payable = Fee_Calculator.calculate_total_payable(total_fee, discount_amount);

        Student_Entity student = new Student_Entity
        {
            id = student_id,
            name = trimmed_name,
            mobile = trimmed_mobile,
            branch_id = branch.id,
            program_id = program.id,
            total_fee = total_fee,
            discount_percent = request.discount_percent,
            discount_amount = discount_amount,
            total_payable = total_payable,
            created_at = DateTimeOffset.UtcNow,
            enrolled_courses = snapshot_rows
        };

        this.db_context.students.Add(student);
        await this.db_context.SaveChangesAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.branch_due_report(branch.id), cancellation_token);

        return await get_student_detail_async(student.id, cancellation_token);
    }

    public async Task<List<Student_Summary_Response>> list_students_async(
        string? search,
        CancellationToken cancellation_token)
    {
        IQueryable<Student_Entity> query = this.db_context.students.AsNoTracking();

        if (!string.IsNullOrWhiteSpace(search))
        {
            string escaped = escape_ilike_pattern(search.Trim());
            string pattern = $"%{escaped}%";
            query = query.Where(s => EF.Functions.ILike(s.name, pattern, "\\") || EF.Functions.ILike(s.mobile, pattern, "\\"));
        }

        List<Student_Entity> students = await query
            .OrderByDescending(s => s.created_at)
            .ToListAsync(cancellation_token);

        if (students.Count == 0)
        {
            return new List<Student_Summary_Response>();
        }

        List<Branch_Entity> branches = await this.db_context.branches.AsNoTracking().ToListAsync(cancellation_token);
        Dictionary<Guid, Branch_Entity> branch_by_id = new Dictionary<Guid, Branch_Entity>();
        foreach (Branch_Entity branch in branches)
        {
            branch_by_id[branch.id] = branch;
        }

        List<Program_Entity> programs = await this.db_context.programs.AsNoTracking().ToListAsync(cancellation_token);
        Dictionary<Guid, Program_Entity> program_by_id = new Dictionary<Guid, Program_Entity>();
        foreach (Program_Entity program in programs)
        {
            program_by_id[program.id] = program;
        }

        List<Guid> student_ids = new List<Guid>();
        foreach (Student_Entity student in students)
        {
            student_ids.Add(student.id);
        }

        List<Payment_Entity> active_payments = await this.db_context.payments
            .AsNoTracking()
            .Where(p => student_ids.Contains(p.student_id) && p.reversed_at == null)
            .ToListAsync(cancellation_token);

        Dictionary<Guid, long> paid_by_student = new Dictionary<Guid, long>();
        foreach (Payment_Entity payment in active_payments)
        {
            if (paid_by_student.TryGetValue(payment.student_id, out long existing_total))
            {
                paid_by_student[payment.student_id] = existing_total + payment.amount;
            }
            else
            {
                paid_by_student[payment.student_id] = payment.amount;
            }
        }

        List<Student_Summary_Response> results = new List<Student_Summary_Response>();
        foreach (Student_Entity student in students)
        {
            Branch_Entity? branch = branch_by_id.TryGetValue(student.branch_id, out Branch_Entity? found_branch)
                ? found_branch
                : null;
            Program_Entity? program = program_by_id.TryGetValue(student.program_id, out Program_Entity? found_program)
                ? found_program
                : null;

            long total_paid = paid_by_student.TryGetValue(student.id, out long paid_sum) ? paid_sum : 0;
            long remaining_due = Fee_Calculator.calculate_remaining_due(student.total_payable, total_paid);

            results.Add(new Student_Summary_Response
            {
                id = student.id,
                name = student.name,
                mobile = student.mobile,
                branch_id = student.branch_id,
                branch_name = branch == null ? string.Empty : branch.name,
                branch_code = branch == null ? string.Empty : branch.code,
                program_id = student.program_id,
                program_name = program == null ? string.Empty : program.name,
                total_fee = student.total_fee,
                discount_percent = student.discount_percent,
                discount_amount = student.discount_amount,
                total_payable = student.total_payable,
                total_paid = total_paid,
                due = remaining_due,
                created_at = student.created_at
            });
        }

        return results;
    }

    public async Task<Student_Detail_Response> get_student_detail_async(
        Guid student_id,
        CancellationToken cancellation_token)
    {
        Student_Entity? student = await this.db_context.students
            .AsNoTracking()
            .Include(s => s.enrolled_courses)
            .Include(s => s.payments)
            .FirstOrDefaultAsync(s => s.id == student_id, cancellation_token);

        if (student == null)
        {
            throw App_Exception.not_found("student_not_found", $"Student '{student_id}' was not found.");
        }

        List<Branch_Entity> branches = await this.db_context.branches.AsNoTracking().ToListAsync(cancellation_token);
        Dictionary<Guid, Branch_Entity> branch_by_id = new Dictionary<Guid, Branch_Entity>();
        foreach (Branch_Entity item in branches)
        {
            branch_by_id[item.id] = item;
        }

        Program_Entity? program = await this.db_context.programs
            .AsNoTracking()
            .FirstOrDefaultAsync(p => p.id == student.program_id, cancellation_token);

        Branch_Entity? enrollment_branch = branch_by_id.TryGetValue(student.branch_id, out Branch_Entity? found_branch)
            ? found_branch
            : null;

        List<Enrolled_Course_Snapshot_Response> course_responses = new List<Enrolled_Course_Snapshot_Response>();
        List<Enrollment_Course_Entity> sorted_courses = student.enrolled_courses
            .OrderBy(ec => ec.course_name)
            .ToList();

        foreach (Enrollment_Course_Entity course in sorted_courses)
        {
            course_responses.Add(new Enrolled_Course_Snapshot_Response
            {
                course_id = course.course_id,
                course_name = course.course_name,
                fee = course.fee_snapshot
            });
        }

        List<Payment_Item_Response> payment_responses = new List<Payment_Item_Response>();
        List<Payment_Entity> sorted_payments = student.payments
            .OrderByDescending(p => p.received_at)
            .ThenByDescending(p => p.created_at)
            .ToList();

        long total_paid = 0;
        foreach (Payment_Entity payment in sorted_payments)
        {
            bool is_reversed = payment.reversed_at != null;
            if (!is_reversed)
            {
                total_paid += payment.amount;
            }

            Branch_Entity? payment_branch = branch_by_id.TryGetValue(payment.branch_id, out Branch_Entity? found_pay_branch)
                ? found_pay_branch
                : null;

            payment_responses.Add(new Payment_Item_Response
            {
                id = payment.id,
                student_id = payment.student_id,
                branch_id = payment.branch_id,
                branch_name = payment_branch == null ? string.Empty : payment_branch.name,
                branch_code = payment_branch == null ? string.Empty : payment_branch.code,
                receipt_number = payment.receipt_number,
                amount = payment.amount,
                received_at = payment.received_at,
                created_at = payment.created_at,
                is_reversed = is_reversed,
                reversed_at = payment.reversed_at,
                reversal_reason = payment.reversal_reason,
                reversed_by_branch_id = payment.reversed_by_branch_id
            });
        }

        long remaining_due = Fee_Calculator.calculate_remaining_due(student.total_payable, total_paid);

        return new Student_Detail_Response
        {
            id = student.id,
            name = student.name,
            mobile = student.mobile,
            branch_id = student.branch_id,
            branch_name = enrollment_branch == null ? string.Empty : enrollment_branch.name,
            branch_code = enrollment_branch == null ? string.Empty : enrollment_branch.code,
            program_id = student.program_id,
            program_name = program == null ? string.Empty : program.name,
            total_fee = student.total_fee,
            discount_percent = student.discount_percent,
            discount_amount = student.discount_amount,
            total_payable = student.total_payable,
            total_paid = total_paid,
            due = remaining_due,
            created_at = student.created_at,
            courses = course_responses,
            payments = payment_responses
        };
    }

    public async Task<Student_Detail_Response> update_student_async(
        Guid student_id,
        Update_Student_Request request,
        CancellationToken cancellation_token)
    {
        (string trimmed_name, string trimmed_mobile) = validate_and_normalize_student_identity(
            request.name,
            request.mobile);

        Student_Entity? student = await this.db_context.students
            .FirstOrDefaultAsync(s => s.id == student_id, cancellation_token);

        if (student == null)
        {
            throw App_Exception.not_found("student_not_found", $"Student '{student_id}' was not found.");
        }

        // Only identity fields can be edited; financial snapshots remain immutable.
        student.name = trimmed_name;
        student.mobile = trimmed_mobile;
        await this.db_context.SaveChangesAsync(cancellation_token);

        await this.cache_service.remove_by_prefix_async("cache:collection:", cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.branch_due_report(student.branch_id), cancellation_token);

        return await get_student_detail_async(student.id, cancellation_token);
    }

    public async Task delete_student_async(Guid student_id, CancellationToken cancellation_token)
    {
        await using IAsyncDisposable? lock_handle = await this.cache_service.acquire_student_lock_async(
            student_id,
            TimeSpan.FromSeconds(10),
            TimeSpan.FromSeconds(5),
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

        // Lock student row before checking payment receipts so concurrent payments cannot race deletion.
        Guid? locked_branch_id = await lock_student_row_async(student_id, cancellation_token);
        if (!locked_branch_id.HasValue)
        {
            throw App_Exception.not_found("student_not_found", $"Student '{student_id}' was not found.");
        }

        bool has_payments = await this.db_context.payments
            .AsNoTracking()
            .AnyAsync(p => p.student_id == student_id, cancellation_token);

        if (has_payments)
        {
            throw App_Exception.conflict(
                "student_has_payments",
                "Cannot delete a student who has payment or receipt records.");
        }

        Student_Entity? student = await this.db_context.students
            .FirstOrDefaultAsync(s => s.id == student_id, cancellation_token);

        if (student != null)
        {
            this.db_context.students.Remove(student);
            await this.db_context.SaveChangesAsync(cancellation_token);
        }

        await transaction.CommitAsync(cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.branch_due_report(locked_branch_id.Value), cancellation_token);
    }

    private static (string name, string mobile) validate_and_normalize_student_identity(
        string? raw_name,
        string? raw_mobile)
    {
        string trimmed_name = raw_name == null ? string.Empty : raw_name.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_name))
        {
            throw App_Exception.bad_request("invalid_student_name", "Student name is required.");
        }

        if (trimmed_name.Length > 160)
        {
            throw App_Exception.bad_request("invalid_student_name", "Student name cannot exceed 160 characters.");
        }

        string trimmed_mobile = raw_mobile == null ? string.Empty : raw_mobile.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_mobile))
        {
            throw App_Exception.bad_request("invalid_mobile", "Student mobile number is required.");
        }

        if (trimmed_mobile.Length > 30)
        {
            throw App_Exception.bad_request("invalid_mobile", "Student mobile number cannot exceed 30 characters.");
        }

        return (trimmed_name, trimmed_mobile);
    }

    private async Task<Guid?> lock_student_row_async(Guid student_id, CancellationToken cancellation_token)
    {
        DbConnection connection = this.db_context.Database.GetDbConnection();
        if (connection.State != ConnectionState.Open)
        {
            await connection.OpenAsync(cancellation_token);
        }

        await using DbCommand lock_command = connection.CreateCommand();
        lock_command.Transaction = this.db_context.Database.CurrentTransaction?.GetDbTransaction();
        lock_command.CommandText = "SELECT branch_id FROM students WHERE id = @student_id FOR UPDATE;";
        lock_command.Parameters.Add(new NpgsqlParameter("@student_id", student_id));

        object? scalar = await lock_command.ExecuteScalarAsync(cancellation_token);
        if (scalar == null || scalar == DBNull.Value)
        {
            return null;
        }

        return (Guid)scalar;
    }

    private async Task<Branch_Entity> resolve_enrollment_branch_async(
        Guid? branch_id,
        CancellationToken cancellation_token)
    {
        if (branch_id.HasValue)
        {
            Branch_Entity? explicit_branch = await this.db_context.branches
                .AsNoTracking()
                .FirstOrDefaultAsync(b => b.id == branch_id.Value, cancellation_token);

            if (explicit_branch == null)
            {
                throw App_Exception.not_found("branch_not_found", $"Branch '{branch_id.Value}' was not found.");
            }

            return explicit_branch;
        }

        // Allow API callers omitting branch_id to default to the first created branch when available.
        Branch_Entity? default_branch = await this.db_context.branches
            .AsNoTracking()
            .OrderBy(b => b.code)
            .FirstOrDefaultAsync(cancellation_token);

        if (default_branch == null)
        {
            throw App_Exception.bad_request("no_branch_available", "Please create at least one branch before enrolling students.");
        }

        return default_branch;
    }

    private static string escape_ilike_pattern(string raw)
    {
        return raw
            .Replace("\\", "\\\\")
            .Replace("%", "\\%")
            .Replace("_", "\\_");
    }
}
