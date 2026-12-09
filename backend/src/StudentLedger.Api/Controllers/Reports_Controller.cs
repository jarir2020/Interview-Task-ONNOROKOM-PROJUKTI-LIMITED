using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using StudentLedger.Application.DTOs;
using StudentLedger.Infrastructure.Services;

namespace StudentLedger.Api.Controllers;

[ApiController]
public class Reports_Controller : ControllerBase
{
    private readonly Report_Service report_service;

    public Reports_Controller(Report_Service report_service)
    {
        this.report_service = report_service;
    }

    [HttpGet("/branches/{branchId}/collections")]
    public async Task<ActionResult<Daily_Collection_Response>> get_daily_collections(
        [FromRoute(Name = "branchId")] Guid branch_id,
        [FromQuery(Name = "date")] string? date,
        CancellationToken cancellation_token)
    {
        Daily_Collection_Response report = await this.report_service.get_daily_collection_async(
            branch_id,
            date,
            cancellation_token);

        return Ok(report);
    }

    [HttpGet("/branches/{branchId}/due-report")]
    public async Task<ActionResult<Branch_Due_Report_Response>> get_branch_due_report(
        [FromRoute(Name = "branchId")] Guid branch_id,
        CancellationToken cancellation_token)
    {
        Branch_Due_Report_Response report = await this.report_service.get_branch_due_report_async(
            branch_id,
            cancellation_token);

        return Ok(report);
    }
}
