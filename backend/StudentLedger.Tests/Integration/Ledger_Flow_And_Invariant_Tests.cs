using System;
using System.Collections.Generic;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using StudentLedger.Api.DTOs;

namespace StudentLedger.Tests.Integration;

[Collection("PostgresRedis")]
public class Ledger_Flow_And_Invariant_Tests : IAsyncLifetime
{
    private readonly Ledger_Test_Fixture fixture;
    private Ledger_App_Factory factory = null!;
    private HttpClient client = null!;

    public Ledger_Flow_And_Invariant_Tests(Ledger_Test_Fixture fixture)
    {
        this.fixture = fixture;
    }

    public async Task InitializeAsync()
    {
        await this.fixture.reset_state_async();
        this.factory = this.fixture.create_factory();
        this.client = this.factory.CreateClient();
    }

    public Task DisposeAsync()
    {
        this.client.Dispose();
        this.factory.Dispose();
        return Task.CompletedTask;
    }

    [Fact]
    public async Task course_fee_update_does_not_alter_previously_enrolled_student_snapshot()
    {
        Branch_Response branch = await create_branch_async("Dhaka Main");
        Program_Response program = await create_program_async("Web Dev - Spring 2027", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "Frontend", fee = 10000 },
            new Create_Course_Input { name = "Backend", fee = 15000 }
        });

        Course_Response frontend = program.courses[0];
        Course_Response backend = program.courses[1];

        Student_Detail_Response student_before = await enroll_student_async(
            "Amina Rahman",
            "01711000001",
            branch.id,
            program.id,
            new List<Guid> { frontend.id, backend.id },
            15m);

        Assert.Equal(25000, student_before.total_fee);
        Assert.Equal(3750, student_before.discount_amount);
        Assert.Equal(21250, student_before.total_payable);
        Assert.Equal(21250, student_before.due);

        HttpResponseMessage patch_response = await this.client.PatchAsJsonAsync(
            $"/courses/{frontend.id}",
            new Update_Course_Fee_Request { fee = 18000 },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, patch_response.StatusCode);

        Student_Detail_Response? fetched_before = await this.client.GetFromJsonAsync<Student_Detail_Response>(
            $"/students/{student_before.id}",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(fetched_before);
        Assert.Equal(25000, fetched_before.total_fee);
        Assert.Equal(3750, fetched_before.discount_amount);
        Assert.Equal(21250, fetched_before.total_payable);
        Assert.Equal(21250, fetched_before.due);

        Student_Detail_Response student_after = await enroll_student_async(
            "Tariq Hasan",
            "01711000002",
            branch.id,
            program.id,
            new List<Guid> { frontend.id },
            0m);

        Assert.Equal(18000, student_after.total_fee);
        Assert.Equal(18000, student_after.total_payable);
    }

    [Fact]
    public async Task overpayment_and_reversals_preserve_zero_gap_receipts_and_409_conflict()
    {
        Branch_Response branch = await create_branch_async("Chattogram");
        Program_Response program = await create_program_async("QA Track", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "Automation", fee = 1750 }
        });

        // 1750 * 5% = 87.5 -> rounds half-up to 88 -> total_payable = 1662
        Student_Detail_Response student = await enroll_student_async(
            "Sadia Islam",
            "01811000003",
            branch.id,
            program.id,
            new List<Guid> { program.courses[0].id },
            5m);

        Assert.Equal(88, student.discount_amount);
        Assert.Equal(1662, student.total_payable);

        // Overpayment attempt -> 422 and MUST NOT consume receipt #1
        HttpResponseMessage overpay_response = await this.client.PostAsJsonAsync(
            $"/students/{student.id}/payments",
            new Create_Payment_Request { branch_id = branch.id, amount = 2000 },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, overpay_response.StatusCode);

        // Future received_at -> 400 and MUST NOT consume receipt #1
        HttpResponseMessage future_response = await this.client.PostAsJsonAsync(
            $"/students/{student.id}/payments",
            new Create_Payment_Request
            {
                branch_id = branch.id,
                amount = 500,
                received_at = DateTimeOffset.UtcNow.AddHours(2)
            },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.BadRequest, future_response.StatusCode);

        // First valid payment MUST receive 0010000001 (zero gaps!)
        Record_Payment_Response payment_1 = await record_payment_async(student.id, branch.id, 1000, "idem-key-1");
        Assert.Equal("0010000001", payment_1.payment.receipt_number);
        Assert.Equal(662, payment_1.student_due);

        // Replaying with the same Idempotency-Key returns exact same payment & receipt without double charging
        Record_Payment_Response replay_1 = await record_payment_async(student.id, branch.id, 1000, "idem-key-1");
        Assert.Equal(payment_1.payment.id, replay_1.payment.id);
        Assert.Equal("0010000001", replay_1.payment.receipt_number);
        Assert.Equal(662, replay_1.student_due);

        // Reverse payment #1 -> 200 and due restored to 1662
        HttpResponseMessage reverse_1 = await this.client.PostAsJsonAsync(
            $"/payments/{payment_1.payment.id}/reversal",
            new Reverse_Payment_Request { reason = "Wrong amount entered", branch_id = branch.id },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, reverse_1.StatusCode);

        Reverse_Payment_Response? reversed_payload = await reverse_1.Content.ReadFromJsonAsync<Reverse_Payment_Response>(
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(reversed_payload);
        Assert.True(reversed_payload.payment.is_reversed);
        Assert.Equal(1662, reversed_payload.student_due);

        // Second reversal of same payment -> 409 Conflict
        HttpResponseMessage reverse_2 = await this.client.PostAsJsonAsync(
            $"/payments/{payment_1.payment.id}/reversal",
            new Reverse_Payment_Request { reason = "Retry reverse", branch_id = branch.id },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.Conflict, reverse_2.StatusCode);

        // Next valid payment MUST receive 0010000002 (reversed receipt is never reused)
        Record_Payment_Response payment_2 = await record_payment_async(student.id, branch.id, 1662, null);
        Assert.Equal("0010000002", payment_2.payment.receipt_number);
        Assert.Equal(0, payment_2.student_due);
    }

    [Fact]
    public async Task dhaka_timezone_day_boundaries_and_cross_branch_reversal_reporting_work_accurately()
    {
        Branch_Response branch_a = await create_branch_async("Branch A");
        Branch_Response branch_b = await create_branch_async("Branch B");
        Program_Response program = await create_program_async("Backend Track", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "APIs", fee = 10000 }
        });

        Student_Detail_Response student = await enroll_student_async(
            "Nabil Karim",
            "01911000004",
            branch_a.id,
            program.id,
            new List<Guid> { program.courses[0].id },
            0m);

        // Use a past date clearly before current time: 2026-12-01 18:30:00 UTC == 2026-12-02 00:30:00 Asia/Dhaka
        DateTimeOffset dhaka_dec_2_early_morning = new DateTimeOffset(2026, 12, 1, 18, 30, 0, TimeSpan.Zero);
        Record_Payment_Response payment = await record_payment_async(
            student.id,
            branch_a.id,
            4000,
            null,
            dhaka_dec_2_early_morning);

        // Reverse the payment TODAY, initiated while Branch B is active
        HttpResponseMessage reverse_response = await this.client.PostAsJsonAsync(
            $"/payments/{payment.payment.id}/reversal",
            new Reverse_Payment_Request { reason = "Cross-branch mistake correction", branch_id = branch_b.id },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, reverse_response.StatusCode);

        // Branch A on 2026-12-01 UTC date (in Dhaka that timestamp is Dec 2!) must have 0 collected
        Daily_Collection_Response? branch_a_dec_1 = await this.client.GetFromJsonAsync<Daily_Collection_Response>(
            $"/branches/{branch_a.id}/collections?date=2026-12-01",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(branch_a_dec_1);
        Assert.Equal(0, branch_a_dec_1.total_collected);

        // Branch A on 2026-12-02 MUST still show total_collected = 4000, total_reversed = 0 (historical report unchanged!)
        Daily_Collection_Response? branch_a_dec_2 = await this.client.GetFromJsonAsync<Daily_Collection_Response>(
            $"/branches/{branch_a.id}/collections?date=2026-12-02",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(branch_a_dec_2);
        Assert.Equal(4000, branch_a_dec_2.total_collected);
        Assert.Equal(0, branch_a_dec_2.total_reversed);
        Assert.Equal(4000, branch_a_dec_2.net_collection);

        // Today's report at Branch A (original payment branch!) MUST record total_reversed = 4000
        Daily_Collection_Response? branch_a_today = await this.client.GetFromJsonAsync<Daily_Collection_Response>(
            $"/branches/{branch_a.id}/collections",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(branch_a_today);
        Assert.Equal(0, branch_a_today.total_collected);
        Assert.Equal(4000, branch_a_today.total_reversed);
        Assert.Equal(-4000, branch_a_today.net_collection);

        // Today's report at Branch B MUST remain completely unaffected
        Daily_Collection_Response? branch_b_today = await this.client.GetFromJsonAsync<Daily_Collection_Response>(
            $"/branches/{branch_b.id}/collections",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(branch_b_today);
        Assert.Equal(0, branch_b_today.total_collected);
        Assert.Equal(0, branch_b_today.total_reversed);
    }

    [Fact]
    public async Task search_students_and_branch_due_report_return_accurate_aggregates()
    {
        Branch_Response branch = await create_branch_async("Sylhet");
        Program_Response prog_1 = await create_program_async("Web Track", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "HTML/CSS", fee = 5000 }
        });
        Program_Response prog_2 = await create_program_async("Mobile Track", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "Flutter", fee = 8000 }
        });

        Student_Detail_Response s1 = await enroll_student_async("Rafi_100%", "01600112233", branch.id, prog_1.id, new List<Guid> { prog_1.courses[0].id }, 0m);
        Student_Detail_Response s2 = await enroll_student_async("Mahim", "01600445566", branch.id, prog_2.id, new List<Guid> { prog_2.courses[0].id }, 0m);

        await record_payment_async(s1.id, branch.id, 2000, null);
        await record_payment_async(s2.id, branch.id, 3000, null);

        List<Student_Summary_Response>? search_matches = await this.client.GetFromJsonAsync<List<Student_Summary_Response>>(
            "/students?search=" + Uri.EscapeDataString("Rafi_100%"),
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(search_matches);
        Assert.Single(search_matches);
        Assert.Equal(s1.id, search_matches[0].id);
        Assert.Equal(3000, search_matches[0].due);

        Branch_Due_Report_Response? due_report = await this.client.GetFromJsonAsync<Branch_Due_Report_Response>(
            $"/branches/{branch.id}/due-report",
            Ledger_Test_Fixture.json_options);
        Assert.NotNull(due_report);
        Assert.Equal(2, due_report.total_students);
        Assert.Equal(13000, due_report.total_payable);
        Assert.Equal(5000, due_report.total_paid);
        Assert.Equal(8000, due_report.total_due);
        Assert.Equal(2, due_report.programs.Count);
    }

    [Fact]
    public async Task guarded_crud_edits_preserve_snapshots_and_deletes_protect_audit_history()
    {
        Branch_Response branch_used = await create_branch_async("Khulna Main");
        Branch_Response branch_unused = await create_branch_async("Barishal Temp");

        // Rename branch -> code must stay immutable
        HttpResponseMessage rename_branch = await this.client.PatchAsJsonAsync(
            $"/branches/{branch_used.id}",
            new Update_Branch_Request { name = "Khulna City" },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, rename_branch.StatusCode);
        Branch_Response? renamed_branch = await rename_branch.Content.ReadFromJsonAsync<Branch_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(renamed_branch);
        Assert.Equal("Khulna City", renamed_branch.name);
        Assert.Equal(branch_used.code, renamed_branch.code);

        // Delete unused branch succeeds -> 204
        HttpResponseMessage delete_unused_branch = await this.client.DeleteAsync($"/branches/{branch_unused.id}");
        Assert.Equal(HttpStatusCode.NoContent, delete_unused_branch.StatusCode);

        Program_Response prog = await create_program_async("Cloud Track", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "Docker", fee = 6000 },
            new Create_Course_Input { name = "Kubernetes", fee = 9000 }
        });

        Program_Response unused_prog = await create_program_async("Unused Track", new List<Create_Course_Input>
        {
            new Create_Course_Input { name = "Temp Course", fee = 2000 }
        });

        // Rename program & rename/reprice course
        HttpResponseMessage rename_program = await this.client.PatchAsJsonAsync(
            $"/programs/{prog.id}",
            new Update_Program_Request { name = "Cloud & DevOps Track" },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, rename_program.StatusCode);

        Course_Response docker_course = prog.courses.Find(c => c.name == "Docker")!;
        Course_Response k8s_course = prog.courses.Find(c => c.name == "Kubernetes")!;

        Student_Detail_Response enrolled = await enroll_student_async(
            "Farhan",
            "01712345678",
            branch_used.id,
            prog.id,
            new List<Guid> { docker_course.id },
            10m);

        Assert.Equal(5400, enrolled.total_payable);

        // Edit course name + fee AFTER enrollment -> enrolled student snapshot stays "Docker" & 6000 / 5400!
        HttpResponseMessage edit_course = await this.client.PatchAsJsonAsync(
            $"/courses/{docker_course.id}",
            new Update_Course_Fee_Request { name = "Containers Pro", fee = 8000 },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, edit_course.StatusCode);

        // Edit student identity -> financial totals stay frozen
        HttpResponseMessage edit_student = await this.client.PatchAsJsonAsync(
            $"/students/{enrolled.id}",
            new Update_Student_Request { name = "Farhan Ahmed", mobile = "01799998888" },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.OK, edit_student.StatusCode);
        Student_Detail_Response? edited_student = await edit_student.Content.ReadFromJsonAsync<Student_Detail_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(edited_student);
        Assert.Equal("Farhan Ahmed", edited_student.name);
        Assert.Equal("01799998888", edited_student.mobile);
        Assert.Equal(5400, edited_student.total_payable);
        Assert.Equal("Docker", edited_student.courses[0].course_name);
        Assert.Equal(6000, edited_student.courses[0].fee);

        // Attempt to delete branch/program/enrolled course while referenced -> all return 409 Conflict
        Assert.Equal(HttpStatusCode.Conflict, (await this.client.DeleteAsync($"/branches/{branch_used.id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await this.client.DeleteAsync($"/programs/{prog.id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await this.client.DeleteAsync($"/courses/{docker_course.id}")).StatusCode);

        // Deleting unreferenced course when program still has >= 2 courses succeeds -> 204
        Assert.Equal(HttpStatusCode.NoContent, (await this.client.DeleteAsync($"/courses/{k8s_course.id}")).StatusCode);

        // Add a new course (including a 0 Tk Free course) to the existing program -> 201
        HttpResponseMessage add_free_course = await this.client.PostAsJsonAsync(
            $"/programs/{prog.id}/courses",
            new Create_Course_Input { name = "DevOps Orientation", fee = 0 },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.Created, add_free_course.StatusCode);
        Course_Response? added_free_course = await add_free_course.Content.ReadFromJsonAsync<Course_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(added_free_course);
        Assert.Equal(0, added_free_course.fee);
        Assert.Equal(prog.id, added_free_course.program_id);

        // Duplicate course name in same program -> 409; negative course fee -> 400
        HttpResponseMessage dup_course = await this.client.PostAsJsonAsync(
            $"/programs/{prog.id}/courses",
            new Create_Course_Input { name = "devops orientation", fee = 500 },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.Conflict, dup_course.StatusCode);

        HttpResponseMessage negative_course = await this.client.PostAsJsonAsync(
            $"/programs/{prog.id}/courses",
            new Create_Course_Input { name = "Invalid Fee Course", fee = -10 },
            Ledger_Test_Fixture.json_options);
        Assert.Equal(HttpStatusCode.BadRequest, negative_course.StatusCode);

        // Deleting unused program succeeds -> 204
        Assert.Equal(HttpStatusCode.NoContent, (await this.client.DeleteAsync($"/programs/{unused_prog.id}")).StatusCode);

        // Enroll second student, record & reverse payment, then verify student CANNOT be deleted (409)
        Student_Detail_Response paid_student = await enroll_student_async(
            "Mehedi",
            "01888887777",
            branch_used.id,
            prog.id,
            new List<Guid> { docker_course.id },
            0m);
        Record_Payment_Response pay = await record_payment_async(paid_student.id, branch_used.id, 1000, null);
        await this.client.PostAsJsonAsync(
            $"/payments/{pay.payment.id}/reversal",
            new Reverse_Payment_Request { reason = "Test", branch_id = branch_used.id },
            Ledger_Test_Fixture.json_options);

        Assert.Equal(HttpStatusCode.Conflict, (await this.client.DeleteAsync($"/students/{paid_student.id}")).StatusCode);

        // Student with zero payments CAN be deleted -> 204
        Assert.Equal(HttpStatusCode.NoContent, (await this.client.DeleteAsync($"/students/{enrolled.id}")).StatusCode);
    }

    private async Task<Branch_Response> create_branch_async(string name)
    {
        HttpResponseMessage response = await this.client.PostAsJsonAsync(
            "/branches",
            new Create_Branch_Request { name = name },
            Ledger_Test_Fixture.json_options);
        response.EnsureSuccessStatusCode();
        Branch_Response? branch = await response.Content.ReadFromJsonAsync<Branch_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(branch);
        return branch;
    }

    private async Task<Program_Response> create_program_async(string name, List<Create_Course_Input> courses)
    {
        HttpResponseMessage response = await this.client.PostAsJsonAsync(
            "/programs",
            new Create_Program_Request { name = name, courses = courses },
            Ledger_Test_Fixture.json_options);
        response.EnsureSuccessStatusCode();
        Program_Response? program = await response.Content.ReadFromJsonAsync<Program_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(program);
        return program;
    }

    private async Task<Student_Detail_Response> enroll_student_async(
        string name,
        string mobile,
        Guid branch_id,
        Guid program_id,
        List<Guid> course_ids,
        decimal discount_percent)
    {
        HttpResponseMessage response = await this.client.PostAsJsonAsync(
            "/students",
            new Create_Student_Request
            {
                name = name,
                mobile = mobile,
                branch_id = branch_id,
                program_id = program_id,
                course_ids = course_ids,
                discount_percent = discount_percent
            },
            Ledger_Test_Fixture.json_options);
        response.EnsureSuccessStatusCode();
        Student_Detail_Response? student = await response.Content.ReadFromJsonAsync<Student_Detail_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(student);
        return student;
    }

    private async Task<Record_Payment_Response> record_payment_async(
        Guid student_id,
        Guid branch_id,
        long amount,
        string? idempotency_key,
        DateTimeOffset? received_at = null)
    {
        HttpRequestMessage message = new HttpRequestMessage(HttpMethod.Post, $"/students/{student_id}/payments");
        message.Content = JsonContent.Create(
            new Create_Payment_Request
            {
                branch_id = branch_id,
                amount = amount,
                received_at = received_at
            },
            options: Ledger_Test_Fixture.json_options);

        if (!string.IsNullOrWhiteSpace(idempotency_key))
        {
            message.Headers.Add("Idempotency-Key", idempotency_key);
        }

        HttpResponseMessage response = await this.client.SendAsync(message);
        response.EnsureSuccessStatusCode();
        Record_Payment_Response? result = await response.Content.ReadFromJsonAsync<Record_Payment_Response>(Ledger_Test_Fixture.json_options);
        Assert.NotNull(result);
        return result;
    }
}
