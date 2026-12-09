using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using StudentLedger.Application.DTOs;
using StudentLedger.Infrastructure.Services;

namespace StudentLedger.Api.Controllers;

[ApiController]
[Route("branches")]
public class Branches_Controller : ControllerBase
{
    private readonly Branch_Service branch_service;

    public Branches_Controller(Branch_Service branch_service)
    {
        this.branch_service = branch_service;
    }

    [HttpPost]
    public async Task<ActionResult<Branch_Response>> create_branch(
        [FromBody] Create_Branch_Request request,
        CancellationToken cancellation_token)
    {
        Branch_Response created = await this.branch_service.create_branch_async(request, cancellation_token);
        return Created($"/branches/{created.id}", created);
    }

    [HttpGet]
    public async Task<ActionResult<List<Branch_Response>>> get_branches(CancellationToken cancellation_token)
    {
        List<Branch_Response> branches = await this.branch_service.get_all_branches_async(cancellation_token);
        return Ok(branches);
    }

    [HttpPatch("{branchId}")]
    public async Task<ActionResult<Branch_Response>> update_branch(
        [FromRoute(Name = "branchId")] Guid branch_id,
        [FromBody] Update_Branch_Request request,
        CancellationToken cancellation_token)
    {
        Branch_Response updated = await this.branch_service.update_branch_async(branch_id, request, cancellation_token);
        return Ok(updated);
    }

    [HttpDelete("{branchId}")]
    public async Task<IActionResult> delete_branch(
        [FromRoute(Name = "branchId")] Guid branch_id,
        CancellationToken cancellation_token)
    {
        await this.branch_service.delete_branch_async(branch_id, cancellation_token);
        return NoContent();
    }
}
