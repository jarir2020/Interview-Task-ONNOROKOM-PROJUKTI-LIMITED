using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using StudentLedger.Application.DTOs;
using StudentLedger.Infrastructure.Services;

namespace StudentLedger.Api.Controllers;

[ApiController]
public class Payments_Controller : ControllerBase
{
    private readonly Payment_Service payment_service;

    public Payments_Controller(Payment_Service payment_service)
    {
        this.payment_service = payment_service;
    }

    [HttpPost("/students/{studentId}/payments")]
    public async Task<ActionResult<Record_Payment_Response>> record_payment(
        [FromRoute(Name = "studentId")] Guid student_id,
        [FromBody] Create_Payment_Request request,
        [FromHeader(Name = "Idempotency-Key")] string? idempotency_key,
        CancellationToken cancellation_token)
    {
        Record_Payment_Response result = await this.payment_service.record_payment_async(
            student_id,
            request,
            idempotency_key,
            cancellation_token);

        return Created($"/students/{student_id}", result);
    }

    [HttpPost("/payments/{paymentId}/reversal")]
    public async Task<ActionResult<Reverse_Payment_Response>> reverse_payment(
        [FromRoute(Name = "paymentId")] Guid payment_id,
        [FromBody] Reverse_Payment_Request request,
        CancellationToken cancellation_token)
    {
        Reverse_Payment_Response result = await this.payment_service.reverse_payment_async(
            payment_id,
            request,
            cancellation_token);

        return Ok(result);
    }
}
