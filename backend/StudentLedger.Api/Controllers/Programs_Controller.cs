using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using StudentLedger.Api.DTOs;
using StudentLedger.Api.Services;

namespace StudentLedger.Api.Controllers;

[ApiController]
public class Programs_Controller : ControllerBase
{
    private readonly Program_Service program_service;

    public Programs_Controller(Program_Service program_service)
    {
        this.program_service = program_service;
    }

    [HttpPost("/programs")]
    public async Task<ActionResult<Program_Response>> create_program(
        [FromBody] Create_Program_Request request,
        CancellationToken cancellation_token)
    {
        Program_Response created = await this.program_service.create_program_async(request, cancellation_token);
        return Created($"/programs/{created.id}", created);
    }

    [HttpGet("/programs")]
    public async Task<ActionResult<List<Program_Response>>> get_programs(CancellationToken cancellation_token)
    {
        List<Program_Response> programs = await this.program_service.get_all_programs_async(cancellation_token);
        return Ok(programs);
    }

    [HttpPatch("/programs/{programId}")]
    public async Task<ActionResult<Program_Response>> update_program(
        [FromRoute(Name = "programId")] Guid program_id,
        [FromBody] Update_Program_Request request,
        CancellationToken cancellation_token)
    {
        Program_Response updated = await this.program_service.update_program_async(program_id, request, cancellation_token);
        return Ok(updated);
    }

    [HttpDelete("/programs/{programId}")]
    public async Task<IActionResult> delete_program(
        [FromRoute(Name = "programId")] Guid program_id,
        CancellationToken cancellation_token)
    {
        await this.program_service.delete_program_async(program_id, cancellation_token);
        return NoContent();
    }

    [HttpPatch("/courses/{courseId}")]
    public async Task<ActionResult<Course_Response>> update_course_fee(
        [FromRoute(Name = "courseId")] Guid course_id,
        [FromBody] Update_Course_Fee_Request request,
        CancellationToken cancellation_token)
    {
        Course_Response updated = await this.program_service.update_course_fee_async(course_id, request, cancellation_token);
        return Ok(updated);
    }

    [HttpPost("/programs/{programId}/courses")]
    public async Task<ActionResult<Course_Response>> add_course_to_program(
        [FromRoute(Name = "programId")] Guid program_id,
        [FromBody] Create_Course_Input request,
        CancellationToken cancellation_token)
    {
        Course_Response created = await this.program_service.add_course_to_program_async(program_id, request, cancellation_token);
        return Created($"/courses/{created.id}", created);
    }

    [HttpDelete("/courses/{courseId}")]
    public async Task<IActionResult> delete_course(
        [FromRoute(Name = "courseId")] Guid course_id,
        CancellationToken cancellation_token)
    {
        await this.program_service.delete_course_async(course_id, cancellation_token);
        return NoContent();
    }
}
