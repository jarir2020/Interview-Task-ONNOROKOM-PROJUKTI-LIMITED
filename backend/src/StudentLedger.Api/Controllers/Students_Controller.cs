using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using StudentLedger.Application.DTOs;
using StudentLedger.Infrastructure.Services;

namespace StudentLedger.Api.Controllers;

[ApiController]
public class Students_Controller : ControllerBase
{
    private readonly Student_Service student_service;

    public Students_Controller(Student_Service student_service)
    {
        this.student_service = student_service;
    }

    [HttpPost("/students")]
    public async Task<ActionResult<Student_Detail_Response>> enroll_student(
        [FromBody] Create_Student_Request request,
        CancellationToken cancellation_token)
    {
        Student_Detail_Response created = await this.student_service.enroll_student_async(request, cancellation_token);
        return Created($"/students/{created.id}", created);
    }

    [HttpGet("/students")]
    public async Task<ActionResult<List<Student_Summary_Response>>> list_students(
        [FromQuery(Name = "search")] string? search,
        CancellationToken cancellation_token)
    {
        List<Student_Summary_Response> students = await this.student_service.list_students_async(search, cancellation_token);
        return Ok(students);
    }

    [HttpGet("/students/{studentId}")]
    public async Task<ActionResult<Student_Detail_Response>> get_student_detail(
        [FromRoute(Name = "studentId")] Guid student_id,
        CancellationToken cancellation_token)
    {
        Student_Detail_Response student = await this.student_service.get_student_detail_async(student_id, cancellation_token);
        return Ok(student);
    }

    [HttpPatch("/students/{studentId}")]
    public async Task<ActionResult<Student_Detail_Response>> update_student(
        [FromRoute(Name = "studentId")] Guid student_id,
        [FromBody] Update_Student_Request request,
        CancellationToken cancellation_token)
    {
        Student_Detail_Response updated = await this.student_service.update_student_async(student_id, request, cancellation_token);
        return Ok(updated);
    }

    [HttpDelete("/students/{studentId}")]
    public async Task<IActionResult> delete_student(
        [FromRoute(Name = "studentId")] Guid student_id,
        CancellationToken cancellation_token)
    {
        await this.student_service.delete_student_async(student_id, cancellation_token);
        return NoContent();
    }
}
