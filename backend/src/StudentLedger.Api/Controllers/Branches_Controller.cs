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
}
