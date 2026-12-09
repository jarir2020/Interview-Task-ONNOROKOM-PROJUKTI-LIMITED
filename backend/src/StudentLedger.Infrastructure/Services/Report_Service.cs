using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using StudentLedger.Application.DTOs;
using StudentLedger.Application.Errors;
using StudentLedger.Application.Interfaces;
using StudentLedger.Domain.Entities;
using StudentLedger.Domain.Helpers;
using StudentLedger.Infrastructure.Persistence;

namespace StudentLedger.Infrastructure.Services;

public class Report_Service
{
    private readonly Student_Ledger_Db_Context db_context;
    private readonly IRedis_Cache_Service cache_service;

    public Report_Service(Student_Ledger_Db_Context db_context, IRedis_Cache_Service cache_service)
    {
        this.db_context = db_context;
        this.cache_service = cache_service;
    }

    public async Task<Daily_Collection_Response> get_daily_collection_async(
        Guid branch_id,
        string? date_text,
        CancellationToken cancellation_token)
    {
        Branch_Entity? branch = await this.db_context.branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.id == branch_id, cancellation_token);

        if (branch == null)
        {
            throw App_Exception.not_found("branch_not_found", $"Branch '{branch_id}' was not found.");
        }

        DateOnly target_date;
        if (string.IsNullOrWhiteSpace(date_text))
        {
            target_date = Dhaka_Time_Helper.get_today_dhaka_date(DateTimeOffset.UtcNow);
        }
        else if (!DateOnly.TryParseExact(date_text.Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out target_date))
        {
            throw App_Exception.bad_request("invalid_date", "Query parameter 'date' must be in YYYY-MM-DD format.");
        }

        string formatted_date = target_date.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture);
        string cache_key = Cache_Keys.daily_collection(branch_id, formatted_date);

        Daily_Collection_Response? cached = await this.cache_service.get_json_async<Daily_Collection_Response>(cache_key, cancellation_token);
        if (cached != null)
        {
            return cached;
        }

        (DateTimeOffset start_utc, DateTimeOffset end_utc_exclusive) = Dhaka_Time_Helper.get_dhaka_day_utc_bounds(target_date);

        // Payments are counted on the Dhaka day of their received_at at payment.branch_id.
        List<Payment_Entity> day_payments = await this.db_context.payments
            .AsNoTracking()
            .Where(p => p.branch_id == branch_id && p.received_at >= start_utc && p.received_at < end_utc_exclusive)
            .OrderBy(p => p.received_at)
            .ThenBy(p => p.receipt_number)
            .ToListAsync(cancellation_token);

        // Reversals are counted on the Dhaka day of reversed_at at the original payment's branch_id.
        List<Payment_Entity> day_reversals = await this.db_context.payments
            .AsNoTracking()
            .Where(p => p.branch_id == branch_id && p.reversed_at != null && p.reversed_at >= start_utc && p.reversed_at < end_utc_exclusive)
            .OrderBy(p => p.reversed_at)
            .ThenBy(p => p.receipt_number)
            .ToListAsync(cancellation_token);

        HashSet<Guid> student_ids = new HashSet<Guid>();
        foreach (Payment_Entity payment in day_payments)
        {
            student_ids.Add(payment.student_id);
        }

        foreach (Payment_Entity reversal in day_reversals)
        {
            student_ids.Add(reversal.student_id);
        }

        Dictionary<Guid, Student_Entity> student_by_id = new Dictionary<Guid, Student_Entity>();
        if (student_ids.Count > 0)
        {
            List<Guid> id_list = student_ids.ToList();
            List<Student_Entity> students = await this.db_context.students
                .AsNoTracking()
                .Where(s => id_list.Contains(s.id))
                .ToListAsync(cancellation_token);

            foreach (Student_Entity student in students)
            {
                student_by_id[student.id] = student;
            }
        }

        long total_collected = 0;
        List<Collection_Payment_Line_Response> payment_lines = new List<Collection_Payment_Line_Response>();

        foreach (Payment_Entity payment in day_payments)
        {
            total_collected += payment.amount;
            Student_Entity? student = student_by_id.TryGetValue(payment.student_id, out Student_Entity? found_student)
                ? found_student
                : null;

            payment_lines.Add(new Collection_Payment_Line_Response
            {
                payment_id = payment.id,
                receipt_number = payment.receipt_number,
                student_id = payment.student_id,
                student_name = student == null ? string.Empty : student.name,
                student_mobile = student == null ? string.Empty : student.mobile,
                amount = payment.amount,
                received_at = payment.received_at,
                is_reversed = payment.reversed_at != null,
                reversed_at = payment.reversed_at
            });
        }

        long total_reversed = 0;
        List<Collection_Reversal_Line_Response> reversal_lines = new List<Collection_Reversal_Line_Response>();

        foreach (Payment_Entity reversal in day_reversals)
        {
            total_reversed += reversal.amount;
            Student_Entity? student = student_by_id.TryGetValue(reversal.student_id, out Student_Entity? found_student)
                ? found_student
                : null;

            reversal_lines.Add(new Collection_Reversal_Line_Response
            {
                payment_id = reversal.id,
                receipt_number = reversal.receipt_number,
                student_id = reversal.student_id,
                student_name = student == null ? string.Empty : student.name,
                student_mobile = student == null ? string.Empty : student.mobile,
                amount = reversal.amount,
                original_received_at = reversal.received_at,
                reversed_at = reversal.reversed_at ?? DateTimeOffset.UtcNow,
                reversal_reason = reversal.reversal_reason ?? string.Empty,
                reversed_by_branch_id = reversal.reversed_by_branch_id
            });
        }

        Daily_Collection_Response result = new Daily_Collection_Response
        {
            branch_id = branch.id,
            branch_code = branch.code,
            branch_name = branch.name,
            date = formatted_date,
            timezone = "Asia/Dhaka",
            total_collected = total_collected,
            total_reversed = total_reversed,
            net_collection = total_collected - total_reversed,
            payment_count = payment_lines.Count,
            reversal_count = reversal_lines.Count,
            payments = payment_lines,
            reversals = reversal_lines
        };

        DateOnly today_dhaka = Dhaka_Time_Helper.get_today_dhaka_date(DateTimeOffset.UtcNow);
        TimeSpan ttl = target_date == today_dhaka ? TimeSpan.FromSeconds(60) : TimeSpan.FromMinutes(10);
        await this.cache_service.set_json_async(cache_key, result, ttl, cancellation_token);

        return result;
    }

    public async Task<Branch_Due_Report_Response> get_branch_due_report_async(
        Guid branch_id,
        CancellationToken cancellation_token)
    {
        Branch_Entity? branch = await this.db_context.branches
            .AsNoTracking()
            .FirstOrDefaultAsync(b => b.id == branch_id, cancellation_token);

        if (branch == null)
        {
            throw App_Exception.not_found("branch_not_found", $"Branch '{branch_id}' was not found.");
        }

        string cache_key = Cache_Keys.branch_due_report(branch_id);
        Branch_Due_Report_Response? cached = await this.cache_service.get_json_async<Branch_Due_Report_Response>(cache_key, cancellation_token);
        if (cached != null)
        {
            return cached;
        }

        List<Student_Entity> branch_students = await this.db_context.students
            .AsNoTracking()
            .Where(s => s.branch_id == branch_id)
            .ToListAsync(cancellation_token);

        List<Program_Entity> programs = await this.db_context.programs
            .AsNoTracking()
            .ToListAsync(cancellation_token);

        Dictionary<Guid, string> program_names = new Dictionary<Guid, string>();
        foreach (Program_Entity program in programs)
        {
            program_names[program.id] = program.name;
        }

        Dictionary<Guid, long> paid_by_student = new Dictionary<Guid, long>();
        if (branch_students.Count > 0)
        {
            List<Guid> student_ids = new List<Guid>();
            foreach (Student_Entity student in branch_students)
            {
                student_ids.Add(student.id);
            }

            List<Payment_Entity> active_payments = await this.db_context.payments
                .AsNoTracking()
                .Where(p => student_ids.Contains(p.student_id) && p.reversed_at == null)
                .ToListAsync(cancellation_token);

            foreach (Payment_Entity payment in active_payments)
            {
                if (paid_by_student.TryGetValue(payment.student_id, out long existing_sum))
                {
                    paid_by_student[payment.student_id] = existing_sum + payment.amount;
                }
                else
                {
                    paid_by_student[payment.student_id] = payment.amount;
                }
            }
        }

        Dictionary<Guid, Program_Due_Item_Response> buckets = new Dictionary<Guid, Program_Due_Item_Response>();
        long grand_payable = 0;
        long grand_paid = 0;
        long grand_due = 0;

        foreach (Student_Entity student in branch_students)
        {
            long student_paid = paid_by_student.TryGetValue(student.id, out long found_paid) ? found_paid : 0;
            long student_due = Fee_Calculator.calculate_remaining_due(student.total_payable, student_paid);

            grand_payable += student.total_payable;
            grand_paid += student_paid;
            grand_due += student_due;

            if (!buckets.TryGetValue(student.program_id, out Program_Due_Item_Response? bucket))
            {
                string program_name = program_names.TryGetValue(student.program_id, out string? name) ? name : string.Empty;
                bucket = new Program_Due_Item_Response
                {
                    program_id = student.program_id,
                    program_name = program_name,
                    student_count = 0,
                    total_payable = 0,
                    total_paid = 0,
                    total_due = 0
                };
                buckets[student.program_id] = bucket;
            }

            bucket.student_count += 1;
            bucket.total_payable += student.total_payable;
            bucket.total_paid += student_paid;
            bucket.total_due += student_due;
        }

        List<Program_Due_Item_Response> sorted_programs = buckets.Values
            .OrderByDescending(item => item.total_due)
            .ThenBy(item => item.program_name)
            .ToList();

        Branch_Due_Report_Response report = new Branch_Due_Report_Response
        {
            branch_id = branch.id,
            branch_code = branch.code,
            branch_name = branch.name,
            total_students = branch_students.Count,
            total_payable = grand_payable,
            total_paid = grand_paid,
            total_due = grand_due,
            programs = sorted_programs
        };

        await this.cache_service.set_json_async(cache_key, report, TimeSpan.FromMinutes(2), cancellation_token);
        return report;
    }
}
