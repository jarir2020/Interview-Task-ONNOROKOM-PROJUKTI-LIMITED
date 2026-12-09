using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using StudentLedger.Api.DTOs;
using StudentLedger.Api.Helpers;
using StudentLedger.Api.Entities;
using StudentLedger.Api.Data;

namespace StudentLedger.Api.Services;

public class Program_Service
{
    private static readonly TimeSpan program_cache_ttl = TimeSpan.FromMinutes(10);

    private readonly Student_Ledger_Db_Context db_context;
    private readonly IRedis_Cache_Service cache_service;

    public Program_Service(Student_Ledger_Db_Context db_context, IRedis_Cache_Service cache_service)
    {
        this.db_context = db_context;
        this.cache_service = cache_service;
    }

    public async Task<Program_Response> create_program_async(Create_Program_Request request, CancellationToken cancellation_token)
    {
        string trimmed_program_name = request.name == null ? string.Empty : request.name.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_program_name))
        {
            throw App_Exception.bad_request("invalid_program_name", "Program name is required.");
        }

        if (trimmed_program_name.Length > 160)
        {
            throw App_Exception.bad_request("invalid_program_name", "Program name cannot exceed 160 characters.");
        }

        if (request.courses == null || request.courses.Count == 0)
        {
            throw App_Exception.bad_request("invalid_courses", "At least one course is required when creating a program.");
        }

        HashSet<string> seen_course_names = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        List<Course_Entity> course_entities = new List<Course_Entity>();
        DateTimeOffset now_utc = DateTimeOffset.UtcNow;
        Guid program_id = Guid.NewGuid();

        foreach (Create_Course_Input course_input in request.courses)
        {
            string trimmed_course_name = validate_course_name(course_input.name, "Every course must have a non-empty name.");

            if (course_input.fee < 0)
            {
                throw App_Exception.bad_request("invalid_course_fee", $"Course fee for '{trimmed_course_name}' cannot be negative.");
            }

            if (!seen_course_names.Add(trimmed_course_name))
            {
                throw App_Exception.bad_request("duplicate_course_name", $"Duplicate course name '{trimmed_course_name}' in the same program.");
            }

            course_entities.Add(new Course_Entity
            {
                id = Guid.NewGuid(),
                program_id = program_id,
                name = trimmed_course_name,
                fee = course_input.fee,
                created_at = now_utc,
                updated_at = now_utc
            });
        }

        string lower_program_name = trimmed_program_name.ToLowerInvariant();
        bool duplicate_program = await this.db_context.programs
            .AnyAsync(p => p.name.ToLower() == lower_program_name, cancellation_token);

        if (duplicate_program)
        {
            throw App_Exception.conflict("duplicate_program", $"A program named '{trimmed_program_name}' already exists.");
        }

        Program_Entity program_entity = new Program_Entity
        {
            id = program_id,
            name = trimmed_program_name,
            created_at = now_utc,
            courses = course_entities
        };

        this.db_context.programs.Add(program_entity);
        await this.db_context.SaveChangesAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.programs_list, cancellation_token);

        return map_to_response(program_entity);
    }

    public async Task<List<Program_Response>> get_all_programs_async(CancellationToken cancellation_token)
    {
        List<Program_Response>? cached = await this.cache_service.get_json_async<List<Program_Response>>(Cache_Keys.programs_list, cancellation_token);
        if (cached != null)
        {
            return cached;
        }

        List<Program_Entity> programs = await this.db_context.programs
            .AsNoTracking()
            .Include(p => p.courses)
            .OrderBy(p => p.created_at)
            .ThenBy(p => p.name)
            .ToListAsync(cancellation_token);

        List<Program_Response> results = new List<Program_Response>();
        foreach (Program_Entity program in programs)
        {
            results.Add(map_to_response(program));
        }

        await this.cache_service.set_json_async(Cache_Keys.programs_list, results, program_cache_ttl, cancellation_token);
        return results;
    }

    public async Task<Program_Response> update_program_async(
        Guid program_id,
        Update_Program_Request request,
        CancellationToken cancellation_token)
    {
        string trimmed_name = request.name == null ? string.Empty : request.name.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_name))
        {
            throw App_Exception.bad_request("invalid_program_name", "Program name is required.");
        }

        if (trimmed_name.Length > 160)
        {
            throw App_Exception.bad_request("invalid_program_name", "Program name cannot exceed 160 characters.");
        }

        Program_Entity? program = await this.db_context.programs
            .Include(p => p.courses)
            .FirstOrDefaultAsync(p => p.id == program_id, cancellation_token);

        if (program == null)
        {
            throw App_Exception.not_found("program_not_found", $"Program '{program_id}' was not found.");
        }

        string lower_name = trimmed_name.ToLowerInvariant();
        bool duplicate_exists = await this.db_context.programs
            .AnyAsync(p => p.id != program_id && p.name.ToLower() == lower_name, cancellation_token);

        if (duplicate_exists)
        {
            throw App_Exception.conflict("duplicate_program", $"A program named '{trimmed_name}' already exists.");
        }

        program.name = trimmed_name;
        await this.db_context.SaveChangesAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.programs_list, cancellation_token);
        await this.cache_service.remove_by_prefix_async("cache:due-report:", cancellation_token);

        return map_to_response(program);
    }

    public async Task delete_program_async(Guid program_id, CancellationToken cancellation_token)
    {
        Program_Entity? program = await this.db_context.programs
            .Include(p => p.courses)
            .FirstOrDefaultAsync(p => p.id == program_id, cancellation_token);

        if (program == null)
        {
            throw App_Exception.not_found("program_not_found", $"Program '{program_id}' was not found.");
        }

        bool has_students = await this.db_context.students
            .AsNoTracking()
            .AnyAsync(s => s.program_id == program_id, cancellation_token);

        if (has_students)
        {
            throw App_Exception.conflict(
                "program_in_use",
                $"Cannot delete program '{program.name}' because students are enrolled in it.");
        }

        this.db_context.programs.Remove(program);
        await this.db_context.SaveChangesAsync(cancellation_token);

        await this.cache_service.remove_async(Cache_Keys.programs_list, cancellation_token);
        await this.cache_service.remove_by_prefix_async("cache:due-report:", cancellation_token);
    }

    public async Task<Course_Response> add_course_to_program_async(
        Guid program_id,
        Create_Course_Input request,
        CancellationToken cancellation_token)
    {
        string trimmed_course_name = validate_course_name(request.name, "Course name is required.");

        if (request.fee < 0)
        {
            throw App_Exception.bad_request("invalid_course_fee", "Course fee cannot be negative.");
        }

        bool program_exists = await this.db_context.programs
            .AsNoTracking()
            .AnyAsync(p => p.id == program_id, cancellation_token);

        if (!program_exists)
        {
            throw App_Exception.not_found("program_not_found", $"Program '{program_id}' was not found.");
        }

        string lower_course_name = trimmed_course_name.ToLowerInvariant();
        bool duplicate_course = await this.db_context.courses
            .AsNoTracking()
            .AnyAsync(c => c.program_id == program_id && c.name.ToLower() == lower_course_name, cancellation_token);

        if (duplicate_course)
        {
            throw App_Exception.conflict(
                "duplicate_course_name",
                $"A course named '{trimmed_course_name}' already exists in this program.");
        }

        DateTimeOffset now_utc = DateTimeOffset.UtcNow;
        Course_Entity course = new Course_Entity
        {
            id = Guid.NewGuid(),
            program_id = program_id,
            name = trimmed_course_name,
            fee = request.fee,
            created_at = now_utc,
            updated_at = now_utc
        };

        this.db_context.courses.Add(course);
        await this.db_context.SaveChangesAsync(cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.programs_list, cancellation_token);

        return map_course(course);
    }

    public async Task<Course_Response> update_course_fee_async(
        Guid course_id,
        Update_Course_Fee_Request request,
        CancellationToken cancellation_token)
    {
        if (request.fee < 0)
        {
            throw App_Exception.bad_request("invalid_course_fee", "Course fee cannot be negative.");
        }

        Course_Entity? course = await this.db_context.courses
            .FirstOrDefaultAsync(c => c.id == course_id, cancellation_token);

        if (course == null)
        {
            throw App_Exception.not_found("course_not_found", $"Course '{course_id}' was not found.");
        }

        if (request.name != null)
        {
            string trimmed_course_name = validate_course_name(request.name, "Course name cannot be empty.");

            string lower_course_name = trimmed_course_name.ToLowerInvariant();
            bool duplicate_course = await this.db_context.courses
                .AnyAsync(
                    c => c.program_id == course.program_id && c.id != course.id && c.name.ToLower() == lower_course_name,
                    cancellation_token);

            if (duplicate_course)
            {
                throw App_Exception.conflict(
                    "duplicate_course_name",
                    $"Another course named '{trimmed_course_name}' already exists in this program.");
            }

            course.name = trimmed_course_name;
        }

        // Updating course name/fee only changes future enrollments; existing student fee snapshots remain untouched.
        course.fee = request.fee;
        course.updated_at = DateTimeOffset.UtcNow;

        await this.db_context.SaveChangesAsync(cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.programs_list, cancellation_token);

        return map_course(course);
    }

    public async Task delete_course_async(Guid course_id, CancellationToken cancellation_token)
    {
        Course_Entity? course = await this.db_context.courses
            .FirstOrDefaultAsync(c => c.id == course_id, cancellation_token);

        if (course == null)
        {
            throw App_Exception.not_found("course_not_found", $"Course '{course_id}' was not found.");
        }

        bool has_enrollments = await this.db_context.enrollment_courses
            .AsNoTracking()
            .AnyAsync(ec => ec.course_id == course_id, cancellation_token);

        if (has_enrollments)
        {
            throw App_Exception.conflict(
                "course_in_use",
                $"Cannot delete course '{course.name}' because students are enrolled in it.");
        }

        int program_course_count = await this.db_context.courses
            .AsNoTracking()
            .CountAsync(c => c.program_id == course.program_id, cancellation_token);

        if (program_course_count <= 1)
        {
            throw App_Exception.conflict(
                "last_course_in_program",
                $"Cannot delete '{course.name}' because a program must have at least one course. Delete the program instead.");
        }

        this.db_context.courses.Remove(course);
        await this.db_context.SaveChangesAsync(cancellation_token);
        await this.cache_service.remove_async(Cache_Keys.programs_list, cancellation_token);
    }

    private static string validate_course_name(string? raw_name, string empty_message)
    {
        string trimmed_name = raw_name == null ? string.Empty : raw_name.Trim();
        if (string.IsNullOrWhiteSpace(trimmed_name))
        {
            throw App_Exception.bad_request("invalid_course_name", empty_message);
        }

        if (trimmed_name.Length > 160)
        {
            throw App_Exception.bad_request("invalid_course_name", "Course name cannot exceed 160 characters.");
        }

        return trimmed_name;
    }

    private static Program_Response map_to_response(Program_Entity program)
    {
        List<Course_Entity> sorted_courses = program.courses
            .OrderBy(c => c.created_at)
            .ThenBy(c => c.name)
            .ToList();

        List<Course_Response> course_responses = new List<Course_Response>();
        foreach (Course_Entity course in sorted_courses)
        {
            course_responses.Add(map_course(course));
        }

        return new Program_Response
        {
            id = program.id,
            name = program.name,
            created_at = program.created_at,
            courses = course_responses
        };
    }

    private static Course_Response map_course(Course_Entity course)
    {
        return new Course_Response
        {
            id = course.id,
            program_id = course.program_id,
            name = course.name,
            fee = course.fee,
            created_at = course.created_at,
            updated_at = course.updated_at
        };
    }
}
